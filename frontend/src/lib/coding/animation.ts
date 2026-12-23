// Animation mode: characters, backdrops, multi-sprite stage store, animal sounds and the event-driven runtime.
export interface Character { id: string; name: string; emoji: string; color: string; sound: string }
export const CHARACTERS: Character[] = [
  { id: "cat", name: "Cat", emoji: "🐱", color: "orange", sound: "meow" },
  { id: "dog", name: "Dog", emoji: "🐶", color: "brown", sound: "woof" },
  { id: "rabbit", name: "Rabbit", emoji: "🐰", color: "white", sound: "pop" },
  { id: "lion", name: "Lion", emoji: "🦁", color: "yellow", sound: "roar" },
  { id: "panda", name: "Panda", emoji: "🐼", color: "black", sound: "oink" },
  { id: "frog", name: "Frog", emoji: "🐸", color: "green", sound: "ribbit" },
  { id: "monkey", name: "Monkey", emoji: "🐵", color: "brown", sound: "ooh" },
  { id: "unicorn", name: "Unicorn", emoji: "🦄", color: "pink", sound: "neigh" },
  { id: "robot", name: "Robot", emoji: "🤖", color: "blue", sound: "beep" },
  { id: "dragon", name: "Dragon", emoji: "🐲", color: "green", sound: "roar" },
];
export const charById = (id: string) => CHARACTERS.find((c) => c.id === id) ?? CHARACTERS[0];

export interface Backdrop { id: string; name: string; sky: string; ground: string; groundColor: string; groundPct: number; deco: string }
export const BACKDROPS: Backdrop[] = [
  { id: "park", name: "Park", sky: "linear-gradient(#9BE7FF,#E0F7FF)", ground: "#4CAF50", groundColor: "green", groundPct: 25, deco: "🌳 ☁️ 🌼" },
  { id: "beach", name: "Beach", sky: "linear-gradient(#5AC8FA,#BDEBFF)", ground: "#F5D27A", groundColor: "yellow", groundPct: 22, deco: "🌴 ☀️ 🐚" },
  { id: "ocean", name: "Ocean", sky: "linear-gradient(#1E88E5,#0D47A1)", ground: "#0B3D91", groundColor: "blue", groundPct: 15, deco: "🐠 🫧 🪸" },
  { id: "space", name: "Space", sky: "radial-gradient(circle at 30% 30%,#3B1E6E,#0B0620)", ground: "#7C3AED", groundColor: "purple", groundPct: 12, deco: "⭐ 🪐 🌙" },
  { id: "city", name: "City", sky: "linear-gradient(#FFB36B,#FFE3C2)", ground: "#2B2B2B", groundColor: "black", groundPct: 18, deco: "🏢 🏠 🚦" },
  { id: "snow", name: "Snow", sky: "linear-gradient(#B3D4FF,#EEF5FF)", ground: "#FFFFFF", groundColor: "white", groundPct: 25, deco: "⛄ 🌲 ❄️" },
  { id: "castle", name: "Castle", sky: "linear-gradient(#F9A8D4,#FDE7F3)", ground: "#E11D48", groundColor: "red", groundPct: 14, deco: "🏰 🎈 ✨" },
];
export const backdropById = (id: string) => BACKDROPS.find((b) => b.id === id) ?? BACKDROPS[0];
export const COLOR_OPTS: [string, string][] = ["green", "blue", "red", "yellow", "orange", "purple", "pink", "brown", "white", "black"].map((c) => [c, c]);

export interface SpriteState { id: string; name: string; char: string; x: number; y: number; dir: number; size: number; visible: boolean; bubble: string; think: boolean }
export interface StageState { sprites: SpriteState[]; backdrops: string[]; backdrop: number }

/** Saved program for Animation mode (stored as JSON in blocks_json). */
export interface AnimTarget { id: string; kind: "stage" | "sprite"; name: string; char?: string; x?: number; y?: number; dir?: number; size?: number; visible?: boolean; blocks: object | null }
export interface AnimProject { targets: AnimTarget[]; backdrops: string[]; backdrop: number }

type L = () => void;
export class AnimStore {
  state: StageState = { sprites: [], backdrops: ["park"], backdrop: 0 };
  private ls = new Set<L>();
  subscribe = (l: L) => {
    this.ls.add(l);
    return () => {
      this.ls.delete(l);
    };
  };
  get = () => this.state;
  set(next: StageState) {
    this.state = next;
    this.ls.forEach((l) => l());
  }
  patch(id: string, p: Partial<SpriteState>) {
    this.set({
      ...this.state,
      sprites: this.state.sprites.map((s) => {
        if (s.id !== id) return s;
        const n = { ...s, ...p };
        n.x = Math.max(-240, Math.min(240, n.x));
        n.y = Math.max(-180, Math.min(180, n.y));
        return n;
      }),
    });
  }
  sprite = (id: string) => this.state.sprites.find((s) => s.id === id);
  loadFrom(p: AnimProject) {
    this.set({
      backdrops: p.backdrops.length ? p.backdrops : ["park"],
      backdrop: Math.min(p.backdrop, Math.max(0, p.backdrops.length - 1)),
      sprites: p.targets.filter((t) => t.kind === "sprite").map((t) => ({
        id: t.id, name: t.name, char: t.char ?? "cat", x: t.x ?? 0, y: t.y ?? 0, dir: t.dir ?? 90, size: t.size ?? 100,
        visible: t.visible ?? true, bubble: "", think: false,
      })),
    });
  }
}
export const anim = new AnimStore();
/** Store of the studio the user last touched — used by block dropdowns (sprite/backdrop names). */
export const animRef: { current: AnimStore } = { current: anim };

export const STARTER_ANIM = (): AnimProject => ({
  backdrops: ["park", "beach"],
  backdrop: 0,
  targets: [
    { id: "stage", kind: "stage", name: "Stage", blocks: null },
    {
      id: "s1", kind: "sprite", name: "Cat", char: "cat", x: -120, y: -60, dir: 90, size: 100, visible: true,
      blocks: {
        blocks: {
          languageVersion: 0,
          blocks: [{
            type: "event_whenflag", x: 30, y: 30,
            next: { block: { type: "looks_sayfor", inputs: { TEXT: { shadow: { type: "text", fields: { TEXT: "Hello!" } } }, SECS: { shadow: { type: "math_number", fields: { NUM: 2 } } } },
              next: { block: { type: "sound_play", fields: { SOUND: "meow" }, next: { block: { type: "controls_repeat_ext", inputs: { TIMES: { shadow: { type: "math_number", fields: { NUM: 10 } } }, DO: { block: { type: "motion_move", inputs: { STEPS: { shadow: { type: "math_number", fields: { NUM: 10 } } } } } } } } } } } } },
          }],
        },
      },
    },
  ],
});

// ---------- sounds (synthesised, no files) ----------
export const SOUNDS: [string, string][] = [
  ["meow", "meow"], ["woof", "woof"], ["roar", "roar"], ["ribbit", "ribbit"], ["oink", "oink"], ["moo", "moo"],
  ["tweet", "tweet"], ["quack", "quack"], ["neigh", "neigh"], ["ooh", "ooh ooh"], ["beep", "robot beep"], ["pop", "pop"], ["drum", "drum"],
];
let ctx: AudioContext | null = null;
function tone(type: OscillatorType, f0: number, f1: number, t0: number, dur: number, vol = 0.25) {
  const c = ctx!;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t0);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(c.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}
function noise(t0: number, dur: number, vol = 0.3, lp = 800) {
  const c = ctx!;
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const s = c.createBufferSource();
  const f = c.createBiquadFilter();
  const g = c.createGain();
  f.type = "lowpass";
  f.frequency.value = lp;
  g.gain.value = vol;
  s.buffer = buf;
  s.connect(f).connect(g).connect(c.destination);
  s.start(t0);
}
/** Plays an animal sound; resolves with its length in seconds. */
export function playSound(id: string): number {
  ctx ??= new AudioContext();
  void ctx.resume();
  const t = ctx.currentTime + 0.01;
  switch (id) {
    case "meow": tone("sawtooth", 600, 900, t, 0.15, 0.15); tone("sawtooth", 900, 450, t + 0.15, 0.35, 0.15); return 0.5;
    case "woof": tone("square", 260, 140, t, 0.12); noise(t, 0.1, 0.2); tone("square", 240, 130, t + 0.22, 0.14); noise(t + 0.22, 0.1, 0.2); return 0.4;
    case "roar": noise(t, 0.9, 0.5, 500); tone("sawtooth", 110, 70, t, 0.9, 0.2); return 0.9;
    case "ribbit": tone("square", 300, 220, t, 0.08); tone("square", 320, 240, t + 0.12, 0.12); return 0.25;
    case "oink": tone("sawtooth", 200, 320, t, 0.12, 0.2); tone("sawtooth", 210, 330, t + 0.18, 0.12, 0.2); return 0.32;
    case "moo": tone("sawtooth", 140, 110, t, 1, 0.18); return 1;
    case "tweet": for (let i = 0; i < 3; i++) tone("sine", 2200, 3400, t + i * 0.12, 0.08, 0.2); return 0.36;
    case "quack": tone("square", 520, 380, t, 0.18, 0.2); tone("square", 500, 360, t + 0.25, 0.18, 0.2); return 0.45;
    case "neigh": for (let i = 0; i < 5; i++) tone("sawtooth", 900 - i * 80, 700 - i * 80, t + i * 0.09, 0.09, 0.12); return 0.5;
    case "ooh": tone("sine", 300, 600, t, 0.2); tone("sine", 320, 650, t + 0.25, 0.2); return 0.45;
    case "beep": tone("square", 880, 880, t, 0.1, 0.15); tone("square", 660, 660, t + 0.15, 0.1, 0.15); return 0.25;
    case "drum": tone("sine", 160, 50, t, 0.3, 0.5); noise(t, 0.05, 0.3, 3000); return 0.3;
    default: tone("sine", 400, 1200, t, 0.08, 0.3); return 0.1;
  }
}

// ---------- input state ----------
export const input = { keys: new Set<string>(), mouseX: 0, mouseY: 0, mouseDown: false };
export const keyName = (e: KeyboardEvent): string | null =>
  ({ " ": "space", ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", Enter: "enter", Shift: "shift" } as Record<string, string>)[e.key] ??
  (e.key.length === 1 ? e.key.toLowerCase() : null);

// ---------- runtime ----------
class StopSignal extends Error {}
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (...a: string[]) => (...v: unknown[]) => Promise<void>;
const API = ["on", "move", "turn", "goTo", "glide", "changeX", "changeY", "setX", "setY", "pointDir", "say", "think", "show", "hide",
  "setSize", "changeSize", "switchBackdrop", "nextBackdrop", "backdropName", "play", "playWait", "broadcast", "broadcastWait",
  "wait", "waitUntil", "touching", "touchingColor", "keyPressed", "mouseDown", "mouseX", "mouseY", "spriteX", "spriteY", "direction", "stopAll", "__tick"] as const;

export interface AnimRun { stop: () => void; fire: (ev: string) => void; running: () => boolean }

const SPRITE_R = 28;
function overlaps(a: SpriteState, b: SpriteState) {
  const r = SPRITE_R * (a.size / 100) + SPRITE_R * (b.size / 100);
  return Math.hypot(a.x - b.x, a.y - b.y) < r * 0.8;
}

export function runAnimation(targets: { id: string; code: string }[], onError: (m: string) => void, onEnd: () => void, anim: AnimStore = animRef.current, onSound?: (id: string) => void): AnimRun {
  let stopped = false;
  const handlers = new Map<string, (() => Promise<void>)[]>();
  const live = new Set<Promise<void>>();
  const guard = () => {
    if (stopped) throw new StopSignal();
  };
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const n = (v: unknown) => Number(v) || 0;
  let ticks = 0;

  const fireAll = (ev: string) => {
    const list = handlers.get(ev) ?? [];
    const ps = list.map((h) => {
      const p = h().catch((e: unknown) => {
        if (!(e instanceof StopSignal)) onError(e instanceof Error ? e.message : String(e));
      });
      live.add(p);
      void p.finally(() => {
        live.delete(p);
        if (!live.size && stopped) onEnd();
      });
      return p;
    });
    return Promise.all(ps);
  };

  const switchTo = (i: number) => {
    const s = anim.get();
    const idx = ((i % s.backdrops.length) + s.backdrops.length) % s.backdrops.length;
    anim.set({ ...s, backdrop: idx });
    void fireAll("backdrop:" + s.backdrops[idx]);
  };

  const make = (id: string) => {
    const me = () => anim.sprite(id);
    const p = (patch: Partial<SpriteState>) => {
      guard();
      if (me()) anim.patch(id, patch);
    };
    const api: Record<(typeof API)[number], (...a: unknown[]) => unknown> = {
      on: (ev, fn) => {
        const k = String(ev) === "click" ? "click:" + id : String(ev);
        handlers.set(k, [...(handlers.get(k) ?? []), fn as () => Promise<void>]);
      },
      move: async (steps) => {
        const s = me();
        if (!s) return;
        const rad = ((90 - s.dir) * Math.PI) / 180;
        p({ x: s.x + n(steps) * Math.cos(rad), y: s.y + n(steps) * Math.sin(rad) });
        await sleep(16);
      },
      turn: async (d) => {
        const s = me();
        if (s) p({ dir: (((s.dir + n(d)) % 360) + 360) % 360 });
        await sleep(16);
      },
      pointDir: (d) => p({ dir: n(d) }),
      goTo: (x, y) => p({ x: n(x), y: n(y) }),
      glide: async (secs, x, y) => {
        const s = me();
        if (!s) return;
        const [x0, y0, T] = [s.x, s.y, Math.max(0.01, n(secs)) * 1000];
        const t0 = Date.now();
        while (Date.now() - t0 < T) {
          const k = (Date.now() - t0) / T;
          p({ x: x0 + (n(x) - x0) * k, y: y0 + (n(y) - y0) * k });
          await sleep(16);
        }
        p({ x: n(x), y: n(y) });
      },
      changeX: (d) => p({ x: (me()?.x ?? 0) + n(d) }),
      changeY: (d) => p({ y: (me()?.y ?? 0) + n(d) }),
      setX: (v) => p({ x: n(v) }),
      setY: (v) => p({ y: n(v) }),
      say: async (t, secs) => {
        p({ bubble: String(t ?? ""), think: false });
        if (secs !== undefined) {
          await api.wait(secs);
          p({ bubble: "" });
        }
      },
      think: async (t, secs) => {
        p({ bubble: String(t ?? ""), think: true });
        if (secs !== undefined) {
          await api.wait(secs);
          p({ bubble: "" });
        }
      },
      show: () => p({ visible: true }),
      hide: () => p({ visible: false }),
      setSize: (v) => p({ size: Math.max(10, Math.min(300, n(v))) }),
      changeSize: (v) => p({ size: Math.max(10, Math.min(300, (me()?.size ?? 100) + n(v))) }),
      switchBackdrop: (name) => {
        guard();
        const i = anim.get().backdrops.indexOf(String(name));
        if (i >= 0) switchTo(i);
      },
      nextBackdrop: () => {
        guard();
        switchTo(anim.get().backdrop + 1);
      },
      backdropName: () => anim.get().backdrops[anim.get().backdrop] ?? "",
      play: (s) => {
        guard();
        onSound?.(String(s));
        playSound(String(s));
      },
      playWait: async (s) => {
        guard();
        onSound?.(String(s));
        await api.wait(playSound(String(s)));
      },
      broadcast: (m) => {
        guard();
        void fireAll("msg:" + String(m));
      },
      broadcastWait: async (m) => {
        guard();
        await fireAll("msg:" + String(m));
      },
      wait: async (s) => {
        const end = Date.now() + n(s) * 1000;
        while (Date.now() < end) {
          guard();
          await sleep(Math.min(30, end - Date.now()));
        }
        guard();
      },
      waitUntil: async (cond) => {
        while (!(await (cond as () => Promise<boolean>)())) {
          guard();
          await sleep(20);
        }
      },
      touching: (what) => {
        const s = me();
        if (!s || !s.visible) return false;
        const w = String(what);
        const r = SPRITE_R * (s.size / 100);
        if (w === "_edge_") return Math.abs(s.x) + r >= 240 || Math.abs(s.y) + r >= 180;
        if (w === "_mouse_") return Math.hypot(s.x - input.mouseX, s.y - input.mouseY) < r;
        const o = anim.get().sprites.find((x) => x.name === w && x.id !== id);
        return !!o && o.visible && overlaps(s, o);
      },
      touchingColor: (c) => {
        const s = me();
        if (!s || !s.visible) return false;
        const st = anim.get();
        const bd = backdropById(st.backdrops[st.backdrop]);
        const groundTop = -180 + (360 * bd.groundPct) / 100;
        if (bd.groundColor === c && s.y - SPRITE_R * (s.size / 100) <= groundTop) return true;
        return st.sprites.some((o) => o.id !== id && o.visible && charById(o.char).color === c && overlaps(s, o));
      },
      keyPressed: (k) => (String(k) === "any" ? input.keys.size > 0 : input.keys.has(String(k))),
      mouseDown: () => input.mouseDown,
      mouseX: () => Math.round(input.mouseX),
      mouseY: () => Math.round(input.mouseY),
      spriteX: () => Math.round(me()?.x ?? 0),
      spriteY: () => Math.round(me()?.y ?? 0),
      direction: () => Math.round(me()?.dir ?? 90),
      stopAll: () => {
        stopped = true;
        throw new StopSignal();
      },
      __tick: async () => {
        guard();
        if (++ticks % 20 === 0) await sleep(0);
      },
    };
    return api;
  };

  for (const t of targets) {
    try {
      const api = make(t.id);
      void new AsyncFunction(...API, t.code)(...API.map((k) => api[k]));
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    }
  }
  setTimeout(() => void fireAll("flag"), 0);
  return {
    stop: () => {
      stopped = true;
      if (!live.size) onEnd();
    },
    fire: (ev) => {
      if (!stopped) void fireAll(ev);
    },
    running: () => !stopped,
  };
}
