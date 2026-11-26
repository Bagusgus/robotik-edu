// Minimal Firmata 2.5 host (StandardFirmata @ 57600) for Live mode.
import type { BoardSpec } from "./boards";
import { type SerialLink, sleep } from "./serial";

export const PIN_MODE = { INPUT: 0, OUTPUT: 1, ANALOG: 2, PWM: 3, SERVO: 4, PULLUP: 11 } as const;

export class Firmata {
  firmware = "";
  digital: number[] = new Array(72).fill(0);
  analog: number[] = new Array(16).fill(0);
  onUpdate: (() => void) | null = null;
  private modes = new Map<number, number>();
  private reportedPorts = new Set<number>();
  private reportedAnalog = new Set<number>();
  private link: SerialLink;
  private board: BoardSpec;
  private cmd: number[] = [];
  private sysex: number[] | null = null;

  constructor(link: SerialLink, board: BoardSpec) {
    this.link = link;
    this.board = board;
  }

  handle = (data: Uint8Array) => {
    for (const b of data) this.byte(b);
  };

  private byte(b: number) {
    if (this.sysex) {
      if (b === 0xf7) {
        this.onSysex(this.sysex);
        this.sysex = null;
      } else this.sysex.push(b);
      return;
    }
    if (b === 0xf0) {
      this.sysex = [];
      return;
    }
    if (b & 0x80) this.cmd = [b];
    else if (this.cmd.length) this.cmd.push(b);
    if (this.cmd.length === 3) {
      const [c, lsb, msb] = this.cmd;
      const v = lsb | (msb << 7);
      if ((c & 0xf0) === 0xe0) this.analog[c & 0x0f] = v;
      else if ((c & 0xf0) === 0x90) {
        const port = c & 0x0f;
        for (let i = 0; i < 8; i++) this.digital[port * 8 + i] = (v >> i) & 1;
      }
      this.cmd = [];
      this.onUpdate?.();
    }
  }

  private onSysex(s: number[]) {
    if (s[0] === 0x79) {
      let name = "";
      for (let i = 3; i + 1 < s.length; i += 2) name += String.fromCharCode(s[i] | (s[i + 1] << 7));
      this.firmware = `${name} v${s[1]}.${s[2]}`;
      this.onUpdate?.();
    }
  }

  /** Waits for the firmware report after the board reboots. */
  async handshake(timeoutMs = 6000): Promise<boolean> {
    const end = Date.now() + timeoutMs;
    await sleep(1500);
    while (Date.now() < end) {
      if (this.firmware) {
        await this.link.write([0xf0, 0x7a, 50, 0, 0xf7]); // sampling 50ms
        return true;
      }
      await this.link.write([0xf0, 0x79, 0xf7]);
      await sleep(400);
    }
    return false;
  }

  private async mode(pin: number, mode: number) {
    if (this.modes.get(pin) === mode) return;
    this.modes.set(pin, mode);
    await this.link.write([0xf4, pin, mode]);
  }

  async digitalWrite(pin: number, value: number) {
    await this.mode(pin, PIN_MODE.OUTPUT);
    await this.link.write([0xf5, pin, value ? 1 : 0]);
  }

  private async analogMsg(pin: number, value: number) {
    const v = Math.max(0, Math.round(value));
    if (pin < 16) await this.link.write([0xe0 | pin, v & 0x7f, (v >> 7) & 0x7f]);
    else await this.link.write([0xf0, 0x6f, pin, v & 0x7f, (v >> 7) & 0x7f, 0xf7]);
  }

  async analogWrite(pin: number, value: number) {
    await this.mode(pin, PIN_MODE.PWM);
    await this.analogMsg(pin, Math.min(255, value));
  }

  async servoWrite(pin: number, angle: number) {
    await this.mode(pin, PIN_MODE.SERVO);
    await this.analogMsg(pin, Math.min(180, angle));
  }

  async digitalRead(pin: number): Promise<number> {
    const first = !this.reportedPorts.has(pin >> 3) || this.modes.get(pin) !== PIN_MODE.INPUT;
    await this.mode(pin, PIN_MODE.INPUT);
    if (!this.reportedPorts.has(pin >> 3)) {
      this.reportedPorts.add(pin >> 3);
      await this.link.write([0xd0 | (pin >> 3), 1]);
    }
    if (first) await sleep(120);
    return this.digital[pin];
  }

  async analogRead(channel: number): Promise<number> {
    if (!this.reportedAnalog.has(channel)) {
      this.reportedAnalog.add(channel);
      await this.mode(this.board.analogBase + channel, PIN_MODE.ANALOG);
      await this.link.write([0xc0 | channel, 1]);
      await sleep(120);
    }
    return this.analog[channel];
  }

  get watchedAnalog() {
    return [...this.reportedAnalog].sort((a, b) => a - b);
  }

  get watchedDigital() {
    return [...this.modes.entries()].filter(([, m]) => m === PIN_MODE.INPUT).map(([p]) => p);
  }
}
