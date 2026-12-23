// WebSocket client for a 1 Mentor 4 Murid class room + a WebRTC audio mesh on top of it.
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

const ICE: RTCIceServer[] = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
  { urls: ["turn:openrelay.metered.ca:80", "turn:openrelay.metered.ca:443", "turn:openrelay.metered.ca:443?transport=tcp"], username: "openrelayproject", credential: "openrelayproject" },
];
export type Slot = "audio" | "cam" | "screen";
const SLOTS: Slot[] = ["audio", "cam", "screen"];
export interface RemoteState { mic: boolean; cam: boolean; screen: boolean }
interface Peer { pc: RTCPeerConnection; streams: Partial<Record<Slot, MediaStream>>; audio?: HTMLAudioElement; state: string; remote: RemoteState }

/** Meet-style mesh: every pair has 3 fixed transceivers (mic, camera, screen); toggling only swaps tracks,
 *  so no renegotiation/glare after the first offer. STUN + public TURN fallback for strict networks. */
export class MediaMesh {
  peers = new Map<string, Peer>();
  tracks: Record<Slot, MediaStreamTrack | null> = { audio: null, cam: null, screen: null };
  active = false;
  needsUnlock = false;
  private send: (m: RoomMsg) => void;
  private onChange: () => void;
  /** who may hear my mic / whom I may hear (broadcast & private talk). Default: everyone. */
  private canSend: (peer: string) => boolean = () => true;
  private canHear: (peer: string) => boolean = () => true;
  setPolicy(canSend: (peer: string) => boolean, canHear: (peer: string) => boolean) {
    this.canSend = canSend;
    this.canHear = canHear;
    this.peers.forEach((p, id) => {
      void p.pc.getTransceivers()[0]?.sender.replaceTrack(this.trackFor(id, "audio")).catch(() => undefined);
      if (p.audio) p.audio.muted = !canHear(id);
    });
    this.onChange();
  }
  hears(peer: string) { return this.canHear(peer); }
  private trackFor(peer: string, slot: Slot) {
    return slot === "audio" && !this.canSend(peer) ? null : this.tracks[slot];
  }
  constructor(send: (m: RoomMsg) => void, onChange: () => void) {
    this.send = send;
    this.onChange = onChange;
  }
  get micOn() { return !!this.tracks.audio?.enabled; }
  get camOn() { return !!this.tracks.cam; }
  get screenOn() { return !!this.tracks.screen; }
  private ls: Partial<Record<Slot, MediaStream>> = {};
  local(slot: Slot) {
    const t = this.tracks[slot];
    if (!t) return null;
    if (this.ls[slot]?.getTracks()[0] !== t) this.ls[slot] = new MediaStream([t]);
    return this.ls[slot] ?? null;
  }

  async start(withMic: boolean) {
    if (withMic) {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      this.tracks.audio = s.getAudioTracks()[0];
    }
    this.active = true;
    this.send({ type: "voice_hello" });
    this.announce();
    this.onChange();
  }
  private announce() {
    this.send({ type: "media_state", state: { mic: this.micOn, cam: this.camOn, screen: this.screenOn } });
  }
  private apply(pc: RTCPeerConnection, peer: string) {
    pc.getTransceivers().forEach((t, i) => {
      const slot = SLOTS[i];
      if (!slot) return;
      try { t.direction = "sendrecv"; } catch { /* closed */ }
      void t.sender.replaceTrack(this.trackFor(peer, slot)).catch(() => undefined);
    });
  }
  private make(peer: string, initiator: boolean) {
    this.peers.get(peer)?.pc.close();
    const pc = new RTCPeerConnection({ iceServers: ICE });
    const p: Peer = { pc, streams: {}, state: "new", remote: this.peers.get(peer)?.remote ?? { mic: false, cam: false, screen: false } };
    if (initiator) {
      pc.addTransceiver("audio", { direction: "sendrecv" });
      pc.addTransceiver("video", { direction: "sendrecv" });
      pc.addTransceiver("video", { direction: "sendrecv" });
      this.apply(pc, peer);
    }
    pc.onicecandidate = (e) => e.candidate && this.send({ type: "signal", to: peer, data: { candidate: e.candidate.toJSON() } });
    pc.ontrack = (e) => {
      const slot = SLOTS[pc.getTransceivers().indexOf(e.transceiver)];
      if (!slot) return;
      p.streams[slot] = new MediaStream([e.track]);
      if (slot === "audio") {
        p.audio ??= new Audio();
        p.audio.autoplay = true;
        p.audio.srcObject = p.streams.audio ?? null;
        p.audio.muted = !this.canHear(peer);
        void p.audio.play().catch(() => { this.needsUnlock = true; this.onChange(); });
      }
      this.onChange();
    };
    pc.onconnectionstatechange = () => {
      p.state = pc.connectionState;
      if (pc.connectionState === "failed") pc.restartIce();
      this.onChange();
    };
    this.peers.set(peer, p);
    return p;
  }
  async onHello(peer: string) {
    if (!this.active) return;
    const { pc } = this.make(peer, true);
    await pc.setLocalDescription(await pc.createOffer());
    this.send({ type: "signal", to: peer, data: { sdp: pc.localDescription?.toJSON() } });
    this.announce();
  }
  async onSignal(peer: string, myId: string, data: { sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit }) {
    if (!this.active) return;
    if (data.sdp?.type === "offer") {
      const cur = this.peers.get(peer);
      if (cur && cur.pc.signalingState === "have-local-offer" && myId < peer) return; // impolite side keeps its own offer
      const { pc } = this.make(peer, false);
      await pc.setRemoteDescription(data.sdp);
      this.apply(pc, peer);
      await pc.setLocalDescription(await pc.createAnswer());
      this.send({ type: "signal", to: peer, data: { sdp: pc.localDescription?.toJSON() } });
      this.announce();
    } else if (data.sdp?.type === "answer") {
      const pc = this.peers.get(peer)?.pc;
      if (pc?.signalingState === "have-local-offer") await pc.setRemoteDescription(data.sdp);
    } else if (data.candidate) {
      await this.peers.get(peer)?.pc.addIceCandidate(data.candidate).catch(() => undefined);
    }
  }
  remoteState(peer: string, st: RemoteState) {
    const p = this.peers.get(peer);
    if (p) { p.remote = st; this.onChange(); }
  }
  unlock() {
    this.needsUnlock = false;
    this.peers.forEach((p) => void p.audio?.play().catch(() => undefined));
    this.onChange();
  }
  private swap(slot: Slot, track: MediaStreamTrack | null) {
    this.tracks[slot]?.stop();
    this.tracks[slot] = track;
    this.peers.forEach((p, id) => {
      const t = p.pc.getTransceivers()[SLOTS.indexOf(slot)];
      void t?.sender.replaceTrack(this.trackFor(id, slot)).catch(() => undefined);
    });
    this.announce();
    this.onChange();
  }
  async setMic(on: boolean) {
    if (on && !this.tracks.audio) {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      this.swap("audio", s.getAudioTracks()[0]);
      return;
    }
    if (this.tracks.audio) this.tracks.audio.enabled = on;
    this.announce();
    this.onChange();
  }
  async setCam(on: boolean) {
    if (!on) return this.swap("cam", null);
    const s = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
    this.swap("cam", s.getVideoTracks()[0]);
  }
  async setScreen(on: boolean, onEnded: () => void) {
    if (!on) return this.swap("screen", null);
    const s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
    const t = s.getVideoTracks()[0];
    t.onended = onEnded;
    this.swap("screen", t);
  }
  drop(peer: string) {
    const p = this.peers.get(peer);
    p?.pc.close();
    if (p?.audio) p.audio.srcObject = null;
    this.peers.delete(peer);
    this.onChange();
  }
  stop() {
    if (this.active) this.send({ type: "voice_bye" });
    [...this.peers.keys()].forEach((p) => this.drop(p));
    SLOTS.forEach((s) => { this.tracks[s]?.stop(); this.tracks[s] = null; });
    this.active = false;
    this.onChange();
  }
}
