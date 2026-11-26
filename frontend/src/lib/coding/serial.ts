// Web Serial link with a serialized write queue and a byte queue for request/response protocols.
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export const serialSupported = () => typeof navigator !== "undefined" && "serial" in navigator;

export class ByteQueue {
  private buf: number[] = [];
  private waiter: (() => void) | null = null;

  push(d: Uint8Array) {
    for (const b of d) this.buf.push(b);
    this.waiter?.();
  }

  clear() {
    this.buf = [];
  }

  async read(n: number, timeoutMs: number): Promise<number[]> {
    const deadline = Date.now() + timeoutMs;
    while (this.buf.length < n) {
      const left = deadline - Date.now();
      if (left <= 0) throw new Error("timeout");
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, left);
        this.waiter = () => {
          clearTimeout(t);
          resolve();
        };
      });
      this.waiter = null;
    }
    return this.buf.splice(0, n);
  }
}

export class SerialLink {
  port: SerialPort | null = null;
  baud = 0;
  onData: ((d: Uint8Array) => void) | null = null;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private loop: Promise<void> | null = null;
  private closing = false;
  private chain: Promise<void> = Promise.resolve();

  get isOpen() {
    return this.baud > 0;
  }

  async request() {
    this.port = await navigator.serial.requestPort();
  }

  async open(baud: number) {
    if (!this.port) throw new Error("Pilih port USB terlebih dahulu");
    await this.close();
    await this.port.open({ baudRate: baud, bufferSize: 8192 });
    this.baud = baud;
    const port = this.port;
    this.loop = (async () => {
      while (port.readable && !this.closing) {
        const reader = port.readable.getReader();
        this.reader = reader;
        try {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            if (value) this.onData?.(value);
          }
        } catch {
          // device error or cancel — loop re-checks readable
        } finally {
          reader.releaseLock();
        }
      }
    })();
  }

  write(bytes: number[] | Uint8Array): Promise<void> {
    const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const job = this.chain.then(async () => {
      const w = this.port?.writable?.getWriter();
      if (!w) throw new Error("Port belum terbuka");
      try {
        await w.write(data);
      } finally {
        w.releaseLock();
      }
    });
    this.chain = job.catch(() => undefined);
    return job;
  }

  async setSignals(s: SerialOutputSignals) {
    await this.port?.setSignals(s);
  }

  async close() {
    if (!this.port || !this.baud) return;
    this.closing = true;
    try {
      await this.reader?.cancel();
    } catch {
      /* ignore */
    }
    await this.loop;
    await this.chain;
    try {
      await this.port.close();
    } catch {
      /* ignore */
    }
    this.closing = false;
    this.baud = 0;
    this.reader = null;
  }

  async disconnect() {
    await this.close();
    this.port = null;
  }
}

// One link for the whole app (a port can only be opened once).
export const link = new SerialLink();
