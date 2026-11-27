import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useMe } from "@/hooks/useMe";
import { useAuth } from "@clerk/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Headphones, MessageCircle, Mic, MicOff, PhoneOff, Play, Radio, Send, Square, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import CodingStudio, { type CollabBridge } from "@/pages/CodingStudio";
import { STATUS_LABEL, STATUS_STYLE } from "@/pages/Classes";
import { apiGet, apiPost, errorMessage } from "@/lib/api";
import { ClassSocket, VoiceMesh, type RoomMsg } from "@/lib/classroom/room";
import type { ClassDetail, ClassMessage, ClassStatus } from "@/lib/types";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

type Peer = { peer_id: string; user_id: string; name: string; role: string };
const ROLE_NAME: Record<string, string> = { teacher: "Teacher", student: "Student", observer: "Admin (pantau)" };

function ChatPopup({
  messages, canSend, title, onSend, myId, initialOpen,
}: { messages: ClassMessage[]; canSend: boolean; title: string; onSend: (t: string) => void; myId: string; initialOpen: boolean }) {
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
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="fixed bottom-6 right-6 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-indigo-600 text-white shadow-[0_6px_0_0_#3730A3] transition-transform hover:-translate-y-0.5"
        data-testid="class-chat-toggle"
        aria-label="Chat kelas"
      >
        {open ? <X className="h-6 w-6" /> : <MessageCircle className="h-6 w-6" />}
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 rounded-full bg-orange-500 px-1.5 text-xs font-bold" data-testid="class-chat-unread">{unread}</span>
        )}
      </button>
      {open && (
        <div className="fixed bottom-24 right-6 z-50 flex h-[460px] w-[min(360px,calc(100vw-3rem))] flex-col overflow-hidden rounded-3xl border-2 border-slate-900 bg-white shadow-[6px_6px_0_0_#0F172A]" data-testid="class-chat-panel">
          <div className="bg-indigo-600 px-4 py-3 text-sm font-bold text-white">{title}</div>
          <div className="flex-1 space-y-2 overflow-y-auto p-3" data-testid="class-chat-messages">
            {messages.length === 0 && <p className="pt-6 text-center text-xs text-slate-500">Belum ada pesan.</p>}
            {messages.map((m) => {
              const mine = m.user_id === myId;
              return (
                <div key={m.id} className={cn("flex flex-col", mine ? "items-end" : "items-start")}>
                  <span className="text-[10px] text-slate-500">{m.author_name} · {ROLE_NAME[m.author_role] ?? m.author_role}</span>
                  <span className={cn("max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm", mine ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-800")} data-testid="class-chat-message">
                    {m.text}
                  </span>
                </div>
              );
            })}
            <div ref={end} />
          </div>
          <div className="flex items-end gap-2 border-t p-2">
            <Textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
              disabled={!canSend}
              placeholder={canSend ? "Tulis pesan..." : title.includes("pantau") ? "Mode pantau: hanya membaca" : "Chat aktif saat kelas berlangsung"}
              rows={1}
              className="min-h-0 resize-none rounded-2xl text-sm"
              data-testid="class-chat-input"
            />
            <Button size="icon" className="rounded-full" onClick={submit} disabled={!canSend || !text.trim()} data-testid="class-chat-send" aria-label="Kirim">
              <Send className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </>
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
  const [status, setStatus] = useState<ClassStatus | null>(null);
  const [peers, setPeers] = useState<Peer[]>([]);
  const [live, setLive] = useState<ClassMessage[]>([]);
  const [, bump] = useState(0);
  const meshRef = useRef<VoiceMesh | null>(null);

  useEffect(() => {
    let cancelled = false;
    const s = new ClassSocket();
    const mesh = new VoiceMesh(s.send, () => bump((n) => n + 1));
    meshRef.current = mesh;
    s.subscribe((m: RoomMsg) => {
      if (m.type === "welcome") {
        setRole(m.role);
        setStatus(m.status);
        setPeers(m.peers);
      } else if (m.type === "presence") {
        setPeers(m.peers);
        if (m.left) mesh.drop(m.left);
      } else if (m.type === "class_status") {
        setStatus(m.status);
        qc.invalidateQueries({ queryKey: ["class", id] });
        qc.invalidateQueries({ queryKey: ["classes"] });
        if (m.status === "ended") mesh.stop();
      } else if (m.type === "chat") setLive((l) => (l.some((x) => x.id === m.message.id) ? l : [...l, m.message]));
      else if (m.type === "voice_hello") void mesh.onHello(m.from);
      else if (m.type === "voice_bye") mesh.drop(m.from);
      else if (m.type === "signal") void mesh.onSignal(m.from, m.data);
      else if (m.type === "error") toast.error(m.detail);
      else if (m.type === "mute") {
        mesh.setMuted(true);
        toast.info(`Mikrofon Anda dimatikan oleh ${m.by === "teacher" ? "Teacher" : "Admin"}`);
      }
      else if (m.type === "closed" && m.code >= 4400) toast.error("Tidak punya akses ke kelas ini");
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
    let blocks: object | null = null;
    try {
      blocks = project.blocks_json ? (JSON.parse(project.blocks_json) as object) : null;
    } catch {
      blocks = null;
    }
    return {
      role: studioRole,
      initial: { blocks, code: project.code, mode: project.mode, board: project.board, editor: project.editor },
      send: socket.send,
      subscribe: socket.subscribe,
    };
    // project read once per role switch on purpose
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socket, role, studioRole, !!project]);

  const transition = useMutation({
    mutationFn: (action: "start" | "end") => apiPost(`/classes/${id}/${action}`),
    onError: (e) => toast.error(errorMessage(e)),
  });

  const mesh = meshRef.current;
  const joinVoice = async () => {
    try {
      await mesh?.start(role !== "observer");
    } catch {
      toast.error("Mikrofon tidak bisa diakses. Izinkan akses mikrofon di browser.");
    }
  };

  const messages = [...(history.data ?? []), ...live.filter((m) => !history.data?.some((h) => h.id === m.id))];
  const c = detail.data;
  const chatTitle = !c ? "Chat" : role === "student" ? `Chat dengan ${c.teacher_name} (Teacher)` : role === "teacher" ? `Chat dengan ${c.student_name} (Student)` : "Chat kelas (pantau)";

  return (
    <div className="flex min-h-[calc(100vh-4rem)] flex-col" data-testid="classroom-page">
      <div className="flex flex-wrap items-center gap-3 border-b bg-white px-4 py-2.5">
        <Link to="/kelas" className="text-slate-500 hover:text-slate-900" data-testid="classroom-back" aria-label="Kembali">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0">
          <p className="truncate font-bold text-slate-900" data-testid="classroom-title">{c?.title ?? "Memuat kelas..."}</p>
          {c && <p className="text-xs text-slate-500">Teacher {c.teacher_name} · Student {c.student_name} · {formatDate(c.scheduled_at)}</p>}
        </div>
        {effStatus && (
          <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold", STATUS_STYLE[effStatus])} data-testid="classroom-status">
            {effStatus === "active" && <Radio className="h-3 w-3 animate-pulse" />} {STATUS_LABEL[effStatus]}
          </span>
        )}
        <div className="flex flex-wrap items-center gap-1.5" data-testid="classroom-presence">
          {peers.map((p) => (
            <span key={p.peer_id} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
              ● {p.name} ({ROLE_NAME[p.role] ?? p.role})
              {mesh?.states.get(p.peer_id) === "connected" && " 🔊"}
              {effStatus === "active" && p.role !== "observer" && p.user_id !== userId && (role === "observer" || (role === "teacher" && p.role === "student")) && (
                <button type="button" className="ml-1 text-rose-600 hover:underline" onClick={() => socket?.send({ type: "mute", to: p.peer_id })} data-testid={`voice-mute-peer-${p.role}`} title="Matikan mikrofon">
                  <MicOff className="inline h-3 w-3" />
                </button>
              )}
            </span>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {effStatus === "active" &&
            (mesh?.active ? (
              <>
                {role !== "observer" && (
                  <Button size="sm" variant={mesh.muted ? "destructive" : "outline"} className="rounded-full" onClick={() => mesh.setMuted(!mesh.muted)} data-testid="voice-mute-button">
                    {mesh.muted ? <MicOff className="mr-1 h-4 w-4" /> : <Mic className="mr-1 h-4 w-4" />} {mesh.muted ? "Mic mati" : "Mic aktif"}
                  </Button>
                )}
                <Button size="sm" variant="outline" className="rounded-full" onClick={() => mesh.stop()} data-testid="voice-leave-button">
                  <PhoneOff className="mr-1 h-4 w-4" /> Keluar suara
                </Button>
              </>
            ) : (
              <Button size="sm" className="rounded-full bg-emerald-600 hover:bg-emerald-700" onClick={() => void joinVoice()} data-testid="voice-join-button">
                {role === "observer" ? <Headphones className="mr-1 h-4 w-4" /> : <Mic className="mr-1 h-4 w-4" />}
                {role === "observer" ? "Dengarkan" : "Gabung Suara"}
              </Button>
            ))}
          {(role === "teacher" || me?.real_role === "admin") && effStatus === "scheduled" && (
            <Button size="sm" className="rounded-full bg-orange-500 hover:bg-orange-600" onClick={() => transition.mutate("start")} data-testid="class-start-button">
              <Play className="mr-1 h-4 w-4" /> Mulai Kelas
            </Button>
          )}
          {(role === "teacher" || (role === "observer" && c && userId !== c.student_id)) && effStatus === "active" && (
            <Button
              size="sm"
              variant="destructive"
              className="rounded-full"
              onClick={() => window.confirm("Akhiri kelas sekarang?") && transition.mutate("end")}
              data-testid="class-end-button"
            >
              <Square className="mr-1 h-4 w-4" /> Akhiri Kelas
            </Button>
          )}
        </div>
      </div>

      {effStatus && effStatus !== "active" && (
        <div className="bg-amber-50 px-4 py-2 text-sm text-amber-900" data-testid="classroom-inactive-note">
          {effStatus === "scheduled"
            ? role === "teacher"
              ? "Klik 'Mulai Kelas' untuk mengaktifkan suara, chat, dan edit bersama."
              : "Menunggu teacher memulai kelas. Coding Studio akan aktif saat kelas dimulai."
            : "Kelas tidak aktif — Coding Studio hanya bisa dilihat."}
        </div>
      )}
      {role === "observer" && effStatus === "active" && (
        <div className="bg-indigo-50 px-4 py-2 text-sm text-indigo-900">Mode pantau Admin: Anda melihat Coding Studio student secara langsung (hanya-lihat).</div>
      )}

      {bridge ? (
        <CodingStudio key={`${id}-${studioRole}`} collab={bridge} />
      ) : (
        <div className="m-4 h-[520px] animate-pulse rounded-2xl bg-slate-200" data-testid="classroom-loading" />
      )}

      <ChatPopup
        messages={messages}
        canSend={effStatus === "active" && (role === "teacher" || role === "student")}
        title={chatTitle}
        myId={userId ?? ""}
        initialOpen={params.get("chat") === "1"}
        onSend={(t) => socket?.send({ type: "chat", text: t })}
      />
    </div>
  );
}
