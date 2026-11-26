// Live-mode runtime: runs generated/hand-written JavaScript against Firmata + the stage.
import type { Firmata } from "./firmata";
import { stage } from "./stage";

class StopSignal extends Error {}

export interface RunHandle {
  stop: () => void;
  done: Promise<void>;
}

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (
  ...args: string[]
) => (...a: unknown[]) => Promise<void>;

export const LIVE_API_NAMES = [
  "digitalWrite", "analogWrite", "servoWrite", "digitalRead", "analogRead",
  "wait", "move", "turn", "goTo", "say", "print", "spriteX", "spriteY", "__tick",
] as const;

export function runLive(code: string, fm: Firmata | null, log: (s: string) => void): RunHandle {
  let stopped = false;
  const guard = () => {
    if (stopped) throw new StopSignal();
  };
  let warned = false;
  const board = () => {
    guard();
    if (!fm) {
      if (!warned) log("ℹ Simulasi: Arduino belum terhubung — perintah pin dilewati (nilai baca = 0).");
      warned = true;
      return null;
    }
    return fm;
  };
  const num = (v: unknown) => Number(v) || 0;
  let ticks = 0;

  const api: Record<(typeof LIVE_API_NAMES)[number], (...a: unknown[]) => unknown> = {
    digitalWrite: (p, v) => board()?.digitalWrite(num(p), num(v)),
    analogWrite: (p, v) => board()?.analogWrite(num(p), num(v)),
    servoWrite: (p, v) => board()?.servoWrite(num(p), num(v)),
    digitalRead: (p) => board()?.digitalRead(num(p)) ?? 0,
    analogRead: (c) => board()?.analogRead(num(c)) ?? 0,
    wait: async (s) => {
      const end = Date.now() + num(s) * 1000;
      while (Date.now() < end) {
        guard();
        await new Promise((r) => setTimeout(r, Math.min(50, end - Date.now())));
      }
      guard();
    },
    move: async (n) => {
      guard();
      const s = stage.get();
      const rad = ((90 - s.dir) * Math.PI) / 180;
      stage.set({ x: s.x + num(n) * Math.cos(rad), y: s.y + num(n) * Math.sin(rad) });
      await new Promise((r) => setTimeout(r, 16));
    },
    turn: async (d) => {
      guard();
      stage.set({ dir: (stage.get().dir + num(d)) % 360 });
      await new Promise((r) => setTimeout(r, 16));
    },
    goTo: async (x, y) => {
      guard();
      stage.set({ x: num(x), y: num(y) });
    },
    say: async (t, secs) => {
      guard();
      stage.set({ bubble: String(t ?? "") });
      if (secs !== undefined) {
        await api.wait(secs);
        stage.set({ bubble: "" });
      }
    },
    print: (t) => {
      guard();
      log(String(t));
    },
    spriteX: () => Math.round(stage.get().x),
    spriteY: () => Math.round(stage.get().y),
    __tick: async () => {
      guard();
      // yield to the browser regularly so forever-loops never freeze the page
      if (++ticks % 20 === 0) await new Promise((r) => setTimeout(r, 0));
      else await Promise.resolve();
    },
  };

  const fn = new AsyncFunction(...LIVE_API_NAMES, code);
  const done = fn(...LIVE_API_NAMES.map((n) => api[n])).catch((e: unknown) => {
    if (e instanceof StopSignal) return;
    log("⚠ " + (e instanceof Error ? e.message : String(e)));
  });
  return {
    stop: () => {
      stopped = true;
    },
    done,
  };
}
