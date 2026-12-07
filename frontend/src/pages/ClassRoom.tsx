import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useMe } from "@/hooks/useMe";
import { useAuth } from "@clerk/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, ClipboardCheck, Headphones, Lock, LockOpen, MessageCircle, Mic, MicOff, MonitorUp, PhoneOff, Play, Radio, Save, Send, Settings2, Square, Timer, Video, VideoOff, Volume2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import CodingStudio, { type CollabBridge } from "@/pages/CodingStudio";
import { STATUS_LABEL, STATUS_STYLE } from "@/pages/Classes";
import { apiGet, apiPatch, apiPost, apiPut, errorMessage } from "@/lib/api";
import { ClassSocket, MediaMesh, type RoomMsg } from "@/lib/classroom/room";
import type { ClassDetail, ClassMessage, ClassSession, ClassStatus } from "@/lib/types";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CriteriaPlanner, ensurePlan } from "@/components/ClassPlanning";

type Peer = { peer_id: string; user_id: string; name: string; role: string };
const ROLE_NAME: Record<string, string> = { teacher: "Teacher", student: "Student", observer: "Admin (pantau)" };

function VideoEl({ stream, muted = false, className, testid }: { stream: MediaStream | null | undefined; muted?: boolean; className?: string; testid?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== (stream ?? null)) ref.current.srcObject = stream ?? null;
  }, [stream]);
  return <video ref={ref} autoPlay playsInline muted={muted} className={className} data-testid={testid} />;
}

function ChatPopup({ messages, canSend, title, onSend, myId, initialOpen }: { messages: ClassMessage[]; canSend: boolean; title: string; onSend: (t: string) => void; myId: string; initialOpen: boolean }) {
  const [open, setOpen] = useState(initialOpen);
  const [text, setText] = useState("");
  const [seen, setSeen] = useState(0);
  const end = useRef<HTMLDivElement>(null);
  const unread = open ? 0 : Math.max(0, messages.length - seen);
  useEffect(() => {
    if (open) {
      setSeen(messages.length);
      end.current?.scrollIntoView({ block: "nearest" });
    }
  }, [open, messages.length]);
  const submit = () => {
    if (!text.trim()) return;
    onSend(text.trim());
    setText("");
  };
  return (
    <>
      <button type="button" onClick={() => setOpen((o) => !o)} className="fixed bottom-24 right-6 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-indigo-600 text-white shadow-[0_6px_0_0_#3730A3] transition-transform hover:-translate-y-0.5" data-testid="class-chat-toggle" aria-label="Chat kelas">
        {open ? <X className="h-6 w-6" /> : <MessageCircle className="h-6 w-6" />}
        {unread > 0 && <span className="absolute -right-1 -top-1 rounded-full bg-orange-500 px-1.5 text-xs font-bold" data-testid="class-chat-unread">{unread}</span>}
      </button>
      {open && (
        <div className="fixed bottom-40 right-6 z-50 flex h-[420px] w-[min(360px,calc(100vw-3rem))] flex-col overflow-hidden rounded-3xl border-2 border-slate-900 bg-white shadow-[6px_6px_0_0_#0F172A]" data-testid="class-chat-panel">
          <div className="bg-indigo-600 px-4 py-3 text-sm font-bold text-white">{title}</div>
          <div className="flex-1 space-y-2 overflow-y-auto p-3" data-testid="class-chat-messages">
            {messages.length === 0 && <p className="pt-6 text-center text-xs text-slate-500">Belum ada pesan.</p>}
            {messages.map((m) => (
              <div key={m.id} className={cn("flex flex-col", m.user_id === myId ? "items-end" : "items-start")}>
                <span className="text-[10px] text-slate-500">{m.author_name} · {ROLE_NAME[m.author_role] ?? m.author_role}</span>
                <span className={cn("max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm", m.user_id === myId ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-800")} data-testid="class-chat-message">{m.text}</span>
              </div>
            ))}
            <div ref={end} />
          </div>
          <div className="flex items-end gap-2 border-t p-2">
            <Textarea value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }} disabled={!canSend}
              placeholder={canSend ? "Tulis pesan... (nomor telepon tidak diizinkan)" : "Chat aktif saat kelas berlangsung"} rows={1} className="min-h-0 resize-none rounded-2xl text-sm" data-testid="class-chat-input" />
            <Button size="icon" className="rounded-full" onClick={submit} disabled={!canSend || !text.trim()} data-testid="class-chat-send" aria-label="Kirim"><Send className="h-4 w-4" /></Button>
          </div>
        </div>
      )}
    </>
  );
}

function Countdown({ startedAt, minutes }: { startedAt: string; minutes: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, new Date(startedAt).getTime() + minutes * 60000 - now);
  const mm = Math.floor(left / 60000);
  const ss = Math.floor((left % 60000) / 1000);
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold", left < 300000 ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-slate-700")} data-testid="classroom-countdown"><Timer className="h-3.5 w-3.5" /> {mm}:{String(ss).padStart(2, "0")}</span>;
}

function SessionsDialog({ c, canGrade, open, onOpenChange }: { c: ClassDetail; canGrade: boolean; open: boolean; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const sessions = useQuery({ queryKey: ["class-sessions", c.id], queryFn: () => apiGet<ClassSession[]>(`/classes/${c.id}/sessions`), enabled: open });
  const [draft, setDraft] = useState<Record<number, Record<string, number>>>({});
  const [settings, setSettings] = useState({ meetings_total: c.meetings_total, duration_min: c.duration_min });
  const [plan, setPlan] = useState<string[][]>(c.meeting_criteria ?? []);
  const grade = useMutation({
    mutationFn: (s: ClassSession) => apiPut(`/classes/${c.id}/sessions/${s.no}/grade`, { scores: { ...s.scores, ...(draft[s.no] ?? {}) }, note: s.note }),
    onSuccess: () => {
      toast.success("Nilai disimpan");
      qc.invalidateQueries({ queryKey: ["class-sessions", c.id] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const saveSettings = useMutation({
    mutationFn: () => apiPatch(`/classes/${c.id}/settings`, { meetings_total: Number(settings.meetings_total), duration_min: Number(settings.duration_min), criteria: c.criteria, meeting_criteria: ensurePlan(Number(settings.meetings_total), plan).map((r) => r.map((x) => x.trim()).filter(Boolean)) }),
    onSuccess: () => {
      toast.success("Pengaturan kelas disimpan");
      qc.invalidateQueries({ queryKey: ["class", c.id] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" data-testid="class-sessions-dialog">
        <DialogHeader>
          <DialogTitle>Pertemuan & Nilai</DialogTitle>
          <DialogDescription>Progres {c.meetings_done}/{c.meetings_total} pertemuan · durasi {c.duration_min} menit per pertemuan.</DialogDescription>
        </DialogHeader>
        {canGrade && (
          <div className="grid gap-3 rounded-2xl bg-slate-50 p-3 sm:grid-cols-3" data-testid="class-settings-form">
            <div className="grid gap-1"><Label>Jumlah pertemuan</Label><Input type="number" min={1} value={settings.meetings_total} onChange={(e) => setSettings({ ...settings, meetings_total: Number(e.target.value) })} data-testid="class-settings-meetings" /></div>
            <div className="grid gap-1"><Label>Durasi (menit)</Label><Input type="number" min={5} value={settings.duration_min} onChange={(e) => setSettings({ ...settings, duration_min: Number(e.target.value) })} data-testid="class-settings-duration" /></div>
            <div className="grid gap-1 sm:col-span-3"><Label>Indeks penilaian per pertemuan</Label><CriteriaPlanner meetings={Number(settings.meetings_total)} plan={plan} onChange={setPlan} /></div>
            <Button size="sm" className="rounded-full sm:col-span-3 sm:justify-self-end" onClick={() => saveSettings.mutate()} data-testid="class-settings-save"><Settings2 className="mr-1 h-4 w-4" /> Simpan pengaturan</Button>
          </div>
        )}
        <div className="space-y-3">
          {sessions.data?.length === 0 && <p className="py-4 text-center text-sm text-slate-500" data-testid="class-sessions-empty">Belum ada pertemuan selesai.</p>}
          {sessions.data?.map((s) => (
            <div key={s.no} className="rounded-2xl border-2 border-slate-200 p-3" data-testid={`class-session-${s.no}`}>
              <div className="flex items-center justify-between">
                <p className="font-bold">Pertemuan {s.no}</p>
                <p className="text-xs text-slate-500">{formatDate(s.started_at)} · Rata-rata: <b data-testid={`class-session-avg-${s.no}`}>{s.average ?? "-"}</b></p>
              </div>
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                {(s.criteria.length ? s.criteria : ["Nilai"]).map((k) => (
                  <label key={k} className="grid gap-1 text-xs font-semibold text-slate-600">{k}
                    <Input type="number" min={0} max={100} disabled={!canGrade} defaultValue={s.scores[k] ?? ""} onChange={(e) => setDraft((d) => ({ ...d, [s.no]: { ...(d[s.no] ?? {}), [k]: Number(e.target.value) } }))} data-testid={`class-score-${s.no}-${k}`} />
                  </label>
                ))}
              </div>
              {canGrade && <Button size="sm" variant="outline" className="mt-2 rounded-full" onClick={() => grade.mutate(s)} data-testid={`class-grade-save-${s.no}`}>Simpan nilai</Button>}
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function ClassRoom() {
  const { id = "" } = useParams();
  const { getToken, userId } = useAuth();
  const { me } = useMe();
  const [params] = useSearchParams();
  const qc = useQueryClient();
  const detail = useQuery({ queryKey: ["class", id], queryFn: () => apiGet<ClassDetail>(`/classes/${id}`) });
  const history = useQuery({ queryKey: ["class-messages", id], queryFn: () => apiGet<ClassMessage[]>(`/classes/${id}/messages`) });
  const [socket, setSocket] = useState<ClassSocket | null>(null);
  const [role, setRole] = useState<"teacher" | "student" | "observer" | null>(null);
  const [myPeer, setMyPeer] = useState("");
  const [status, setStatus] = useState<ClassStatus | null>(null);
  const [peers, setPeers] = useState<Peer[]>([]);
  const [live, setLive] = useState<ClassMessage[]>([]);
  const [locked, setLocked] = useState(false);
  const [remoteScreen, setRemoteScreen] = useState(false);
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const [big, setBig] = useState<string | null>(null);
  const [, bump] = useState(0);
  const meshRef = useRef<MediaMesh | null>(null);
  const peerRef = useRef("");

  useEffect(() => {
    let cancelled = false;
    const s = new ClassSocket();
    const mesh = new MediaMesh(s.send, () => bump((n) => n + 1));
    meshRef.current = mesh;
    s.subscribe((m: RoomMsg) => {
      if (m.type === "welcome") {
        setRole(m.role);
        setStatus(m.status);
        setPeers(m.peers);
        setLocked(!!m.locked);
        setRemoteScreen(!!m.screen);
        setMyPeer(m.peer_id);
        peerRef.current = m.peer_id;
      } else if (m.type === "presence") {
        setPeers(m.peers);
        if (m.left) mesh.drop(m.left);
      } else if (m.type === "class_status") {
        setStatus(m.status);
        qc.invalidateQueries({ queryKey: ["class", id] });
        qc.invalidateQueries({ queryKey: ["classes"] });
        if (m.status !== "active") {
          mesh.stop();
          setRemoteScreen(false);
          if (m.reason === "timeout") toast.info("Waktu pertemuan habis — kelas berakhir otomatis.");
        }
      } else if (m.type === "chat") setLive((l) => (l.some((x) => x.id === m.message.id) ? l : [...l, m.message]));
      else if (m.type === "voice_hello") void mesh.onHello(m.from);
      else if (m.type === "voice_bye") mesh.drop(m.from);
      else if (m.type === "signal") void mesh.onSignal(m.from, peerRef.current, m.data);
      else if (m.type === "media_state") mesh.remoteState(m.from, m.state);
      else if (m.type === "lock") setLocked(!!m.locked);
      else if (m.type === "screen") setRemoteScreen(!!m.on);
      else if (m.type === "error") toast.error(m.detail);
      else if (m.type === "mute") {
        void mesh.setMic(false);
        toast.info(`Mikrofon Anda dimatikan oleh ${m.by === "teacher" ? "Teacher" : "Admin"}`);
      } else if (m.type === "closed" && m.code >= 4400) toast.error("Tidak punya akses ke kelas ini");
    });
    void getToken().then((t) => {
      if (cancelled || !t) return;
      s.connect(id, t);
      setSocket(s);
    });
    return () => {
      cancelled = true;
      mesh.stop();
      s.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const effStatus = status ?? detail.data?.status ?? null;
  const studioRole = role && effStatus === "active" ? role : "observer";
  const project = detail.data?.project;
  const bridge = useMemo<CollabBridge | null>(() => {
    if (!socket || !role || !project) return null;
    return { role: studioRole, initial: { blocks_json: project.blocks_json, code: project.code, mode: project.mode, board: project.board, editor: project.editor }, send: socket.send, subscribe: socket.subscribe };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socket, role, studioRole, !!project]);

  const transition = useMutation({
    mutationFn: (action: "start" | "end") => apiPost(`/classes/${id}/${action}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["class", id] }),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const saveProgram = useMutation({
    mutationFn: (name: string) => apiPost(`/classes/${id}/save-program`, { name }),
    onSuccess: () => toast.success("Program disimpan ke Studio Teacher & Student"),
    onError: (e) => toast.error(errorMessage(e)),
  });

  const mesh = meshRef.current;
  const join = async () => {
    try {
      await mesh?.start(role !== "observer");
    } catch {
      toast.error("Mikrofon tidak bisa diakses. Izinkan akses mikrofon di browser.");
    }
  };
  const media = (fn: () => Promise<void>, err: string) => void fn().catch(() => toast.error(err));
  const shareScreen = () =>
    media(async () => {
      const on = !mesh?.screenOn;
      await mesh?.setScreen(on, () => {
        void mesh?.setScreen(false, () => undefined);
        socket?.send({ type: "screen", on: false });
      });
      socket?.send({ type: "screen", on });
    }, "Gagal membagikan layar");

  const messages = [...(history.data ?? []), ...live.filter((m) => !history.data?.some((h) => h.id === m.id))];
  const c = detail.data;
  const chatTitle = !c ? "Chat" : role === "student" ? `Chat dengan ${c.teacher_name} (Teacher)` : role === "teacher" ? `Chat dengan ${c.student_name} (Student)` : "Chat kelas (pantau)";
  const teacherPeer = peers.find((p) => p.role === "teacher");
  const screenStream = teacherPeer ? mesh?.peers.get(teacherPeer.peer_id)?.streams.screen : undefined;
  const showScreen = role !== "teacher" && remoteScreen && effStatus === "active";
  const sharing = role === "teacher" && !!mesh?.screenOn;
  const studentLocked = role === "student" && locked;
  const remotes = peers.filter((p) => p.peer_id !== myPeer);

  return (
    <div className="flex min-h-[calc(100vh-4rem)] flex-col pb-20" data-testid="classroom-page">
      <div className="flex flex-wrap items-center gap-3 border-b bg-white px-4 py-2.5">
        <Link to="/kelas" className="text-slate-500 hover:text-slate-900" data-testid="classroom-back" aria-label="Kembali"><ArrowLeft className="h-5 w-5" /></Link>
        <div className="min-w-0">
          <p className="truncate font-bold text-slate-900" data-testid="classroom-title">{c?.title ?? "Memuat kelas..."}</p>
          {c && <p className="text-xs text-slate-500">Teacher {c.teacher_name} · Student {c.student_name} · {formatDate(c.scheduled_at)}</p>}
        </div>
        {effStatus && (
          <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold", STATUS_STYLE[effStatus])} data-testid="classroom-status">
            {effStatus === "active" && <Radio className="h-3 w-3 animate-pulse" />} {STATUS_LABEL[effStatus]}
          </span>
        )}
        {c && (
          <button type="button" onClick={() => setSessionsOpen(true)} className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700 hover:bg-indigo-100" data-testid="classroom-progress">
            <ClipboardCheck className="h-3.5 w-3.5" /> Pertemuan {Math.min(c.meetings_done + (effStatus === "active" ? 1 : 0), c.meetings_total)}/{c.meetings_total}
            <span className="h-1.5 w-16 overflow-hidden rounded-full bg-indigo-100"><span className="block h-full bg-indigo-600" style={{ width: `${(c.meetings_done / Math.max(1, c.meetings_total)) * 100}%` }} /></span>
          </button>
        )}
        {c && effStatus === "active" && c.started_at && <Countdown startedAt={c.started_at} minutes={c.duration_min} />}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {role === "teacher" && effStatus === "active" && (
            <Button size="sm" variant={locked ? "default" : "outline"} className="rounded-full" onClick={() => socket?.send({ type: "lock", locked: !locked })} data-testid="class-lock-toggle">
              {locked ? <Lock className="mr-1 h-4 w-4" /> : <LockOpen className="mr-1 h-4 w-4" />} {locked ? "Student hanya memantau" : "Kunci kontrol Student"}
            </Button>
          )}
          {(role === "teacher" || role === "student") && (
            <Button size="sm" variant="outline" className="rounded-full" onClick={() => { const n = window.prompt("Nama program:", `${c?.title ?? "Kelas"} - Pertemuan ${(c?.meetings_done ?? 0) + 1}`); if (n?.trim()) saveProgram.mutate(n.trim()); }} data-testid="class-save-program">
              <Save className="mr-1 h-4 w-4" /> Simpan Program
            </Button>
          )}
          {(role === "teacher" || me?.real_role === "admin") && effStatus === "scheduled" && (
            <Button size="sm" className="rounded-full bg-orange-500 hover:bg-orange-600" onClick={() => transition.mutate("start")} data-testid="class-start-button"><Play className="mr-1 h-4 w-4" /> Mulai Pertemuan</Button>
          )}
          {role === "teacher" && effStatus === "active" && (
            <Button size="sm" variant="destructive" className="rounded-full" onClick={() => window.confirm("Akhiri pertemuan sekarang?") && transition.mutate("end")} data-testid="class-end-button"><Square className="mr-1 h-4 w-4" /> Akhiri Kelas</Button>
          )}
        </div>
      </div>

      {effStatus && effStatus !== "active" && (
        <div className="bg-amber-50 px-4 py-2 text-sm text-amber-900" data-testid="classroom-inactive-note">
          {effStatus === "scheduled" ? (role === "teacher" ? "Klik 'Mulai Pertemuan' untuk mengaktifkan suara, kamera, chat, dan edit bersama. Program pertemuan sebelumnya dilanjutkan." : "Menunggu teacher memulai pertemuan.") : "Semua pertemuan selesai — Coding Studio hanya bisa dilihat."}
        </div>
      )}
      {studentLocked && effStatus === "active" && <div className="bg-indigo-50 px-4 py-2 text-sm text-indigo-900" data-testid="classroom-locked-note">Teacher sedang mengendalikan program — Anda bisa memantau.</div>}
      {sharing && <div className="bg-emerald-50 px-4 py-2 text-sm text-emerald-900" data-testid="classroom-sharing-note">Anda sedang membagikan layar. Program dinonaktifkan sampai berbagi layar dihentikan.</div>}

      {remotes.length > 0 || mesh?.camOn ? (
        <div className="flex gap-2 overflow-x-auto bg-slate-900 px-3 py-2" data-testid="classroom-video-strip">
          {mesh?.camOn && (
            <div className="relative h-24 w-32 shrink-0 cursor-zoom-in overflow-hidden rounded-xl bg-slate-800" onClick={() => setBig("me")} data-testid="classroom-tile-me">
              <VideoEl stream={mesh.local("cam")} muted className="h-full w-full -scale-x-100 object-cover" testid="classroom-local-video" />
              <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1 text-[10px] text-white">Anda</span>
            </div>
          )}
          {remotes.map((p) => {
            const rp = mesh?.peers.get(p.peer_id);
            const canMute = effStatus === "active" && p.role !== "observer" && p.user_id !== userId && (role === "observer" || (role === "teacher" && p.role === "student"));
            return (
              <div key={p.peer_id} className={cn("relative h-24 w-32 shrink-0 overflow-hidden rounded-xl bg-slate-800", rp?.remote.cam && "cursor-zoom-in")} onClick={() => rp?.remote.cam && setBig(p.peer_id)} data-testid={`classroom-tile-${p.role}`}>
                {rp?.remote.cam ? <VideoEl stream={rp.streams.cam} className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-2xl font-extrabold text-slate-500">{p.name.slice(0, 1)}</div>}
                <span className="absolute bottom-1 left-1 flex items-center gap-1 rounded bg-black/60 px-1 text-[10px] text-white">
                  {rp?.remote.mic ? <Mic className="h-3 w-3 text-emerald-400" /> : <MicOff className="h-3 w-3 text-rose-400" />} {p.name} ({ROLE_NAME[p.role] ?? p.role})
                </span>
                {rp && <span className={cn("absolute right-1 top-1 h-2 w-2 rounded-full", rp.state === "connected" ? "bg-emerald-400" : "bg-amber-400")} title={rp.state} />}
                {canMute && (
                  <button type="button" className="absolute right-1 top-4 rounded-full bg-rose-600 p-1 text-white" onClick={(e) => { e.stopPropagation(); socket?.send({ type: "mute", to: p.peer_id }); }} data-testid={`voice-mute-peer-${p.role}`} title="Matikan mikrofon"><MicOff className="h-3 w-3" /></button>
                )}
              </div>
            );
          })}
        </div>
      ) : null}

      {big && (() => {
        const isMe = big === "me";
        const peer = peers.find((p) => p.peer_id === big);
        const stream = isMe ? mesh?.local("cam") : mesh?.peers.get(big)?.streams.cam;
        if (!stream || (!isMe && !mesh?.peers.get(big)?.remote.cam) || (isMe && !mesh?.camOn)) return null;
        return (
          <div className="fixed left-1/2 top-24 z-[60] w-[min(760px,92vw)] -translate-x-1/2 overflow-hidden rounded-3xl border-4 border-slate-900 bg-slate-950 shadow-[8px_8px_0_0_#0F172A]" data-testid="camera-popup">
            <div className="flex items-center justify-between bg-slate-900 px-4 py-2 text-sm font-bold text-white">
              <span>{isMe ? "Kamera Anda" : `${peer?.name ?? "Peserta"} (${ROLE_NAME[peer?.role ?? ""] ?? ""})`}</span>
              <button type="button" onClick={() => setBig(null)} className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-xs hover:bg-white/20" data-testid="camera-popup-restore"><X className="h-3.5 w-3.5" /> Kembalikan ukuran</button>
            </div>
            <VideoEl stream={stream} muted={isMe} className={cn("aspect-video w-full bg-black object-contain", isMe && "-scale-x-100")} testid="camera-popup-video" />
          </div>
        );
      })()}

      <div className="relative">
        {showScreen && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950 p-3" data-testid="classroom-screen-share">
            <VideoEl stream={screenStream} className="max-h-full w-full rounded-xl object-contain" />
            <span className="absolute left-4 top-4 rounded-full bg-emerald-600 px-3 py-1 text-xs font-bold text-white">Layar Teacher</span>
          </div>
        )}
        {bridge ? (
          <CodingStudio key={`${id}-${studioRole}`} collab={bridge} locked={studentLocked || showScreen || sharing} runBlocked={showScreen || sharing} />
        ) : (
          <div className="m-4 h-[520px] animate-pulse rounded-2xl bg-slate-200" data-testid="classroom-loading" />
        )}
      </div>

      {effStatus === "active" && (
        <div className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-center gap-3 border-t border-slate-800 bg-slate-900/95 px-4 py-3 backdrop-blur" data-testid="classroom-media-bar">
          {!mesh?.active ? (
            <Button className="rounded-full bg-emerald-600 px-6 hover:bg-emerald-700" onClick={() => void join()} data-testid="voice-join-button">
              {role === "observer" ? <Headphones className="mr-2 h-4 w-4" /> : <Mic className="mr-2 h-4 w-4" />} {role === "observer" ? "Dengarkan kelas" : "Gabung audio & video"}
            </Button>
          ) : (
            <>
              {role !== "observer" && (
                <>
                  <button type="button" onClick={() => media(() => mesh.setMic(!mesh.micOn), "Mikrofon tidak bisa diakses")} className={cn("flex h-12 w-12 items-center justify-center rounded-full transition-colors", mesh.micOn ? "bg-slate-700 text-white hover:bg-slate-600" : "bg-rose-600 text-white hover:bg-rose-500")} data-testid="voice-mute-button" aria-label={mesh.micOn ? "Mute" : "Unmute"} title={mesh.micOn ? "Mute" : "Unmute"}>
                    {mesh.micOn ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
                  </button>
                  <button type="button" onClick={() => media(() => mesh.setCam(!mesh.camOn), "Kamera tidak bisa diakses")} className={cn("flex h-12 w-12 items-center justify-center rounded-full transition-colors", mesh.camOn ? "bg-slate-700 text-white hover:bg-slate-600" : "bg-rose-600 text-white hover:bg-rose-500")} data-testid="camera-toggle-button" aria-label="Kamera" title={mesh.camOn ? "Matikan kamera" : "Buka kamera"}>
                    {mesh.camOn ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
                  </button>
                  {role === "teacher" && (
                    <button type="button" onClick={shareScreen} className={cn("flex h-12 w-12 items-center justify-center rounded-full transition-colors", mesh.screenOn ? "bg-emerald-500 text-white" : "bg-slate-700 text-white hover:bg-slate-600")} data-testid="screen-share-button" aria-label="Share screen" title={mesh.screenOn ? "Berhenti berbagi layar" : "Bagikan layar"}>
                      <MonitorUp className="h-5 w-5" />
                    </button>
                  )}
                </>
              )}
              {mesh.needsUnlock && (
                <Button size="sm" className="rounded-full bg-amber-500 hover:bg-amber-600" onClick={() => mesh.unlock()} data-testid="audio-unlock-button"><Volume2 className="mr-1 h-4 w-4" /> Aktifkan suara</Button>
              )}
              <button type="button" onClick={() => { if (mesh.screenOn) socket?.send({ type: "screen", on: false }); mesh.stop(); }} className="flex h-12 items-center gap-2 rounded-full bg-rose-600 px-5 text-sm font-bold text-white hover:bg-rose-500" data-testid="voice-leave-button">
                <PhoneOff className="h-5 w-5" /> Keluar
              </button>
            </>
          )}
        </div>
      )}

      {c && <SessionsDialog c={c} canGrade={role === "teacher" || me?.real_role === "admin"} open={sessionsOpen} onOpenChange={setSessionsOpen} />}
      <ChatPopup messages={messages} canSend={effStatus === "active" && (role === "teacher" || role === "student")} title={chatTitle} myId={userId ?? ""} initialOpen={params.get("chat") === "1"} onSend={(t) => socket?.send({ type: "chat", text: t })} />
    </div>
  );
}
