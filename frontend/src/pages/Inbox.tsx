import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { apiGet, apiPost, errorMessage } from "@/lib/api";
import type { Contact, DirectMessage } from "@/lib/types";
import { ROLE_LABEL, formatDate } from "@/lib/format";
import { useMe } from "@/hooks/useMe";
import { cn } from "@/lib/utils";

export default function Inbox() {
  const { me } = useMe();
  const qc = useQueryClient();
  const contacts = useQuery({ queryKey: ["inbox"], queryFn: () => apiGet<Contact[]>("/inbox"), refetchInterval: 10000 });
  const [peer, setPeer] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [filter, setFilter] = useState("");
  const thread = useQuery({ queryKey: ["inbox", peer], queryFn: () => apiGet<DirectMessage[]>(`/inbox/${peer}`), enabled: !!peer, refetchInterval: 5000 });
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [thread.data?.length]);
  useEffect(() => {
    if (thread.data) {
      qc.invalidateQueries({ queryKey: ["unread"] });
    }
  }, [thread.data, qc]);
  const send = useMutation({
    mutationFn: () => apiPost<DirectMessage>(`/inbox/${peer}`, { text }),
    onSuccess: () => {
      setText("");
      qc.invalidateQueries({ queryKey: ["inbox"] });
    },
    onError: (e) => toast.error(errorMessage(e, "Gagal mengirim pesan")),
  });
  const list = (contacts.data ?? []).filter((c) => c.name.toLowerCase().includes(filter.toLowerCase()));
  const current = contacts.data?.find((c) => c.user_id === peer);
  const isAdmin = me?.real_role === "admin";
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6" data-testid="inbox-page">
      <h1 className="text-3xl font-extrabold">Pesan</h1>
      <p className="text-sm text-slate-600">{isAdmin ? "Hubungi Teacher dan Student secara langsung." : "Hubungi Admin RoboEdu. Demi keamanan, nomor telepon/WhatsApp tidak boleh dibagikan."}</p>
      <div className="mt-5 grid min-h-[520px] overflow-hidden rounded-3xl border-2 border-slate-200 bg-white md:grid-cols-[280px_1fr]">
        <div className="border-b md:border-b-0 md:border-r">
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Cari nama..." className="w-full border-b px-4 py-3 text-sm outline-none" data-testid="inbox-search" />
          <div className="max-h-[480px] overflow-y-auto">
            {list.length === 0 && <p className="p-4 text-sm text-slate-500" data-testid="inbox-empty">Belum ada kontak.</p>}
            {list.map((c) => (
              <button key={c.user_id} type="button" onClick={() => setPeer(c.user_id)} className={cn("flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50", peer === c.user_id && "bg-indigo-50")} data-testid={`inbox-contact-${c.user_id}`}>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-100 font-bold text-indigo-700">{c.name.slice(0, 1)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{c.name} <span className="text-xs font-normal text-slate-500">· {ROLE_LABEL[c.role]}</span></span>
                  <span className="block truncate text-xs text-slate-500">{c.last_text || "Mulai percakapan"}</span>
                </span>
                {c.unread > 0 && <span className="rounded-full bg-orange-500 px-1.5 text-xs font-bold text-white" data-testid={`inbox-unread-${c.user_id}`}>{c.unread}</span>}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-col">
          {!peer ? (
            <p className="m-auto text-sm text-slate-500">Pilih kontak untuk mulai mengirim pesan.</p>
          ) : (
            <>
              <div className="border-b px-4 py-3 font-bold" data-testid="inbox-thread-title">{current?.name}</div>
              <div className="flex-1 space-y-2 overflow-y-auto p-4" data-testid="inbox-thread">
                {thread.data?.map((m) => (
                  <div key={m.id} className={cn("flex flex-col", m.from_id === me?.user_id ? "items-end" : "items-start")}>
                    <span className={cn("max-w-[80%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm", m.from_id === me?.user_id ? "bg-indigo-600 text-white" : "bg-slate-100")} data-testid="inbox-message">{m.text}</span>
                    <span className="text-[10px] text-slate-400">{formatDate(m.created_at)}</span>
                  </div>
                ))}
                <div ref={end} />
              </div>
              <div className="flex items-end gap-2 border-t p-3">
                <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder="Tulis pesan..." className="resize-none" data-testid="inbox-input"
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && text.trim()) { e.preventDefault(); send.mutate(); } }} />
                <Button className="rounded-full" onClick={() => send.mutate()} disabled={!text.trim() || send.isPending} data-testid="inbox-send"><Send className="h-4 w-4" /></Button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
