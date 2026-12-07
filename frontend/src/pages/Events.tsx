import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarDays, Clock, ImagePlus, MapPin, Pencil, Plus, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiDelete, apiGet, apiPost, apiPut, errorMessage } from "@/lib/api";
import type { AppEvent, EventIn, PaymentMethods, RegisterOut, Registration } from "@/lib/types";
import { formatDate, rupiah } from "@/lib/format";
import { pickImage } from "@/pages/ArticleEditor";
import { cn } from "@/lib/utils";

export function PayMethodPicker({ value, onChange }: { value: "card" | "ewallet"; onChange: (v: "card" | "ewallet") => void }) {
  const { data } = useQuery({ queryKey: ["pay-methods"], queryFn: () => apiGet<PaymentMethods>("/payments/methods") });
  const opts = [
    { v: "ewallet" as const, label: "GoPay · OVO · DANA", sub: data?.ewallet ? "via Midtrans (QRIS/e-wallet)" : "segera aktif", ok: !!data?.ewallet },
    { v: "card" as const, label: "Kartu kredit/debit", sub: "via Stripe (mode tes)", ok: true },
  ];
  return (
    <div className="grid gap-2" data-testid="pay-method-picker">
      {opts.map((o) => (
        <button key={o.v} type="button" disabled={!o.ok} onClick={() => onChange(o.v)} className={cn("rounded-2xl border-2 p-3 text-left text-sm transition-colors", value === o.v ? "border-indigo-500 bg-indigo-50" : "border-slate-200", !o.ok && "cursor-not-allowed opacity-50")} data-testid={`pay-method-${o.v}`}>
          <b>{o.label}</b><span className="block text-xs text-slate-500">{o.sub}</span>
        </button>
      ))}
    </div>
  );
}
export function useDefaultMethod() {
  const { data } = useQuery({ queryKey: ["pay-methods"], queryFn: () => apiGet<PaymentMethods>("/payments/methods") });
  return data?.ewallet ? "ewallet" : "card";
}

const EMPTY: EventIn = { title: "", description: "", poster_url: "", date: "", time: "09:00", location: "", price: 0, published: true };

function EventForm({ initial, onDone }: { initial: AppEvent | null; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<EventIn>(initial ?? EMPTY);
  const set = <K extends keyof EventIn>(k: K, v: EventIn[K]) => setF((x) => ({ ...x, [k]: v }));
  const save = useMutation({
    mutationFn: () => (initial ? apiPut(`/events/${initial.id}`, f) : apiPost("/events", f)),
    onSuccess: () => {
      toast.success("Event disimpan");
      qc.invalidateQueries({ queryKey: ["admin-events"] });
      qc.invalidateQueries({ queryKey: ["events"] });
      onDone();
    },
    onError: (e) => toast.error(errorMessage(e, "Gagal menyimpan event")),
  });
  return (
    <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }} data-testid="event-form">
      <div className="grid gap-1"><Label>Judul Event</Label><Input value={f.title} onChange={(e) => set("title", e.target.value)} required minLength={3} data-testid="event-form-title" /></div>
      <div className="grid gap-1"><Label>Deskripsi</Label><Textarea rows={3} value={f.description} onChange={(e) => set("description", e.target.value)} data-testid="event-form-description" /></div>
      <div className="grid gap-1"><Label>Poster (maks 2 MB)</Label>
        {f.poster_url && <img src={f.poster_url} alt="" className="h-32 w-full rounded-lg object-cover" />}
        <div className="flex gap-2"><Button type="button" size="sm" variant="outline" onClick={() => pickImage((u) => set("poster_url", u))} data-testid="event-form-poster-upload"><ImagePlus className="mr-1 h-4 w-4" /> Unggah</Button><Input value={f.poster_url} onChange={(e) => set("poster_url", e.target.value)} placeholder="atau URL" data-testid="event-form-poster-url" /></div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1"><Label>Tanggal</Label><Input type="date" value={f.date} onChange={(e) => set("date", e.target.value)} required data-testid="event-form-date" /></div>
        <div className="grid gap-1"><Label>Waktu</Label><Input type="time" value={f.time} onChange={(e) => set("time", e.target.value)} required data-testid="event-form-time" /></div>
        <div className="grid gap-1"><Label>Lokasi</Label><Input value={f.location} onChange={(e) => set("location", e.target.value)} placeholder="Online / alamat" data-testid="event-form-location" /></div>
        <div className="grid gap-1"><Label>Biaya (Rp, 0 = gratis)</Label><Input type="number" min={0} step={1000} value={f.price} onChange={(e) => set("price", Number(e.target.value))} data-testid="event-form-price" /></div>
      </div>
      <label className="flex items-center gap-2 text-sm"><Checkbox checked={f.published} onCheckedChange={(v) => set("published", !!v)} data-testid="event-form-published" /> Tampilkan di Beranda</label>
      <Button type="submit" disabled={save.isPending || !f.poster_url} data-testid="event-form-submit">{save.isPending ? "Menyimpan..." : "Simpan Event"}</Button>
    </form>
  );
}

export function EventManager() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["admin-events"], queryFn: () => apiGet<AppEvent[]>("/admin/events") });
  const [editing, setEditing] = useState<AppEvent | null | "new">(null);
  const [regsOf, setRegsOf] = useState<AppEvent | null>(null);
  const regs = useQuery({ queryKey: ["event-regs", regsOf?.id], queryFn: () => apiGet<Registration[]>(`/admin/events/${regsOf!.id}/registrations`), enabled: !!regsOf });
  const del = useMutation({ mutationFn: (id: string) => apiDelete(`/events/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-events"] }) });
  return (
    <div className="rounded-3xl border-2 border-slate-200 bg-white p-5" data-testid="event-manager">
      <div className="mb-4 flex items-center justify-between"><h2 className="text-xl font-bold">Event</h2><Button className="rounded-full bg-orange-500 hover:bg-orange-600" onClick={() => setEditing("new")} data-testid="event-add-button"><Plus className="mr-1 h-4 w-4" /> Buat Event</Button></div>
      {!data?.length && <p className="text-sm text-slate-500" data-testid="event-manager-empty">Belum ada event.</p>}
      <div className="grid gap-3 md:grid-cols-2">
        {data?.map((e) => (
          <div key={e.id} className="flex gap-3 rounded-2xl border-2 border-slate-200 p-3" data-testid={`event-row-${e.id}`}>
            <img src={e.poster_url} alt="" className="h-20 w-20 rounded-xl object-cover" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold">{e.title}</p>
              <p className="text-xs text-slate-500">{e.date} · {e.time} · {e.price ? rupiah(e.price) : "Gratis"} {e.published ? "" : "· Draf"}</p>
              <div className="mt-2 flex gap-1">
                <Button size="sm" variant="outline" className="h-7 rounded-full" onClick={() => setRegsOf(e)} data-testid={`event-regs-${e.id}`}><Users className="mr-1 h-3.5 w-3.5" /> {e.registrants} pendaftar</Button>
                <Button size="icon-sm" variant="ghost" onClick={() => setEditing(e)} data-testid={`event-edit-${e.id}`} aria-label="Edit"><Pencil className="h-4 w-4" /></Button>
                <Button size="icon-sm" variant="ghost" className="text-rose-600" onClick={() => window.confirm(`Hapus event "${e.title}"?`) && del.mutate(e.id)} data-testid={`event-delete-${e.id}`} aria-label="Hapus"><Trash2 className="h-4 w-4" /></Button>
              </div>
            </div>
          </div>
        ))}
      </div>
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg"><DialogHeader><DialogTitle>{editing === "new" ? "Buat Event" : "Edit Event"}</DialogTitle><DialogDescription>Event tampil di Beranda dengan tombol Registrasi.</DialogDescription></DialogHeader>
          {editing !== null && <EventForm key={editing === "new" ? "new" : editing.id} initial={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
      <Dialog open={!!regsOf} onOpenChange={(o) => !o && setRegsOf(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl" data-testid="event-regs-dialog"><DialogHeader><DialogTitle>Pendaftar · {regsOf?.title}</DialogTitle><DialogDescription>{regs.data?.length ?? 0} data pendaftaran</DialogDescription></DialogHeader>
          <table className="w-full text-sm"><thead><tr className="text-left text-xs uppercase text-slate-500"><th>Nama</th><th>Domisili</th><th>WhatsApp</th><th>Email</th><th>Status</th><th>Tanggal</th></tr></thead>
            <tbody>{regs.data?.map((r) => (<tr key={r.id} className="border-t" data-testid={`event-reg-${r.id}`}><td className="py-1.5 font-semibold">{r.name}</td><td>{r.address}</td><td>{r.whatsapp}</td><td>{r.email}</td><td>{r.payment_status === "paid" ? "Lunas" : r.payment_status === "free" ? "Gratis" : "Menunggu bayar"}</td><td className="text-xs">{formatDate(r.created_at)}</td></tr>))}</tbody></table>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function EventsStrip() {
  const { data } = useQuery({ queryKey: ["events"], queryFn: () => apiGet<AppEvent[]>("/events") });
  if (!data?.length) return null;
  return (
    <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6" data-testid="home-events">
      <p className="text-xs font-semibold uppercase tracking-[0.15em] text-orange-600">Event</p>
      <h2 className="mt-1 text-3xl font-extrabold">Event Mendatang</h2>
      <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {data.map((e) => (
          <div key={e.id} className="overflow-hidden rounded-3xl border-4 border-slate-900 bg-white shadow-[6px_6px_0_0_#0F172A]" data-testid={`home-event-${e.id}`}>
            <img src={e.poster_url} alt={e.title} className="aspect-[4/3] w-full object-cover" />
            <div className="p-5">
              <h3 className="text-lg font-extrabold">{e.title}</h3>
              <p className="mt-2 flex items-center gap-1 text-sm text-slate-600"><CalendarDays className="h-4 w-4" /> {e.date} <Clock className="ml-2 h-4 w-4" /> {e.time}</p>
              {e.location && <p className="flex items-center gap-1 text-sm text-slate-600"><MapPin className="h-4 w-4" /> {e.location}</p>}
              <div className="mt-4 flex items-center justify-between">
                <span className="font-extrabold text-indigo-700">{e.price ? rupiah(e.price) : "Gratis"}</span>
                <Link to={`/event/${e.id}`} className="rounded-full bg-orange-500 px-4 py-2 text-sm font-bold text-white hover:bg-orange-600" data-testid={`home-event-register-${e.id}`}>Registrasi</Link>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export default function EventPage() {
  const { id = "" } = useParams();
  const ev = useQuery({ queryKey: ["event", id], queryFn: () => apiGet<AppEvent>(`/events/${id}`) });
  const def = useDefaultMethod();
  const [method, setMethod] = useState<"card" | "ewallet" | null>(null);
  const [f, setF] = useState({ name: "", address: "", whatsapp: "", email: "" });
  const [done, setDone] = useState(false);
  const reg = useMutation({
    mutationFn: () => apiPost<RegisterOut>(`/events/${id}/register`, { ...f, method: method ?? def, origin_url: window.location.origin }),
    onSuccess: (r) => (r.payment_url ? (window.location.href = r.payment_url) : setDone(true)),
    onError: (e) => toast.error(errorMessage(e, "Pendaftaran gagal")),
  });
  const e = ev.data;
  if (ev.isError) return <p className="py-20 text-center text-slate-500" data-testid="event-not-found">Event tidak ditemukan.</p>;
  return (
    <div className="mx-auto grid max-w-5xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-2" data-testid="event-page">
      {e && (
        <div>
          <img src={e.poster_url} alt={e.title} className="w-full rounded-3xl border-4 border-slate-900 object-cover shadow-[6px_6px_0_0_#0F172A]" />
          <h1 className="mt-5 text-3xl font-extrabold" data-testid="event-title">{e.title}</h1>
          <p className="mt-1 text-sm text-slate-600">{e.date} · {e.time} {e.location && `· ${e.location}`}</p>
          <p className="mt-3 whitespace-pre-line text-slate-700">{e.description}</p>
        </div>
      )}
      <div className="h-fit rounded-3xl border-2 border-slate-200 bg-white p-6">
        {done ? (
          <div data-testid="event-register-success"><h2 className="text-2xl font-extrabold text-emerald-700">Pendaftaran berhasil!</h2><p className="mt-2 text-sm text-slate-600">Sampai jumpa di event. Admin akan menghubungi Anda melalui email.</p></div>
        ) : (
          <form className="grid gap-3" onSubmit={(x) => { x.preventDefault(); reg.mutate(); }} data-testid="event-register-form">
            <h2 className="text-xl font-extrabold">Form Pendaftaran</h2>
            <div className="grid gap-1"><Label>Nama</Label><Input required value={f.name} onChange={(x) => setF({ ...f, name: x.target.value })} data-testid="event-reg-name" /></div>
            <div className="grid gap-1"><Label>Alamat Domisili</Label><Input required value={f.address} onChange={(x) => setF({ ...f, address: x.target.value })} data-testid="event-reg-address" /></div>
            <div className="grid gap-1"><Label>No WhatsApp</Label><Input required inputMode="tel" placeholder="08xxxxxxxxxx" value={f.whatsapp} onChange={(x) => setF({ ...f, whatsapp: x.target.value })} data-testid="event-reg-whatsapp" /></div>
            <div className="grid gap-1"><Label>Email</Label><Input required type="email" value={f.email} onChange={(x) => setF({ ...f, email: x.target.value })} data-testid="event-reg-email" /></div>
            <div className="grid gap-1"><Label>Event yang diikuti</Label><Input readOnly value={e?.title ?? ""} data-testid="event-reg-event" /></div>
            {!!e?.price && (<><Label>Metode pembayaran · {rupiah(e.price)}</Label><PayMethodPicker value={method ?? def} onChange={setMethod} /></>)}
            <Button type="submit" className="h-11 rounded-full bg-orange-500 hover:bg-orange-600" disabled={reg.isPending} data-testid="event-reg-submit">{reg.isPending ? "Memproses..." : e?.price ? "Daftar & Bayar" : "Daftar"}</Button>
          </form>
        )}
      </div>
    </div>
  );
}
