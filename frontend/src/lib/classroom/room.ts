// WebSocket client for a private class room + a WebRTC audio mesh on top of it.
/* eslint-disable @typescript-eslint/no-explicit-any */
export type RoomMsg = { type: string; [k: string]: any };
type Handler = (m: RoomMsg) => void;

export class ClassSocket {
  private ws: WebSocket | null = null;
  private handlers = new Set<Handler>();
  private queue: string[] = [];

  connect(classId: string, token: string) {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${proto}://${location.host}/api/ws/classes/${classId}?token=${encodeURIComponent(token)}`);
    ws.onopen = () => {
      this.queue.forEach((q) => ws.send(q));
      this.queue = [];
    };
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data as string) as RoomMsg;
      this.handlers.forEach((h) => h(m));
    };
    ws.onclose = (e) => this.handlers.forEach((h) => h({ type: "closed", code: e.code }));
    this.ws = ws;
  }

  send = (m: RoomMsg) => {
    const s = JSON.stringify(m);
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(s);
    else this.queue.push(s);
  };

  subscribe = (h: Handler) => {
    this.handlers.add(h);
    return () => {
      this.handlers.delete(h);
    };
  };

  close() {
    this.ws?.close();
    this.ws = null;
    this.handlers.clear();
  }
}

const ICE = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];

export class VoiceMesh {
  pcs = new Map<string, RTCPeerConnection>();
  states = new Map<string, string>();
  local: MediaStream | null = null;
  muted = false;
  active = false;
  private audios = new Map<string, HTMLAudioElement>();
  private send: (m: RoomMsg) => void;
  private onChange: () => void;

  constructor(send: (m: RoomMsg) => void, onChange: () => void) {
    this.send = send;
    this.onChange = onChange;
  }

  async start(withMic: boolean) {
    if (withMic) {
      this.local = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    }
    this.active = true;
    this.send({ type: "voice_hello" });
    this.onChange();
  }

  private make(peer: string) {
    this.pcs.get(peer)?.close();
    const pc = new RTCPeerConnection({ iceServers: ICE });
    if (this.local) this.local.getTracks().forEach((t) => pc.addTrack(t, this.local!));
    else pc.addTransceiver("audio", { direction: "recvonly" });
    pc.onicecandidate = (e) => {
      if (e.candidate) this.send({ type: "signal", to: peer, data: { candidate: e.candidate.toJSON() } });
    };
    pc.ontrack = (e) => {
      let a = this.audios.get(peer);
      if (!a) {
        a = new Audio();
        a.autoplay = true;
        this.audios.set(peer, a);
      }
      a.srcObject = e.streams[0] ?? new MediaStream([e.track]);
      void a.play().catch(() => undefined);
    };
    pc.onconnectionstatechange = () => {
      this.states.set(peer, pc.connectionState);
      this.onChange();
    };
    this.pcs.set(peer, pc);
    return pc;
  }

  /** Someone joined voice: existing members place the call (one initiator per pair). */
  async onHello(peer: string) {
    if (!this.active) return;
    const pc = this.make(peer);
    await pc.setLocalDescription(await pc.createOffer());
    this.send({ type: "signal", to: peer, data: { sdp: pc.localDescription?.toJSON() } });
  }

  async onSignal(peer: string, data: { sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit }) {
    if (!this.active) return;
    if (data.sdp) {
      const pc = data.sdp.type === "offer" ? this.make(peer) : this.pcs.get(peer);
      if (!pc) return;
      await pc.setRemoteDescription(data.sdp);
      if (data.sdp.type === "offer") {
        await pc.setLocalDescription(await pc.createAnswer());
        this.send({ type: "signal", to: peer, data: { sdp: pc.localDescription?.toJSON() } });
      }
    } else if (data.candidate) {
      await this.pcs.get(peer)?.addIceCandidate(data.candidate).catch(() => undefined);
    }
  }

  drop(peer: string) {
    this.pcs.get(peer)?.close();
    this.pcs.delete(peer);
    this.states.delete(peer);
    const a = this.audios.get(peer);
    if (a) a.srcObject = null;
    this.audios.delete(peer);
    this.onChange();
  }

  setMuted(m: boolean) {
    this.muted = m;
    this.local?.getAudioTracks().forEach((t) => (t.enabled = !m));
    this.onChange();
  }

  stop() {
    if (this.active) this.send({ type: "voice_bye" });
    [...this.pcs.keys()].forEach((p) => this.drop(p));
    this.local?.getTracks().forEach((t) => t.stop());
    this.local = null;
    this.active = false;
    this.onChange();
  }
}
