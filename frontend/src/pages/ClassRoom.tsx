import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useMe } from "@/hooks/useMe";
import { useAuth } from "@clerk/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, BookOpenCheck, Check, Eye, Hand as HandIcon, MousePointerClick, Presentation, ClipboardCheck, Hand, Headphones, Lock, LockOpen, Megaphone, MessageCircle, Mic, MicOff, MonitorUp, PhoneOff, Play, Radio, Save, Send, Settings2, Square, Timer, UserRound, Video, VideoOff, Volume2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import CodingStudio, { type CollabBridge } from "@/pages/CodingStudio";
import { STATUS_LABEL, STATUS_STYLE } from "@/pages/Classes";
import { apiGet, apiPatch, apiPost, apiPut, errorMessage } from "@/lib/api";
import { ClassSocket, MediaMesh, type RoomMsg } from "@/lib/classroom/room";
import { MAX_STUDENTS, type ClassDetail, type ClassMember, type ClassProject, type ClassMessage, type ClassSession, type ClassStatus } from "@/lib/types";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CriteriaPlanner, ensurePlan } from "@/components/ClassPlanning";

type Peer = { peer_id: string; user_id: string; name: string; role: string };
const ROLE_NAME: Record<string, string> = { teacher: "Mentor", student: "Murid", observer: "Admin (pantau)" };
type TalkState = { mode: "open" | "broadcast" | "private"; user_id: string; name: string };
type HandEntry = { user_id: string; name: string; at: string };
type Activity = { text: string; at: number };
const OPEN_TALK: TalkState = { mode: "open", user_id: "", name: "" };
/** Who sees which program: Tutorial = mentor's program on every screen; showcase = one murid's program on every screen. */
type ViewState = { tutorial: boolean; showcase: string; showcase_name: string; control: string; control_name: string };
const NO_VIEW: ViewState = { tutorial: false, showcase: "", showcase_name: "", control: "", control_name: "" };
type StudioRole = CollabBridge["role"];
type BridgeFor = (ws: string, role: StudioRole) => CollabBridge;

/** Mentor's live mini screen of one murid's program (read-only, follows every change). */
function StudentScreen({ s, online, bridgeFor, active, canControl, onControl, onShowcase }: { s: ClassMember; online: boolean; bridgeFor: BridgeFor | null; active: boolean; canControl: boolean; onControl: () => void; onShowcase: () => void }) {
  const bridge = useMemo(() => bridgeFor?.(s.user_id, "observer") ?? null, [bridgeFor, s.user_id]);
  return (
    <div className="overflow-hidden rounded-2xl border-2 border-slate-900 bg-white shadow-[4px_4px_0_0_#0F172A]" data-testid={`student-screen-${s.user_id}`}>
      <div className="flex flex-wrap items-center gap-2 border-b-2 border-slate-900 bg-slate-50 px-3 py-2">
        <span className={cn("h-2 w-2 rounded-full", online ? "bg-emerald-500" : "bg-slate-300")} />
        <p className="min-w-0 flex-1 truncate text-sm font-extrabold" data-testid={`student-screen-name-${s.user_id}`}>{s.name}</p>
        {canControl && (
          <>
            <Button size="sm" variant="outline" className="h-7 rounded-full px-2.5 text-xs" disabled={!active} onClick={onShowcase} data-testid={`showcase-button-${s.user_id}`}><Presentation className="mr-1 h-3.5 w-3.5" /> Tampilkan ke Semua</Button>
            <Button size="sm" className="h-7 rounded-full bg-indigo-600 px-2.5 text-xs hover:bg-indigo-700" disabled={!active} onClick={onControl} data-testid={`take-control-${s.user_id}`}><MousePointerClick className="mr-1 h-3.5 w-3.5" /> Take Control</Button>
          </>
        )}
      </div>
      <div className="pointer-events-none h-[330px] overflow-hidden">
        <div style={{ zoom: 0.5 }}>{bridge ? <CodingStudio collab={bridge} /> : <div className="h-[660px] animate-pulse bg-slate-100" />}</div>
      </div>
    </div>
  );
}
const ACTIVITY: Record<string, (m: RoomMsg) => string | null> = {
  blockly_event: () => "Mengedit blok program",
  code: () => "Mengetik kode",
  settings: () => "Mengubah mode / papan / sprite",
  run_state: (m) => (m.running ? "Menjalankan program" : "Menghentikan program"),
  anim_event: () => "Berinteraksi dengan animasi",
};

/** Who hears whom: broadcast = only the mentor speaks; private = mentor + one murid, the others stay among themselves. */
function allowed(t: TalkState, from: { role: string; uid: string }, to: { role: string; uid: string }) {
  if (from.role === "observer" || to.role === "observer") return true;
  if (t.mode === "broadcast") return from.role === "teacher";
  if (t.mode === "private") {
    const inside = (p: { role: string; uid: string }) => p.role === "teacher" || p.uid === t.user_id;
    return inside(from) === inside(to);
  }
  return true;
}

export const rosterOf = (c: { students?: ClassMember[]; student_id: string; student_name: string }): ClassMember[] =>
  c.students?.length ? c.students : c.student_id ? [{ user_id: c.student_id, name: c.student_name }] : [];

function HandQueue({ hands, helping, myId }: { hands: HandEntry[]; helping: string; myId: string }) {
  if (!hands.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 border-b bg-amber-50 px-4 py-2 text-sm" data-testid="hand-queue">
      <span className="inline-flex items-center gap-1 font-bold text-amber-900"><Hand className="h-4 w-4" /> Antrian angkat tangan:</span>
      {hands.map((h, i) => (
        <span key={h.user_id} className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold", helping === h.user_id ? "bg-emerald-600 text-white" : h.user_id === myId ? "bg-amber-500 text-white" : "bg-white text-amber-900 ring-1 ring-amber-300")} data-testid={`hand-queue-item-${i + 1}`}>
          {i + 1}. {h.user_id === myId ? "Anda" : h.name}{helping === h.user_id ? " · sedang ditangani" : ""}
        </span>
      ))}
    </div>
  );
}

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
  const [draft, setDraft] = useState<Record<string, Record<string, number>>>({});
  const roster = rosterOf(c);
  const [who, setWho] = useState(roster[0]?.user_id ?? "");
  const [settings, setSettings] = useState({ meetings_total: c.meetings_total, duration_min: c.duration_min });
  const [plan, setPlan] = useState<string[][]>(c.meeting_criteria ?? []);
  const grade = useMutation({
    mutationFn: (s: ClassSession) => apiPut(`/classes/${c.id}/sessions/${s.no}/grade`, { student_id: who, scores: { ...(s.grades[who]?.scores ?? {}), ...(draft[`${s.no}|${who}`] ?? {}) }, note: s.grades[who]?.note ?? "" }),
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
        {canGrade && roster.length > 1 && (
          <div className="flex flex-wrap gap-2" data-testid="class-grade-student-tabs">
            {roster.map((s) => (
              <button key={s.user_id} type="button" onClick={() => setWho(s.user_id)} className={cn("rounded-full px-3 py-1 text-xs font-bold transition-colors", who === s.user_id ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200")} data-testid={`class-grade-student-${s.user_id}`}>{s.name}</button>
            ))}
          </div>
        )}
        <div className="space-y-3">
          {sessions.data?.length === 0 && <p className="py-4 text-center text-sm text-slate-500" data-testid="class-sessions-empty">Belum ada pertemuan selesai.</p>}
          {sessions.data?.map((s) => {
            const g = canGrade ? s.grades[who] : Object.values(s.grades)[0];
            return (
            <div key={`${s.no}-${who}`} className="rounded-2xl border-2 border-slate-200 p-3" data-testid={`class-session-${s.no}`}>
              <div className="flex items-center justify-between">
                <p className="font-bold">Pertemuan {s.no}</p>
                <p className="text-xs text-slate-500">{formatDate(s.started_at)} · {canGrade ? `${roster.find((r) => r.user_id === who)?.name ?? "Murid"} · ` : ""}Rata-rata: <b data-testid={`class-session-avg-${s.no}`}>{g?.average ?? "-"}</b></p>
              </div>
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                {(s.criteria.length ? s.criteria : ["Nilai"]).map((k) => (
                  <label key={k} className="grid gap-1 text-xs font-semibold text-slate-600">{k}
                    <Input type="number" min={0} max={100} disabled={!canGrade} defaultValue={g?.scores[k] ?? ""} onChange={(e) => setDraft((d) => ({ ...d, [`${s.no}|${who}`]: { ...(d[`${s.no}|${who}`] ?? {}), [k]: Number(e.target.value) } }))} data-testid={`class-score-${s.no}-${k}`} />
                  </label>
                ))}
              </div>
              {canGrade && <Button size="sm" variant="outline" className="mt-2 rounded-full" onClick={() => grade.mutate(s)} disabled={!who} data-testid={`class-grade-save-${s.no}`}>Simpan nilai</Button>}
            </div>
            );
          })}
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
  const [talk, setTalk] = useState<TalkState>(OPEN_TALK);
  const [hands, setHands] = useState<HandEntry[]>([]);
  const [helping, setHelping] = useState("");
  const [activity, setActivity] = useState<Record<string, Activity>>({});
  const [view, setView] = useState<ViewState>(NO_VIEW);
  const [tab, setTab] = useState<"mine" | "students">("students");
  const cache = useRef<Record<string, ClassProject>>({});
  const detailRef = useRef<ClassDetail | undefined>(undefined);
  detailRef.current = detail.data;
  const [, bump] = useState(0);
  const meshRef = useRef<MediaMesh | null>(null);
  const peerRef = useRef("");
  const peersRef = useRef<Peer[]>([]);
  const hands_len = useRef(0);
  const roleRef = useRef<string | null>(null);
  const uidRef = useRef(userId ?? "");
  uidRef.current = userId ?? "";
  peersRef.current = peers;
  roleRef.current = role;

  useEffect(() => {
    let cancelled = false;
    const s = new ClassSocket();
    const mesh = new MediaMesh(s.send, () => bump((n) => n + 1));
    meshRef.current = mesh;
    const note = (uid: string, text: string) => uid && setActivity((a) => ({ ...a, [uid]: { text, at: Date.now() } }));
    s.subscribe((m: RoomMsg) => {
      const act = ACTIVITY[m.type];
      if (act && m.from) {
        const p = peersRef.current.find((x) => x.peer_id === m.from);
        const text = act(m);
        if (p?.role === "student" && text) note(p.user_id, text);
      }
      if (m.type === "welcome") {
        setTalk(m.talk ?? OPEN_TALK);
        setView(m.view ?? NO_VIEW);
        setHands(m.queue ?? []);
        setHelping(m.helping ?? "");
        setRole(m.role);
        setStatus(m.status);
        setPeers(m.peers);
        setLocked(!!m.locked);
        setRemoteScreen(!!m.screen);
        setMyPeer(m.peer_id);
        peerRef.current = m.peer_id;
      } else if (m.type === "presence") {
        setPeers(m.peers);
        qc.invalidateQueries({ queryKey: ["class", id] }); // fresh saved programs for anyone who just left
        if (m.left) mesh.drop(m.left);
      } else if (m.type === "class_status") {
        setStatus(m.status);
        qc.invalidateQueries({ queryKey: ["class", id] });
        qc.invalidateQueries({ queryKey: ["classes"] });
        if (m.status !== "active") {
          mesh.stop();
          setRemoteScreen(false);
          setTalk(OPEN_TALK);
          setView(NO_VIEW);
          setHands([]);
          setHelping("");
          if (m.reason === "timeout") toast.info("Waktu pertemuan habis — kelas berakhir otomatis.");
        }
      } else if (m.type === "chat") {
        setLive((l) => (l.some((x) => x.id === m.message.id) ? l : [...l, m.message]));
        if (m.message.author_role === "student") note(m.message.user_id, "Mengirim chat");
      } else if (m.type === "talk") {
        const t = { mode: m.mode, user_id: m.user_id, name: m.name } as TalkState;
        setTalk(t);
        if (roleRef.current === "student") {
          if (t.mode === "broadcast") toast.info("Mentor sedang broadcast ke semua murid");
          else if (t.mode === "private" && t.user_id === uidRef.current) toast.info("Mentor mengajak Anda bicara private");
          else if (t.mode === "private") toast.info(`Mentor sedang berbicara private dengan ${t.name}`);
          else toast.info("Mentor kembali ke diskusi kelas");
        }
      } else if (m.type === "hands") {
        const q = (m.queue ?? []) as HandEntry[];
        if (roleRef.current === "teacher" && q.length > hands_len.current) toast.info(`${q[q.length - 1].name} angkat tangan (urutan ${q.length})`);
        hands_len.current = q.length;
        setHands(q);
        setHelping(m.helping ?? "");
        q.forEach((h) => note(h.user_id, "Angkat tangan"));
      } else if (m.type === "view") {
        const v: ViewState = { tutorial: !!m.tutorial, showcase: m.showcase ?? "", showcase_name: m.showcase_name ?? "", control: m.control ?? "", control_name: m.control_name ?? "" };
        setView((old) => {
          if (roleRef.current === "student") {
            const me = uidRef.current;
            if (v.tutorial && !old.tutorial) toast.info("Tutorial dimulai — Anda sedang melihat program milik Mentor");
            else if (!v.tutorial && old.tutorial) toast.info("Tutorial selesai — kembali ke program Anda");
            if (v.showcase && v.showcase !== old.showcase) toast.info(v.showcase === me ? "Program Anda sedang ditampilkan ke semua murid" : `Program ini milik ${v.showcase_name}`);
            else if (!v.showcase && old.showcase) toast.info("Tampilan selesai — kembali ke program Anda");
            if (v.control && v.control !== old.control) toast.info(v.control === me ? "Mentor sedang mengontrol program Anda" : `Mentor sedang mengontrol program ${v.control_name}`);
            else if (!v.control && old.control) toast.info(old.control === me ? "Mentor melepas kontrol program Anda" : `Mentor melepas kontrol program ${old.control_name}`);
          }
          return v;
        });
      } else if (m.type === "lock") {
        setLocked(!!m.locked);
        if (roleRef.current === "student") toast.info(m.locked ? "Semua program dikunci oleh Mentor" : "Kunci dibuka — Anda bisa mengedit lagi");
      } else if (m.type === "roster") qc.invalidateQueries({ queryKey: ["class", id] });
      else if (m.type === "voice_hello") void mesh.onHello(m.from);
      else if (m.type === "voice_bye") mesh.drop(m.from);
      else if (m.type === "signal") void mesh.onSignal(m.from, peerRef.current, m.data);
      else if (m.type === "media_state") mesh.remoteState(m.from, m.state);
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
  const loaded = !!detail.data;
  /** One bridge per program ("workspace" = owner user_id): tags outgoing studio traffic, keeps only that program's incoming traffic. */
  const bridgeFor = useMemo<BridgeFor | null>(() => {
    if (!socket || !loaded) return null;
    return (ws, r) => {
      const d = detailRef.current;
      const init = cache.current[ws] ?? (ws === d?.teacher_id ? d?.project : d?.projects?.[ws]) ?? d?.project;
      const local = new Set<(m: RoomMsg) => void>();
      const mine = ws === uidRef.current;
      return {
        role: r,
        initial: { blocks_json: init?.blocks_json ?? "", code: init?.code ?? "", mode: init?.mode ?? "animation", board: init?.board ?? "uno", editor: init?.editor ?? "block" },
        send: (m) => {
          if (m.type === "save") cache.current[ws] = m.project;
          if (m.type === "sync_state") cache.current[ws] = { blocks_json: m.state.blocks_json, code: m.state.code, mode: m.state.mode, board: m.state.board, editor: m.state.editor };
          // my own program: answer my fresh studio from the last local copy (work stays intact across Tutorial / showcase)
          if (m.type === "sync_request" && mine && cache.current[ws]) {
            const st = { ...cache.current[ws], current: undefined };
            setTimeout(() => local.forEach((h) => h({ type: "sync_state", ws, state: st })), 0);
          }
          socket.send({ ...m, ws });
        },
        subscribe: (h) => {
          local.add(h);
          const off = socket.subscribe((m) => {
            if (!m.ws || m.ws === ws) h(m);
          });
          return () => {
            local.delete(h);
            off();
          };
        },
      };
    };
  }, [socket, loaded]);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh || !role) return;
    const self = { role, uid: userId ?? "" };
    const who = (pid: string) => {
      const p = peers.find((x) => x.peer_id === pid);
      return p ? { role: p.role, uid: p.user_id } : null;
    };
    mesh.setPolicy(
      (pid) => { const p = who(pid); return !p || allowed(talk, self, p); },
      (pid) => { const p = who(pid); return !p || allowed(talk, p, self); },
    );
  }, [talk, peers, role, userId]);

  const transition = useMutation({
    mutationFn: (action: "start" | "end") => apiPost(`/classes/${id}/${action}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["class", id] }),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const saveProgram = useMutation({
    mutationFn: (name: string) => apiPost(`/classes/${id}/save-program`, { name }),
    onSuccess: () => toast.success("Program disimpan ke Studio Mentor & semua Murid"),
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
  const chatTitle = !c ? "Chat" : role === "observer" ? "Chat kelas (pantau)" : `Chat kelas · Mentor ${c.teacher_name} & ${rosterOf(c).length} Murid`;
  const roster = c ? rosterOf(c) : [];
  const myHand = hands.findIndex((h) => h.user_id === userId);
  const setTalkMode = (mode: TalkState["mode"], uid = "") => {
    if (mode !== "open" && mesh && !mesh.active) void join();
    else if (mode !== "open" && mesh && !mesh.micOn) media(() => mesh.setMic(true), "Mikrofon tidak bisa diakses");
    socket?.send({ type: "talk", mode, user_id: uid });
  };
  const teacherPeer = peers.find((p) => p.role === "teacher");
  const screenStream = teacherPeer ? mesh?.peers.get(teacherPeer.peer_id)?.streams.screen : undefined;
  const showScreen = role !== "teacher" && remoteScreen && effStatus === "active";
  const sharing = role === "teacher" && !!mesh?.screenOn;
  const studentLocked = role === "student" && locked;
  const live_ = effStatus === "active";
  const teacherId = c?.teacher_id ?? "";
  const me_ = userId ?? "";
  // which program is on my main screen, and with which rights
  let mainWs = "";
  let mainRole: StudioRole = "observer";
  let mainLocked = false;
  let allowRun = false;
  let showGrid = false;
  if (c && role === "student") {
    // the shown murid keeps their own (locked) studio, so it stays intact and feeds everyone live
    mainWs = live_ && view.tutorial ? teacherId : live_ && view.showcase && view.showcase !== me_ ? view.showcase : me_;
    mainRole = live_ && mainWs === me_ ? "student" : "observer";
    mainLocked = studentLocked || (live_ && view.showcase === me_);
  } else if (c && role) {
    const canAct = role === "teacher" && live_;
    if (live_ && view.showcase) {
      mainWs = view.showcase;
      mainRole = canAct ? "teacher" : "observer";
      mainLocked = true;
      allowRun = canAct;
    } else if (live_ && view.control) {
      mainWs = view.control;
      mainRole = canAct ? "teacher" : "observer";
    } else if (view.tutorial || tab === "mine" || !roster.length) {
      mainWs = teacherId;
      mainRole = canAct ? "teacher" : "observer";
    } else showGrid = true;
  }
  const mainBridge = useMemo(() => (bridgeFor && mainWs ? bridgeFor(mainWs, mainRole) : null), [bridgeFor, mainWs, mainRole]);
  const sendView = (action: "tutorial" | "showcase" | "control", on: boolean, uid = "") => socket?.send({ type: "view", action, on, user_id: uid });
  const remotes = peers.filter((p) => p.peer_id !== myPeer);

  return (
    <div className="flex min-h-[calc(100vh-4rem)] flex-col pb-20" data-testid="classroom-page">
      <div className="flex flex-wrap items-center gap-3 border-b bg-white px-4 py-2.5">
        <Link to="/kelas" className="text-slate-500 hover:text-slate-900" data-testid="classroom-back" aria-label="Kembali"><ArrowLeft className="h-5 w-5" /></Link>
        <div className="min-w-0">
          <p className="truncate font-bold text-slate-900" data-testid="classroom-title">{c?.title ?? "Memuat kelas..."}</p>
          {c && <p className="text-xs text-slate-500" data-testid="classroom-people">Mentor {c.teacher_name} · Murid ({roster.length}/{MAX_STUDENTS}): {roster.map((r) => r.name).join(", ")} · {formatDate(c.scheduled_at)}</p>}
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
            <>
              <Button size="sm" variant={view.tutorial ? "default" : "outline"} className={cn("rounded-full", view.tutorial && "bg-sky-600 hover:bg-sky-700")} onClick={() => sendView("tutorial", !view.tutorial)} data-testid="tutorial-toggle">
                <BookOpenCheck className="mr-1 h-4 w-4" /> {view.tutorial ? "Selesai Tutorial" : "Mulai Tutorial"}
              </Button>
              <Button size="sm" variant={locked ? "default" : "outline"} className={cn("rounded-full", locked && "bg-rose-600 hover:bg-rose-700")} onClick={() => socket?.send({ type: "lock", locked: !locked })} data-testid="class-lock-toggle">
                {locked ? <Lock className="mr-1 h-4 w-4" /> : <LockOpen className="mr-1 h-4 w-4" />} {locked ? "Buka Kunci Program" : "Kunci Semua Program"}
              </Button>
            </>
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
          {effStatus === "scheduled" ? (role === "teacher" ? "Klik 'Mulai Pertemuan' untuk mengaktifkan suara, kamera, chat, dan edit bersama. Program pertemuan sebelumnya dilanjutkan." : "Menunggu mentor memulai pertemuan.") : "Semua pertemuan selesai — Coding Studio hanya bisa dilihat."}
        </div>
      )}
      {locked && effStatus === "active" && !view.tutorial && !view.showcase && (
        <div className="flex items-center gap-2 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-900" data-testid="classroom-locked-note">
          <Lock className="h-4 w-4" /> {role === "student" ? "Program sedang dikunci oleh Mentor — Anda belum bisa mengubah apa pun." : "Semua program murid sedang dikunci."}
        </div>
      )}
      {effStatus === "active" && (view.tutorial || view.showcase || view.control) && (
        <div className={cn("flex flex-wrap items-center gap-2 px-4 py-2.5 text-sm font-bold", view.tutorial ? "bg-sky-600 text-white" : view.showcase ? "bg-fuchsia-600 text-white" : "bg-indigo-100 text-indigo-900")} data-testid="view-banner">
          {view.tutorial ? <BookOpenCheck className="h-4 w-4" /> : view.showcase ? <Presentation className="h-4 w-4" /> : <MousePointerClick className="h-4 w-4" />}
          <span data-testid="view-banner-text">
            {view.tutorial
              ? role === "student" ? "Anda sedang melihat program milik Mentor — program tidak bisa diubah." : "Tutorial berlangsung — program Anda tampil di layar semua murid."
              : view.showcase
                ? role === "student" ? (view.showcase === me_ ? "Program Anda sedang ditampilkan ke semua murid — program tidak bisa diubah." : `Program ini milik ${view.showcase_name} — program tidak bisa diubah.`) : `Menampilkan program ${view.showcase_name} ke semua murid. Tekan Run untuk menjalankannya di stage semua murid.`
                : role === "student" ? (view.control === me_ ? "Mentor sedang mengontrol program Anda." : `Mentor sedang mengontrol program ${view.control_name}.`) : `Anda mengontrol program ${view.control_name}.`}
          </span>
          {role === "teacher" && (
            <Button size="sm" variant="outline" className="ml-auto h-7 rounded-full bg-white text-slate-900" onClick={() => sendView(view.tutorial ? "tutorial" : view.showcase ? "showcase" : "control", false)} data-testid="view-stop-button">
              {view.tutorial ? "Selesai Tutorial" : view.showcase ? "Hentikan Tampilan" : "Lepas Kontrol"}
            </Button>
          )}
        </div>
      )}
      {effStatus === "active" && talk.mode !== "open" && (
        <div className={cn("flex flex-wrap items-center gap-2 px-4 py-2 text-sm font-semibold", talk.mode === "broadcast" ? "bg-orange-100 text-orange-900" : "bg-violet-100 text-violet-900")} data-testid="talk-banner">
          {talk.mode === "broadcast" ? <Megaphone className="h-4 w-4" /> : <UserRound className="h-4 w-4" />}
          <span data-testid="talk-banner-text">
            {talk.mode === "broadcast"
              ? role === "teacher" ? "Broadcast aktif — Anda berbicara ke semua murid (mikrofon murid tidak diteruskan)." : "Mentor sedang broadcast ke semua murid."
              : role === "teacher" ? `Bicara private dengan ${talk.name} — murid lain tidak mendengar.`
                : talk.user_id === userId ? "Anda sedang berbicara private dengan Mentor." : `Mentor sedang berbicara private dengan ${talk.name}.`}
          </span>
          {role === "teacher" && <Button size="sm" variant="outline" className="ml-auto h-7 rounded-full bg-white" onClick={() => setTalkMode("open")} data-testid="talk-open-button">Kembali ke diskusi</Button>}
        </div>
      )}
      {effStatus === "active" && <HandQueue hands={hands} helping={helping} myId={userId ?? ""} />}
      {effStatus === "active" && role !== "student" && roster.length > 0 && (
        <div className="grid gap-2 border-b bg-slate-50 px-3 py-2 sm:grid-cols-2 lg:grid-cols-4" data-testid="classroom-roster-panel">
          {roster.map((s) => {
            const online = peers.find((p) => p.user_id === s.user_id && p.role === "student");
            const rp = online ? mesh?.peers.get(online.peer_id) : undefined;
            const pos = hands.findIndex((h) => h.user_id === s.user_id);
            const act = activity[s.user_id];
            const priv = talk.mode === "private" && talk.user_id === s.user_id;
            return (
              <div key={s.user_id} className={cn("rounded-2xl border-2 bg-white p-2.5 transition-colors", priv ? "border-violet-500" : helping === s.user_id ? "border-emerald-500" : "border-slate-200")} data-testid={`roster-card-${s.user_id}`}>
                <div className="flex items-center gap-2">
                  <span className={cn("h-2 w-2 shrink-0 rounded-full", online ? "bg-emerald-500" : "bg-slate-300")} title={online ? "Online" : "Offline"} />
                  <p className="min-w-0 flex-1 truncate text-sm font-bold">{s.name}</p>
                  {rp && (rp.remote.mic ? <Mic className="h-3.5 w-3.5 text-emerald-600" /> : <MicOff className="h-3.5 w-3.5 text-rose-500" />)}
                  {pos >= 0 && <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-400 px-1.5 text-[11px] font-extrabold text-amber-950" data-testid={`roster-hand-${s.user_id}`}><Hand className="h-3 w-3" />{pos + 1}</span>}
                </div>
                <p className="mt-1 truncate text-[11px] text-slate-500" data-testid={`roster-activity-${s.user_id}`}>
                  {act ? `${act.text} · ${new Date(act.at).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}` : online ? "Online — belum ada aktivitas" : "Belum masuk kelas"}
                </p>
                {role === "teacher" && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    <button type="button" disabled={!online} onClick={() => setTalkMode(priv ? "open" : "private", s.user_id)} className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold transition-colors disabled:opacity-40", priv ? "bg-violet-600 text-white" : "bg-violet-50 text-violet-700 hover:bg-violet-100")} data-testid={`talk-private-${s.user_id}`}>
                      <UserRound className="h-3 w-3" /> {priv ? "Akhiri private" : "Bicara private"}
                    </button>
                    {pos >= 0 && helping !== s.user_id && (
                      <button type="button" onClick={() => socket?.send({ type: "hand_help", user_id: s.user_id })} className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100" data-testid={`hand-help-${s.user_id}`}>Tangani</button>
                    )}
                    {pos >= 0 && (
                      <button type="button" onClick={() => socket?.send({ type: "hand_done", user_id: s.user_id })} className="inline-flex items-center gap-0.5 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700 hover:bg-slate-200" data-testid={`hand-done-${s.user_id}`}><Check className="h-3 w-3" /> Selesai</button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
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
                  {rp?.remote.mic && mesh?.hears(p.peer_id) ? <Mic className="h-3 w-3 text-emerald-400" /> : <MicOff className="h-3 w-3 text-rose-400" />} {p.name} ({ROLE_NAME[p.role] ?? p.role})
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
            <span className="absolute left-4 top-4 rounded-full bg-emerald-600 px-3 py-1 text-xs font-bold text-white">Layar Mentor</span>
          </div>
        )}
        {role && role !== "student" && c && roster.length > 0 && !(live_ && (view.showcase || view.control || view.tutorial)) && (
          <div className="flex items-center gap-1 border-b bg-white px-3 py-2" data-testid="studio-tabs">
            <button type="button" onClick={() => setTab("students")} className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition-colors", tab === "students" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")} data-testid="studio-tab-students"><Eye className="h-3.5 w-3.5" /> Layar Murid ({roster.length})</button>
            <button type="button" onClick={() => setTab("mine")} className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition-colors", tab === "mine" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")} data-testid="studio-tab-mine"><HandIcon className="h-3.5 w-3.5" /> {role === "teacher" ? "Program Saya" : "Program Mentor"}</button>
          </div>
        )}
        {showGrid && c ? (
          <div className="grid gap-4 p-4 xl:grid-cols-2" data-testid="student-screens">
            {roster.map((s) => (
              <StudentScreen key={s.user_id} s={s} bridgeFor={bridgeFor} online={peers.some((p) => p.user_id === s.user_id && p.role === "student")} active={live_} canControl={role === "teacher"}
                onControl={() => sendView("control", true, s.user_id)} onShowcase={() => sendView("showcase", true, s.user_id)} />
            ))}
          </div>
        ) : mainBridge ? (
          <CodingStudio key={`${id}-${mainWs}-${mainRole}`} collab={mainBridge} locked={mainLocked || showScreen || sharing} allowRun={allowRun} runBlocked={showScreen || sharing} />
        ) : (
          <div className="m-4 h-[520px] animate-pulse rounded-2xl bg-slate-200" data-testid="classroom-loading" />
        )}
      </div>

      {effStatus === "active" && (
        <div className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-center gap-3 border-t border-slate-800 bg-slate-900/95 px-4 py-3 backdrop-blur" data-testid="classroom-media-bar">
          {role === "teacher" && (
            <Button className={cn("rounded-full px-5 transition-colors", talk.mode === "broadcast" ? "bg-orange-500 hover:bg-orange-600" : "bg-slate-700 hover:bg-slate-600")} onClick={() => setTalkMode(talk.mode === "broadcast" ? "open" : "broadcast")} data-testid="broadcast-button">
              <Megaphone className="mr-2 h-4 w-4" /> {talk.mode === "broadcast" ? "Hentikan Broadcast" : "Broadcast ke 4 Murid"}
            </Button>
          )}
          {role === "student" && (
            <Button className={cn("rounded-full px-5 transition-colors", myHand >= 0 ? "bg-amber-500 text-amber-950 hover:bg-amber-400" : "bg-slate-700 hover:bg-slate-600")} onClick={() => socket?.send({ type: "hand", up: myHand < 0 })} data-testid="raise-hand-button">
              <Hand className="mr-2 h-4 w-4" /> {myHand >= 0 ? `Turunkan tangan (urutan ${myHand + 1})` : "Angkat Tangan"}
            </Button>
          )}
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
