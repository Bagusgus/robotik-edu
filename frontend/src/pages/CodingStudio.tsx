import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import * as Blockly from "blockly/core";
import CodeMirror from "@uiw/react-codemirror";
import { cpp } from "@codemirror/lang-cpp";
import { javascript } from "@codemirror/lang-javascript";
import {
  Blocks, Code2, Cpu, Download, FilePlus2, Flag, FolderOpen, Plug, PlugZap, Save, Square, Trash2, Upload, Usb, Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import BlocklyEditor from "@/components/coding/BlocklyEditor";
import Stage from "@/components/coding/Stage";
import { apiDelete, apiGet, apiPost, apiPut, errorMessage } from "@/lib/api";
import type { CodingProject, CodingProjectIn, CodingProjectSummary, CompileOut, ToolchainStatus } from "@/lib/types";
import { BOARDS, type BoardId, getBoard, setBoard as setActiveBoard } from "@/lib/coding/boards";
import {
  LIVE_TEXT_TEMPLATE, STARTER_LIVE, STARTER_UPLOAD, TOOLBOX_LIVE, TOOLBOX_UPLOAD, toArduino, toLiveJs,
} from "@/lib/coding/blocks";
import { link, serialSupported } from "@/lib/coding/serial";
import { Firmata } from "@/lib/coding/firmata";
import { flash } from "@/lib/coding/uploader";
import { runLive, type RunHandle } from "@/lib/coding/runtime";
import { stage } from "@/lib/coding/stage";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useMe } from "@/hooks/useMe";
import { Lock } from "lucide-react";
import type { RoomMsg } from "@/lib/classroom/room";

type Mode = "live" | "upload";
type Editor = "block" | "text";
type Conn = "none" | "connecting" | "live" | "nofirmware" | "monitor" | "busy";

const CONN_LABEL: Record<Conn, string> = {
  none: "Belum terhubung",
  connecting: "Menghubungkan...",
  live: "Terhubung (Live)",
  nofirmware: "Firmware belum terpasang",
  monitor: "Terhubung (Serial 9600)",
  busy: "Sedang meng-upload...",
};

function Segmented<T extends string>({
  value, options, onChange, testid,
}: { value: T; options: { v: T; label: string; icon: React.ReactNode }[]; onChange: (v: T) => void; testid: string }) {
  return (
    <div className="inline-flex rounded-full border-2 border-slate-200 bg-slate-100 p-0.5" data-testid={testid}>
      {options.map((o) => (
        <button
          key={o.v}
          type="button"
          onClick={() => onChange(o.v)}
          data-testid={`${testid}-${o.v}`}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition-colors duration-150",
            value === o.v ? "bg-white text-indigo-700 shadow-sm" : "text-slate-500 hover:text-slate-800",
          )}
        >
          {o.icon} {o.label}
        </button>
      ))}
    </div>
  );
}

function PinMonitor({ fm }: { fm: Firmata | null }) {
  const [, force] = useState(0);
  useEffect(() => {
    const t = setInterval(() => force((n) => n + 1), 250);
    return () => clearInterval(t);
  }, []);
  if (!fm) return null;
  const a = fm.watchedAnalog;
  const d = fm.watchedDigital;
  if (!a.length && !d.length)
    return <p className="text-xs text-slate-500">Nilai sensor akan tampil di sini saat blok "baca pin" dijalankan.</p>;
  return (
    <div className="flex flex-wrap gap-2" data-testid="pin-monitor">
      {a.map((c) => (
        <span key={"a" + c} className="rounded-lg bg-emerald-100 px-2 py-1 font-mono text-xs font-bold text-emerald-800">
          A{c}: {fm.analog[c]}
        </span>
      ))}
      {d.map((p) => (
        <span key={"d" + p} className="rounded-lg bg-sky-100 px-2 py-1 font-mono text-xs font-bold text-sky-800">
          D{p}: {fm.digital[p]}
        </span>
      ))}
    </div>
  );
}

/** Live class bridge (see pages/ClassRoom.tsx). */
export interface CollabBridge {
  role: "teacher" | "student" | "observer";
  initial: { blocks: object | null; code: string; mode: Mode; board: BoardId; editor: Editor };
  send: (m: RoomMsg) => void;
  subscribe: (h: (m: RoomMsg) => void) => () => void;
}

export default function CodingStudio({ collab }: { collab?: CollabBridge }) {
  const qc = useQueryClient();
  const { me } = useMe();
  const canHardware = !!me?.can_use_hardware;
  const readOnly = collab?.role === "observer";
  const isTeacher = collab?.role === "teacher";
  const isStudent = collab?.role === "student";
  const [projectId, setProjectId] = useState<string | null>(null);
  const [name, setName] = useState("Proyek Robot Pertamaku");
  const [board, setBoardState] = useState<BoardId>(() => {
    const b = collab?.initial.board ?? "uno";
    setActiveBoard(b);
    return b;
  });
  const [mode, setMode] = useState<Mode>(collab?.initial.mode ?? "live");
  const [editor, setEditor] = useState<Editor>(collab?.initial.editor ?? "block");
  const [code, setCode] = useState(collab?.initial.code ?? "");
  const [initialBlocks, setInitialBlocks] = useState<object | null>(
    collab ? (collab.initial.blocks ?? STARTER_LIVE) : STARTER_LIVE,
  );
  const [editorKey, setEditorKey] = useState(0);
  const [generated, setGenerated] = useState("");
  const [conn, setConn] = useState<Conn>("none");
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ pct: number; msg: string } | null>(null);
  const [lines, setLines] = useState<string[]>([]);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const wsRef = useRef<Blockly.WorkspaceSvg | null>(null);
  const fmRef = useRef<Firmata | null>(null);
  const runRef = useRef<RunHandle | null>(null);
  const serialTail = useRef("");
  const consoleEnd = useRef<HTMLDivElement>(null);

  const toolchain = useQuery({
    queryKey: ["arduino-status"],
    queryFn: () => apiGet<ToolchainStatus>("/arduino/status"),
    enabled: !!me,
    refetchInterval: (q) => (q.state.data?.ready ? false : 4000),
  });
  const projects = useQuery({
    queryKey: ["projects"],
    queryFn: () => apiGet<CodingProjectSummary[]>("/projects"),
    enabled: projectsOpen,
  });

  const log = useCallback(
    (s: string) => {
      setLines((l) => [...l, s].slice(-300));
      if (isStudent) collab?.send({ type: "console", line: s });
    },
    [isStudent, collab],
  );
  useEffect(() => {
    consoleEnd.current?.scrollIntoView({ block: "nearest" });
  }, [lines]);

  const regen = useCallback(() => {
    const ws = wsRef.current;
    if (!ws) return;
    try {
      setGenerated(mode === "upload" ? toArduino(ws) : toLiveJs(ws));
    } catch (e) {
      setGenerated("// " + (e instanceof Error ? e.message : String(e)));
    }
  }, [mode]);
  useEffect(() => {
    regen();
  }, [regen, board]);

  // Device unplugged
  useEffect(() => {
    if (!serialSupported()) return;
    const onGone = () => {
      runRef.current?.stop();
      fmRef.current = null;
      setConn("none");
      setRunning(false);
      log("🔌 Perangkat USB terlepas.");
      void link.disconnect();
    };
    navigator.serial.addEventListener("disconnect", onGone);
    return () => navigator.serial.removeEventListener("disconnect", onGone);
  }, [log]);

  // Close the port when leaving the page
  useEffect(
    () => () => {
      runRef.current?.stop();
      void link.disconnect();
    },
    [],
  );

  const changeBoard = async (b: BoardId, remote = false) => {
    if (!remote) collab?.send({ type: "settings", board: b });
    setActiveBoard(b);
    setBoardState(b);
    if (link.isOpen) {
      fmRef.current = null;
      await link.close();
      setConn("none");
      log(`Papan diganti ke ${BOARDS[b].label}. Hubungkan ulang.`);
    }
  };

  const changeMode = async (m: Mode, remote = false) => {
    if (m === mode) return;
    if (!remote) collab?.send({ type: "settings", mode: m });
    runRef.current?.stop();
    setRunning(false);
    setMode(m);
    if (editor === "text") setCode(m === "live" ? LIVE_TEXT_TEMPLATE : wsRef.current ? toArduino(wsRef.current) : "");
    const ws = wsRef.current;
    const hat = m === "live" ? "event_whenflag" : "event_arduino_start";
    if (!remote && ws && !ws.getTopBlocks(false).some((b) => b.type === hat)) {
      Blockly.serialization.workspaces.load(m === "live" ? STARTER_LIVE : STARTER_UPLOAD, ws);
      log(m === "live" ? "Contoh program Live dimuat." : "Contoh program Upload dimuat.");
    }
    if (link.isOpen) {
      fmRef.current = null;
      await link.close();
      setConn("none");
    }
  };

  const changeEditor = (e: Editor, remote = false) => {
    if (!remote) collab?.send({ type: "settings", editor: e });
    if (e === "text" && !code.trim()) setCode(mode === "upload" ? generated : LIVE_TEXT_TEMPLATE);
    setEditor(e);
  };

  // ---------- serial ----------
  const startFirmata = async () => {
    const fm = new Firmata(link, getBoard());
    setConn("connecting");
    await link.open(57600);
    link.onData = fm.handle;
    if (await fm.handshake()) {
      fmRef.current = fm;
      setConn("live");
      log(`✅ Terhubung ke ${getBoard().label} — ${fm.firmware}`);
    } else {
      setConn("nofirmware");
      log("⚠ Firmware Firmata tidak terdeteksi. Klik 'Pasang Firmware Live' untuk memasangnya.");
    }
  };

  const openMonitor = async () => {
    const dec = new TextDecoder();
    await link.open(9600);
    link.onData = (d) => {
      const text = serialTail.current + dec.decode(d, { stream: true });
      const parts = text.split(/\r?\n/);
      serialTail.current = parts.pop() ?? "";
      if (parts.length) setLines((l) => [...l, ...parts.map((p) => "» " + p)].slice(-300));
    };
    setConn("monitor");
  };

  const ensurePort = async () => {
    if (!serialSupported()) {
      toast.error("Browser ini tidak mendukung USB Serial. Gunakan Google Chrome atau Microsoft Edge di komputer.");
      return false;
    }
    if (link.port) return true;
    try {
      await link.request();
      return true;
    } catch {
      return false;
    }
  };

  const connect = async () => {
    if (!(await ensurePort())) return;
    try {
      if (mode === "live") await startFirmata();
      else await openMonitor();
    } catch (e) {
      setConn("none");
      toast.error("Gagal membuka port: " + (e instanceof Error ? e.message : ""));
    }
  };

  const disconnect = async () => {
    runRef.current?.stop();
    setRunning(false);
    fmRef.current = null;
    await link.disconnect();
    setConn("none");
    log("Koneksi diputus.");
  };

  const compileAndFlash = async (getHex: () => Promise<CompileOut>, label: string) => {
    if (!(await ensurePort())) return false;
    setConn("busy");
    fmRef.current = null;
    try {
      setProgress({ pct: 0, msg: "Mengompilasi kode..." });
      log(`⚙ Mengompilasi ${label} untuk ${getBoard().label}...`);
      const res = await getHex();
      if (!res.ok) {
        log("❌ Kompilasi gagal:\n" + res.log);
        toast.error("Kompilasi gagal — lihat konsol");
        setConn("none");
        return false;
      }
      log("✔ Kompilasi berhasil. Meng-upload ke papan...");
      await flash(link, getBoard(), res.hex, (pct, msg) => setProgress({ pct, msg }));
      log("✅ Upload selesai!");
      toast.success("Upload berhasil!");
      return true;
    } catch (e) {
      log("❌ Upload gagal: " + (e instanceof Error ? e.message : String(e)));
      toast.error("Upload gagal — lihat konsol");
      setConn("none");
      return false;
    } finally {
      setProgress(null);
    }
  };

  const uploadSketch = async () => {
    if (isTeacher) {
      collab?.send({ type: "command", action: "upload" });
      log("📡 Perintah upload dikirim ke perangkat siswa");
      return;
    }
    const source = editor === "text" ? code : generated;
    const ok = await compileAndFlash(() => apiPost<CompileOut>("/arduino/compile", { code: source, board }), "program");
    if (ok) await openMonitor().catch(() => setConn("none"));
  };

  const installFirmware = async () => {
    const ok = await compileAndFlash(() => apiPost<CompileOut>("/arduino/firmata", { board }), "firmware StandardFirmata");
    if (ok) await startFirmata().catch(() => setConn("none"));
  };

  // ---------- live run ----------
  const run = () => {
    if (isTeacher) {
      collab?.send({ type: "command", action: "run" });
      log("📡 Perintah jalankan dikirim ke perangkat siswa");
      return;
    }
    runRef.current?.stop();
    const source = editor === "text" ? code : wsRef.current ? toLiveJs(wsRef.current) : "";
    setRunning(true);
    log("🚩 Program dijalankan");
    const h = runLive(source, fmRef.current, log);
    runRef.current = h;
    void h.done.then(() => {
      if (runRef.current === h) setRunning(false);
    });
  };
  const stop = () => {
    if (isTeacher) collab?.send({ type: "command", action: "stop" });
    runRef.current?.stop();
    runRef.current = null;
    setRunning(false);
    log("⏹ Program dihentikan");
  };

  // ---------- projects ----------
  const payload = (): CodingProjectIn => ({
    name: name.trim() || "Proyek Tanpa Nama",
    board,
    mode,
    editor,
    blocks_json: wsRef.current ? JSON.stringify(Blockly.serialization.workspaces.save(wsRef.current)) : "",
    code,
  });
  const save = useMutation({
    mutationFn: () =>
      projectId ? apiPut<CodingProject>(`/projects/${projectId}`, payload()) : apiPost<CodingProject>("/projects", payload()),
    onSuccess: (p) => {
      setProjectId(p.id);
      qc.invalidateQueries({ queryKey: ["projects"] });
      toast.success("Proyek tersimpan");
    },
    onError: (e) => toast.error(errorMessage(e, "Gagal menyimpan proyek")),
  });
  const removeProject = useMutation({
    mutationFn: (id: string) => apiDelete<void>(`/projects/${id}`),
    onSuccess: (_, id) => {
      if (id === projectId) setProjectId(null);
      qc.invalidateQueries({ queryKey: ["projects"] });
    },
  });

  const loadState = (p: { board: BoardId; mode: Mode; editor: Editor; name: string; code: string; blocks: object | null; id: string | null }) => {
    runRef.current?.stop();
    setRunning(false);
    setActiveBoard(p.board);
    setBoardState(p.board);
    setMode(p.mode);
    setEditor(p.editor);
    setName(p.name);
    setCode(p.code);
    setProjectId(p.id);
    setInitialBlocks(p.blocks);
    setEditorKey((k) => k + 1);
    stage.reset();
  };

  const openProject = async (id: string) => {
    try {
      const p = await apiGet<CodingProject>(`/projects/${id}`);
      let blocks: object | null = null;
      try {
        blocks = p.blocks_json ? (JSON.parse(p.blocks_json) as object) : null;
      } catch {
        blocks = null;
      }
      loadState({ ...p, blocks });
      setProjectsOpen(false);
      log(`📂 Proyek "${p.name}" dibuka`);
    } catch (e) {
      toast.error(errorMessage(e, "Gagal membuka proyek"));
    }
  };

  const newProject = () =>
    loadState({ board, mode, editor: "block", name: "Proyek Baru", code: "", id: null, blocks: mode === "live" ? STARTER_LIVE : STARTER_UPLOAD });

  const downloadIno = () => {
    const blob = new Blob([editor === "text" && mode === "upload" ? code : generated], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${(name || "sketch").replace(/[^\w-]+/g, "_")}.ino`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  // ---------- live class sync ----------
  const live = useRef({ code, mode, board, editor });
  live.current = { code, mode, board, editor };
  const regenRef = useRef(regen);
  regenRef.current = regen;
  const cmdRef = useRef({ run, stop, uploadSketch, changeBoard, changeMode, changeEditor });
  cmdRef.current = { run, stop, uploadSketch, changeBoard, changeMode, changeEditor };
  const synced = useRef(false);
  const snap = useCallback(
    () => ({
      blocks_json: wsRef.current ? JSON.stringify(Blockly.serialization.workspaces.save(wsRef.current)) : "",
      ...live.current,
    }),
    [],
  );

  useEffect(() => {
    if (!collab) return;
    const off = collab.subscribe((m) => {
      const ws = wsRef.current;
      if (m.type === "blockly_event" && ws) {
        if (m.event?.type === "create" && ws.getBlockById(m.event.blockId)) return;
        Blockly.Events.disable();
        try {
          Blockly.Events.fromJson(m.event, ws).run(true);
        } catch {
          /* out of sync — next snapshot repairs it */
        } finally {
          Blockly.Events.enable();
        }
        regenRef.current();
      } else if (m.type === "code") setCode(m.code);
      else if (m.type === "settings") {
        if (m.board) void cmdRef.current.changeBoard(m.board, true);
        if (m.mode) void cmdRef.current.changeMode(m.mode, true);
        if (m.editor) cmdRef.current.changeEditor(m.editor, true);
      } else if (m.type === "console") setLines((l) => [...l, m.line].slice(-300));
      else if (m.type === "stage") stage.set(m.state);
      else if (m.type === "sync_request" && collab.role !== "observer") collab.send({ type: "sync_state", state: snap() });
      else if (m.type === "sync_state" && ws && !synced.current) {
        synced.current = true;
        const s = m.state;
        Blockly.Events.disable();
        try {
          ws.clear();
          if (s.blocks_json) Blockly.serialization.workspaces.load(JSON.parse(s.blocks_json), ws);
        } catch {
          /* ignore */
        } finally {
          Blockly.Events.enable();
        }
        setActiveBoard(s.board);
        setBoardState(s.board);
        setMode(s.mode);
        setEditor(s.editor);
        setCode(s.code);
        setTimeout(() => regenRef.current(), 0);
      } else if (m.type === "command" && collab.role === "student") {
        if (m.action === "run") cmdRef.current.run();
        else if (m.action === "stop") cmdRef.current.stop();
        else if (m.action === "upload") void cmdRef.current.uploadSketch();
      }
    });
    collab.send({ type: "sync_request" });
    return off;
  }, [collab, snap]);

  useEffect(() => {
    if (!collab || readOnly) return;
    const t = setInterval(() => collab.send({ type: "save", project: snap() }), 8000);
    return () => clearInterval(t);
  }, [collab, readOnly, snap]);

  useEffect(() => {
    if (!collab || !isStudent) return;
    let last = 0;
    let pending: number | undefined;
    const push = () => {
      last = Date.now();
      collab.send({ type: "stage", state: stage.get() });
    };
    return stage.subscribe(() => {
      window.clearTimeout(pending);
      if (Date.now() - last > 80) push();
      else pending = window.setTimeout(push, 80);
    });
  }, [collab, isStudent]);

  const toolbox = useMemo(() => (mode === "live" ? TOOLBOX_LIVE : TOOLBOX_UPLOAD), [mode]);
  const cmExt = useMemo(() => [mode === "upload" ? cpp() : javascript()], [mode]);
  const connected = conn === "live" || conn === "monitor" || conn === "nofirmware";
  const busy = conn === "busy" || conn === "connecting";

  return (
    <div className={cn("flex flex-col bg-slate-100", !collab && "min-h-[calc(100vh-4rem)]")} data-testid="coding-studio">
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-3 py-2">
        {!collab && (
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="h-9 w-52 rounded-full font-semibold"
            data-testid="coding-project-name"
            aria-label="Nama proyek"
          />
        )}
        <div className={cn("flex flex-wrap items-center gap-2", readOnly && "pointer-events-none opacity-60")}>
        <Select value={board} onValueChange={(v: string) => void changeBoard(v as BoardId)}>
          <SelectTrigger className="h-9 w-56 rounded-full" data-testid="coding-board-select">
            <Cpu className="h-4 w-4 text-emerald-600" />
            <SelectValue>{(v) => BOARDS[v as BoardId]?.label}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {Object.values(BOARDS).map((b) => (
              <SelectItem key={b.id} value={b.id} data-testid={`coding-board-option-${b.id}`}>
                {b.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Segmented
          value={mode}
          onChange={(m) => void changeMode(m)}
          testid="coding-mode"
          options={[
            { v: "live", label: "Mode Live", icon: <Zap className="h-3.5 w-3.5" /> },
            { v: "upload", label: "Mode Upload", icon: <Upload className="h-3.5 w-3.5" /> },
          ]}
        />
        <Segmented
          value={editor}
          onChange={changeEditor}
          testid="coding-editor"
          options={[
            { v: "block", label: "Blok", icon: <Blocks className="h-3.5 w-3.5" /> },
            { v: "text", label: mode === "upload" ? "Teks (C++)" : "Teks (JS)", icon: <Code2 className="h-3.5 w-3.5" /> },
          ]}
        />
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700" data-testid="coding-conn-status">
            <span className={cn("h-2 w-2 rounded-full", connected ? "bg-emerald-500" : busy ? "bg-amber-400 animate-pulse" : "bg-slate-400")} />
            {CONN_LABEL[conn]}
          </span>
          {isTeacher || readOnly ? null : !canHardware ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800" data-testid="coding-hardware-locked">
              <Lock className="h-3.5 w-3.5" /> {me ? "Arduino terkunci — beli kelas/materi untuk membuka" : "Masuk untuk memakai Arduino"}
            </span>
          ) : connected ? (
            <Button variant="outline" size="sm" className="rounded-full" onClick={() => void disconnect()} data-testid="coding-disconnect-button">
              <Plug className="mr-1 h-4 w-4" /> Putuskan
            </Button>
          ) : (
            <Button size="sm" className="rounded-full bg-emerald-600 hover:bg-emerald-700" onClick={() => void connect()} disabled={busy} data-testid="coding-connect-button">
              <Usb className="mr-1 h-4 w-4" /> Hubungkan USB
            </Button>
          )}
          {!collab && me && (<>
          <Button variant="outline" size="sm" className="rounded-full" onClick={newProject} data-testid="coding-new-button">
            <FilePlus2 className="mr-1 h-4 w-4" /> Baru
          </Button>
          <Button variant="outline" size="sm" className="rounded-full" onClick={() => setProjectsOpen(true)} data-testid="coding-open-projects-button">
            <FolderOpen className="mr-1 h-4 w-4" /> Proyek Saya
          </Button>
          <Button size="sm" className="rounded-full" onClick={() => save.mutate()} disabled={save.isPending} data-testid="coding-save-button">
            <Save className="mr-1 h-4 w-4" /> {save.isPending ? "Menyimpan..." : "Simpan"}
          </Button>
          </>)}
        </div>
      </div>

      {!serialSupported() && (
        <div className="bg-amber-100 px-4 py-2 text-sm text-amber-900" data-testid="coding-serial-unsupported">
          Browser ini belum mendukung koneksi USB (Web Serial). Untuk terhubung ke Arduino gunakan <b>Google Chrome</b> atau{" "}
          <b>Microsoft Edge</b> di komputer. Panggung & blok tetap bisa dicoba.
        </div>
      )}

      {/* main */}
      <div className="grid flex-1 gap-3 p-3 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="relative min-h-[520px] overflow-hidden rounded-2xl border-2 border-slate-200 bg-white">
          <div className={cn("absolute inset-0", editor !== "block" && "invisible")}>
            <BlocklyEditor
              key={editorKey}
              toolbox={toolbox}
              initialState={initialBlocks}
              readOnly={readOnly}
              onReady={(ws) => {
                wsRef.current = ws;
                regen();
              }}
              onChange={(e) => {
                regen();
                if (collab && !readOnly) collab.send({ type: "blockly_event", event: e.toJson() });
              }}
            />
          </div>
          {editor === "text" && (
            <div className="absolute inset-0 flex flex-col">
              <div className="flex items-center justify-between border-b bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
                <span>{mode === "upload" ? "Kode Arduino C++ (dikompilasi & di-upload)" : "JavaScript Live (dijalankan langsung)"}</span>
                <button
                  type="button"
                  className="font-semibold text-indigo-600 hover:underline"
                  onClick={() => setCode(mode === "upload" ? generated : LIVE_TEXT_TEMPLATE)}
                  data-testid="coding-copy-from-blocks"
                >
                  {mode === "upload" ? "Salin ulang dari blok" : "Kembalikan contoh"}
                </button>
              </div>
              <CodeMirror
                value={code}
                onChange={(v) => {
                  setCode(v);
                  collab?.send({ type: "code", code: v });
                }}
                editable={!readOnly}
                extensions={cmExt}
                height="100%"
                className="min-h-0 flex-1 overflow-auto text-sm"
                data-testid="coding-text-editor"
              />
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          {mode === "live" ? (
            <div className="rounded-2xl border-2 border-slate-200 bg-white p-3">
              <div className="mb-2 flex items-center gap-2">
                <Button onClick={run} disabled={readOnly} className="rounded-full bg-emerald-500 hover:bg-emerald-600" data-testid="coding-run-button">
                  <Flag className="mr-1 h-4 w-4" /> {isTeacher ? "Jalankan di siswa" : "Jalankan"}
                </Button>
                <Button onClick={stop} variant="outline" className="rounded-full" disabled={readOnly || (!running && !isTeacher)} data-testid="coding-stop-button">
                  <Square className="mr-1 h-4 w-4 fill-rose-500 text-rose-500" /> Stop
                </Button>
                <Button variant="ghost" size="sm" className="ml-auto" onClick={() => stage.reset()} data-testid="coding-stage-reset">
                  Reset panggung
                </Button>
              </div>
              <Stage />
              <div className="mt-3 space-y-2">
                {conn === "nofirmware" && (
                  <Button onClick={() => void installFirmware()} className="w-full rounded-full bg-orange-500 hover:bg-orange-600" data-testid="coding-install-firmware-button">
                    <PlugZap className="mr-1 h-4 w-4" /> Pasang Firmware Live ke Arduino
                  </Button>
                )}
                <PinMonitor fm={conn === "live" ? fmRef.current : null} />
              </div>
            </div>
          ) : (
            <div className="flex min-h-0 flex-col rounded-2xl border-2 border-slate-200 bg-white p-3">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <Button onClick={() => void uploadSketch()} disabled={busy || readOnly || (!canHardware && !isTeacher)} className="rounded-full bg-orange-500 hover:bg-orange-600" data-testid="coding-upload-button">
                  <Upload className="mr-1 h-4 w-4" /> {isTeacher ? "Upload di perangkat siswa" : "Upload ke Arduino"}
                </Button>
                <Button variant="outline" size="sm" className="rounded-full" onClick={downloadIno} data-testid="coding-download-ino">
                  <Download className="mr-1 h-4 w-4" /> .ino
                </Button>
              </div>
              <p className="mb-1 text-xs font-semibold text-slate-500">Kode Arduino dari blok</p>
              <pre className="max-h-80 overflow-auto rounded-xl bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-emerald-200" data-testid="coding-generated-code">
                {generated}
              </pre>
            </div>
          )}

          {progress && (
            <div className="rounded-2xl border-2 border-orange-200 bg-orange-50 p-3" data-testid="coding-upload-progress">
              <p className="text-xs font-semibold text-orange-800">{progress.msg} — {progress.pct}%</p>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-orange-100">
                <div className="h-full bg-orange-500 transition-[width] duration-200" style={{ width: `${progress.pct}%` }} />
              </div>
            </div>
          )}

          <div className="flex min-h-[180px] flex-1 flex-col rounded-2xl border-2 border-slate-900 bg-slate-950">
            <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1.5">
              <span className="text-xs font-bold text-slate-300">Konsol {mode === "upload" ? "& Serial Monitor" : ""}</span>
              <span className="flex items-center gap-3">
                <span className="text-[10px] text-slate-500" data-testid="coding-toolchain-status">
                  Compiler: {toolchain.data?.ready ? "siap" : toolchain.data?.installing ? "menyiapkan..." : toolchain.data?.error ? "error" : "..."}
                </span>
                <button type="button" className="text-[11px] text-slate-400 hover:text-white" onClick={() => setLines([])} data-testid="coding-console-clear">
                  Bersihkan
                </button>
              </span>
            </div>
            <div className="max-h-72 flex-1 overflow-auto p-3 font-mono text-[11px] leading-relaxed text-slate-200" data-testid="coding-console">
              {lines.length === 0 && <p className="text-slate-500">Pesan program, status upload, dan data Serial akan tampil di sini.</p>}
              {lines.map((l, i) => (
                <div key={i} className="whitespace-pre-wrap">{l}</div>
              ))}
              <div ref={consoleEnd} />
            </div>
          </div>
        </div>
      </div>

      <Dialog open={projectsOpen} onOpenChange={setProjectsOpen}>
        <DialogContent className="sm:max-w-lg" data-testid="coding-projects-dialog">
          <DialogHeader>
            <DialogTitle>Proyek Saya</DialogTitle>
            <DialogDescription>Buka kembali proyek coding yang sudah disimpan.</DialogDescription>
          </DialogHeader>
          <div className="max-h-96 space-y-2 overflow-auto">
            {projects.isLoading && <div className="h-16 animate-pulse rounded-xl bg-slate-100" />}
            {projects.data?.length === 0 && <p className="py-6 text-center text-sm text-slate-500" data-testid="coding-projects-empty">Belum ada proyek tersimpan.</p>}
            {projects.data?.map((p) => (
              <div key={p.id} className="flex items-center gap-3 rounded-xl border-2 border-slate-200 p-3" data-testid={`coding-project-${p.id}`}>
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => void openProject(p.id)} data-testid={`coding-project-open-${p.id}`}>
                  <p className="truncate font-semibold">{p.name}</p>
                  <p className="text-xs text-slate-500">
                    {BOARDS[p.board].label} · {p.mode === "live" ? "Live" : "Upload"} · {formatDate(p.updated_at)}
                  </p>
                </button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  className="text-rose-600"
                  onClick={() => window.confirm(`Hapus proyek "${p.name}"?`) && removeProject.mutate(p.id)}
                  data-testid={`coding-project-delete-${p.id}`}
                  aria-label="Hapus proyek"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
