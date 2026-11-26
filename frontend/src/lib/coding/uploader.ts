// Browser-side Arduino flasher: Intel HEX → STK500v1 (Uno/Nano, optiboot) or STK500v2 (Mega 2560).
import type { BoardSpec } from "./boards";
import { ByteQueue, type SerialLink, sleep } from "./serial";

export function parseHex(text: string): Uint8Array {
  let upper = 0;
  let max = 0;
  const chunks: [number, number[]][] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line.startsWith(":")) continue;
    const b: number[] = [];
    for (let i = 1; i < line.length; i += 2) b.push(parseInt(line.slice(i, i + 2), 16));
    const len = b[0];
    const addr = (b[1] << 8) | b[2];
    const type = b[3];
    const data = b.slice(4, 4 + len);
    if (type === 0) {
      chunks.push([upper + addr, data]);
      max = Math.max(max, upper + addr + len);
    } else if (type === 1) break;
    else if (type === 2) upper = ((data[0] << 8) | data[1]) << 4;
    else if (type === 4) upper = ((data[0] << 8) | data[1]) << 16;
  }
  const out = new Uint8Array(max).fill(0xff);
  for (const [a, d] of chunks) out.set(d, a);
  return out;
}

type Progress = (pct: number, msg: string) => void;

async function resetBoard(link: SerialLink) {
  await link.setSignals({ dataTerminalReady: false, requestToSend: false });
  await sleep(250);
  await link.setSignals({ dataTerminalReady: true, requestToSend: true });
  await sleep(50);
}

async function flashV1(link: SerialLink, q: ByteQueue, img: Uint8Array, pageSize: number, progress: Progress) {
  const cmd = async (bytes: number[], timeout = 1000) => {
    q.clear();
    await link.write(bytes);
    const r = await q.read(2, timeout);
    if (r[0] !== 0x14 || r[1] !== 0x10) throw new Error("Respon bootloader tidak valid");
  };
  let synced = false;
  for (let i = 0; i < 25 && !synced; i++) {
    try {
      await cmd([0x30, 0x20], 200);
      synced = true;
    } catch {
      /* retry */
    }
  }
  if (!synced) throw new Error("Tidak bisa terhubung ke bootloader. Cek papan & port yang dipilih.");
  await cmd([0x30, 0x20]);
  await cmd([0x50, 0x20]);
  for (let addr = 0; addr < img.length; addr += pageSize) {
    const page = Array.from(img.slice(addr, addr + pageSize));
    const w = addr >> 1;
    await cmd([0x55, w & 0xff, (w >> 8) & 0xff, 0x20]);
    await cmd([0x64, (page.length >> 8) & 0xff, page.length & 0xff, 0x46, ...page, 0x20], 2000);
    progress(Math.round(((addr + pageSize) / img.length) * 100), "Menulis flash");
  }
  await cmd([0x51, 0x20]);
}

async function flashV2(link: SerialLink, q: ByteQueue, img: Uint8Array, pageSize: number, progress: Progress) {
  let seq = 1;
  const msg = async (body: number[], timeout = 1000) => {
    const frame = [0x1b, seq, (body.length >> 8) & 0xff, body.length & 0xff, 0x0e, ...body];
    let cs = 0;
    for (const b of frame) cs ^= b;
    frame.push(cs);
    q.clear();
    await link.write(frame);
    const h = await q.read(5, timeout);
    if (h[0] !== 0x1b || h[4] !== 0x0e) throw new Error("Frame STK500v2 tidak valid");
    const n = (h[2] << 8) | h[3];
    const rest = await q.read(n + 1, timeout);
    seq = (seq + 1) & 0xff;
    if (rest[1] !== 0x00) throw new Error(`Bootloader menolak perintah (status ${rest[1]})`);
    return rest;
  };
  let signed = false;
  for (let i = 0; i < 20 && !signed; i++) {
    try {
      await msg([0x01], 250);
      signed = true;
    } catch {
      q.clear();
    }
  }
  if (!signed) throw new Error("Tidak bisa terhubung ke bootloader Mega. Cek papan & port yang dipilih.");
  await msg([0x10, 0xc8, 0x64, 0x19, 0x20, 0x00, 0x53, 0x03, 0xac, 0x53, 0x00, 0x00]);
  for (let addr = 0; addr < img.length; addr += pageSize) {
    const page = Array.from(img.slice(addr, addr + pageSize));
    while (page.length < pageSize) page.push(0xff);
    const w = addr >> 1;
    await msg([0x06, 0x80 | ((w >> 24) & 0x7f), (w >> 16) & 0xff, (w >> 8) & 0xff, w & 0xff]);
    await msg([0x13, (pageSize >> 8) & 0xff, pageSize & 0xff, 0xc1, 0x0a, 0x40, 0x4c, 0x20, 0x00, 0x00, ...page], 3000);
    progress(Math.round(((addr + pageSize) / img.length) * 100), "Menulis flash");
  }
  await msg([0x11, 0x01, 0x01]);
}

export async function flash(link: SerialLink, board: BoardSpec, hexText: string, progress: Progress) {
  const img = parseHex(hexText);
  if (img.length === 0) throw new Error("File HEX kosong");
  const q = new ByteQueue();
  await link.open(board.uploadBaud);
  link.onData = (d) => q.push(d);
  try {
    progress(0, "Mereset papan");
    await resetBoard(link);
    if (board.protocol === "stk500v1") await flashV1(link, q, img, board.pageSize, progress);
    else await flashV2(link, q, img, board.pageSize, progress);
    progress(100, "Selesai");
  } finally {
    link.onData = null;
    await link.close();
  }
}
