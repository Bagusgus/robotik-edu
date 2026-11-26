// Stage (Scratch-like sprite) state store used by Live mode.
export interface SpriteState {
  x: number;
  y: number;
  dir: number; // 90 = right
  bubble: string;
  size: number;
}

type Listener = () => void;
const INIT: SpriteState = { x: 0, y: 0, dir: 90, bubble: "", size: 100 };

class StageStore {
  state: SpriteState = { ...INIT };
  private listeners = new Set<Listener>();

  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };

  get = () => this.state;

  set(patch: Partial<SpriteState>) {
    const s = { ...this.state, ...patch };
    s.x = Math.max(-240, Math.min(240, s.x));
    s.y = Math.max(-180, Math.min(180, s.y));
    this.state = s;
    this.listeners.forEach((l) => l());
  }

  reset() {
    this.set({ ...INIT });
  }
}

export const stage = new StageStore();
