import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BadgeCheck, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useMe } from "@/hooks/useMe";
import { apiDelete, apiGet, apiPost, errorMessage } from "@/lib/api";
import type { ForumMessage } from "@/lib/types";
import { ROLE_BADGE, ROLE_LABEL, formatDate } from "@/lib/format";
import type { Role } from "@/lib/types";
import { cn } from "@/lib/utils";

const AVATAR: Record<string, string> = { admin: "bg-rose-500", guru: "bg-amber-500", siswa: "bg-sky-500" };

export default function Forum() {
  const { me } = useMe();
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["forum"],
    queryFn: () => apiGet<ForumMessage[]>("/forum/messages"),
    refetchInterval: 4000,
  });

  const count = data?.length ?? 0;
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [count]);

  const send = useMutation({
    mutationFn: () => apiPost<ForumMessage>("/forum/messages", { text }),
    onSuccess: () => {
      setText("");
      qc.invalidateQueries({ queryKey: ["forum"] });
    },
    onError: (e) => toast.error(errorMessage(e, "Pesan gagal dikirim")),
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiDelete<void>(`/forum/messages/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["forum"] }),
    onError: (e) => toast.error(errorMessage(e)),
  });

  const canDelete = (m: ForumMessage) => me && (m.user_id === me.user_id || me.role === "admin" || me.role === "guru");

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <div className="mb-4">
        <p className="text-xs font-semibold uppercase tracking-[0.15em] text-indigo-600">Ruang Bersama Guru & Siswa</p>
        <h1 className="mt-1 text-3xl font-extrabold text-slate-900" data-testid="forum-title">Forum Konsultasi</h1>
        <p className="mt-1 text-sm text-slate-600">Tanyakan soal robot, coding, atau proyekmu. Jawaban guru ditandai lencana khusus.</p>
      </div>

      <div className="flex h-[65vh] flex-col overflow-hidden rounded-[2rem] border-2 border-slate-900 bg-white shadow-[6px_6px_0_0_#0F172A]">
        <div className="dot-grid flex-1 space-y-4 overflow-y-auto p-4 sm:p-6" data-testid="forum-message-list">
          {isLoading && <div className="h-20 animate-pulse rounded-2xl bg-slate-100" />}
          {isError && <p className="text-center text-sm text-slate-500">Pesan belum dapat dimuat.</p>}
          {data?.length === 0 && <p className="text-center text-sm text-slate-500" data-testid="forum-empty">Belum ada pesan. Jadilah yang pertama bertanya!</p>}
          {data?.map((m) => {
            const mine = m.user_id === me?.user_id;
            const staff = m.author_role === "guru" || m.author_role === "admin";
            return (
              <div key={m.id} className={cn("group flex gap-3", mine && "flex-row-reverse")} data-testid={`forum-message-${m.id}`}>
                <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white", AVATAR[m.author_role] ?? "bg-slate-400")}>
                  {m.author_name.slice(0, 1).toUpperCase()}
                </span>
                <div className={cn("max-w-[80%]", mine && "items-end text-right")}>
                  <div className={cn("flex flex-wrap items-center gap-2 text-xs", mine && "justify-end")}>
                    <span className="font-bold text-slate-800">{m.author_name}</span>
                    <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-bold", ROLE_BADGE[m.author_role])}>
                      {staff && <BadgeCheck className="h-3 w-3" />}
                      {ROLE_LABEL[m.author_role as Role] ?? m.author_role}
                    </span>
                    <span className="text-slate-400">{formatDate(m.created_at)}</span>
                  </div>
                  <div
                    className={cn(
                      "mt-1 inline-block whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-left text-sm leading-relaxed",
                      mine ? "bg-indigo-600 text-white" : staff ? "border-2 border-amber-300 bg-amber-50 text-slate-800" : "bg-slate-100 text-slate-800",
                    )}
                    data-testid="forum-message-text"
                  >
                    {m.text}
                  </div>
                  {canDelete(m) && (
                    <button
                      type="button"
                      onClick={() => remove.mutate(m.id)}
                      className="ml-2 align-middle text-slate-400 opacity-0 transition-opacity hover:text-rose-600 group-hover:opacity-100"
                      aria-label="Hapus pesan"
                      data-testid={`forum-delete-${m.id}`}
                    >
                      <Trash2 className="inline h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>
        <form
          className="flex items-end gap-2 border-t-2 border-slate-100 bg-white p-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) send.mutate();
          }}
        >
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (text.trim()) send.mutate();
              }
            }}
            placeholder="Tulis pertanyaan atau jawabanmu... (Enter untuk kirim)"
            rows={2}
            className="min-h-0 resize-none rounded-2xl"
            data-testid="forum-input"
          />
          <Button type="submit" disabled={!text.trim() || send.isPending} className="h-11 rounded-full px-5" data-testid="forum-send-button">
            <Send className="mr-1 h-4 w-4" /> Kirim
          </Button>
        </form>
      </div>
    </div>
  );
}
