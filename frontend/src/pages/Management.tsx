import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, Globe, ArrowDownRight, ArrowUpRight, Banknote, Boxes, Eye, Landmark, Pencil, PiggyBank, Plus, Trash2, Users, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiDelete, apiDownload, apiGet, apiPost, apiPut, errorMessage } from "@/lib/api";
import type { PublicToggle, Expense, ExpenseIn, MgmtAccount, MgmtAccountIn, MgmtDashboard, MgmtKind, Phase, SchemeIn } from "@/lib/types";
import { cn } from "@/lib/utils";

export const PERM_LABEL: Record<string, string> = {
  students: "Jumlah siswa per paket", hardware: "Hardware terjual & stok", expenses: "Pengeluaran per kategori",
  cashflow: "Arus kas (pemasukan & pengeluaran)", payback: "Progress balik modal", profit_share: "Bagi hasil", phases: "Skema bagi hasil",
};
const CATEGORIES = ["Iklan", "Operasional Admin", "Sewa Web", "Pengembangan", "Lainnya"];
const rupiah = (n: number) => `${n < 0 ? "-" : ""}Rp ${Math.abs(Math.round(n)).toLocaleString("id-ID")}`;
const pct = (n: number) => `${n.toLocaleString("id-ID", { maximumFractionDigits: 2 })}%`;

function Stat({ icon, label, value, tone, testid }: { icon: React.ReactNode; label: string; value: string; tone: string; testid: string }) {
  return (
    <div className="rounded-3xl border-2 border-slate-200 bg-white p-5" data-testid={testid}>
      <div className={cn("mb-3 inline-flex h-10 w-10 items-center justify-center rounded-2xl", tone)}>{icon}</div>
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-extrabold text-slate-900">{value}</p>
    </div>
  );
}

function Card({ title, children, testid, className }: { title: string; children: React.ReactNode; testid: string; className?: string }) {
  return (
    <section className={cn("rounded-3xl border-2 border-slate-200 bg-white p-5", className)} data-testid={testid}>
      <h2 className="mb-4 text-lg font-extrabold">{title}</h2>
      {children}
    </section>
  );
}

function Progress({ value, tone = "bg-emerald-500" }: { value: number; tone?: string }) {
  return <div className="h-3 overflow-hidden rounded-full bg-slate-100"><div className={cn("h-full rounded-full transition-[width] duration-700", tone)} style={{ width: `${Math.min(100, value)}%` }} /></div>;
}

function ReportButton() {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      await apiDownload(`/management/report?month=${month}`, `laporan-roboedu-${month}.pdf`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal mengunduh laporan");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border-2 border-slate-200 bg-white p-2" data-testid="mgmt-report">
      <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="h-9 w-40" data-testid="mgmt-report-month" />
      <Button onClick={() => void go()} disabled={busy || !month} className="rounded-full bg-orange-500 hover:bg-orange-600" data-testid="mgmt-report-download"><Download className="mr-1 h-4 w-4" /> {busy ? "Menyiapkan..." : "Unduh Laporan PDF"}</Button>
    </div>
  );
}

export function DashboardView({ d, report = false }: { d: MgmtDashboard; report?: boolean }) {
  const p = new Set(d.permissions);
  const maxFlow = Math.max(1, ...d.cashflow.map((m) => Math.max(m.inflow, m.outflow)));
  const payback = d.me_share ? d.me_share.payback_percent : d.payback_percent;
  const done = payback >= 100;
  return (
    <div className="space-y-6" data-testid="mgmt-dashboard">
      {report && <div className="flex justify-end"><ReportButton /></div>}
      {d.account && (
        <div className="flex flex-wrap items-center gap-4 rounded-3xl border-4 border-slate-900 bg-gradient-to-r from-indigo-600 to-violet-600 p-6 text-white shadow-[6px_6px_0_0_#0F172A]" data-testid="mgmt-account-card">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-indigo-200">{d.account.kind === "investor" ? "Investor" : "Eksekutor"}</p>
            <p className="text-2xl font-extrabold">{d.account.name}</p>
            {d.account.kind === "investor" && <p className="text-sm text-indigo-100">Modal disetor: <b>{rupiah(d.account.capital_total)}</b> · Porsi bagi hasil {pct(d.account.share_percent)}</p>}
          </div>
          <div className="rounded-2xl bg-white/15 px-4 py-3 text-sm backdrop-blur" data-testid="mgmt-bank-info">
            <p className="flex items-center gap-1 text-xs font-bold uppercase text-indigo-200"><Landmark className="h-3.5 w-3.5" /> Rekening pencairan</p>
            <p className="font-bold">{d.account.bank_name || "-"}</p>
            <p>a.n. {d.account.account_holder || "-"}</p>
            <p className="text-[10px] text-indigo-200">Hanya bisa diubah oleh Admin</p>
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {p.has("students") && <Stat icon={<Users className="h-5 w-5 text-indigo-700" />} tone="bg-indigo-100" label="Siswa terdaftar" value={String(d.students_total)} testid="mgmt-stat-students" />}
        {p.has("cashflow") && <Stat icon={<ArrowUpRight className="h-5 w-5 text-emerald-700" />} tone="bg-emerald-100" label="Total pemasukan" value={rupiah(d.revenue_total)} testid="mgmt-stat-revenue" />}
        {p.has("expenses") && <Stat icon={<ArrowDownRight className="h-5 w-5 text-rose-700" />} tone="bg-rose-100" label="Total pengeluaran" value={rupiah(d.expenses_total)} testid="mgmt-stat-expenses" />}
        {p.has("cashflow") && <Stat icon={<Wallet className="h-5 w-5 text-amber-700" />} tone="bg-amber-100" label="Keuntungan bersih" value={rupiah(d.net_total)} testid="mgmt-stat-net" />}
      </div>

      {p.has("payback") && (
        <Card title={done ? "Modal sudah kembali 🎉" : "Progress balik modal"} testid="mgmt-payback">
          <div className="flex items-end justify-between"><p className="text-4xl font-extrabold text-emerald-600" data-testid="mgmt-payback-percent">{pct(payback)}</p>
            <p className="text-right text-sm text-slate-500">{d.me_share ? `${rupiah(d.me_share.returned)} dari ${rupiah(d.me_share.capital)}` : `Total modal ${rupiah(d.capital_total)}`}{d.payback_reached_at && <><br />Tercapai {d.payback_reached_at}</>}</p></div>
          <div className="mt-3"><Progress value={payback} /></div>
          {p.has("profit_share") && done && (
            <div className="mt-5 grid gap-4 rounded-2xl bg-emerald-50 p-4 sm:grid-cols-2" data-testid="mgmt-profit-share">
              <div><p className="text-xs font-bold uppercase text-emerald-700">Bagi hasil {d.me_share ? "Anda" : "seluruh investor"}</p><p className="text-2xl font-extrabold text-emerald-800">{rupiah(d.me_share ? d.me_share.profit_after_payback : d.investor_pool)}</p></div>
              {d.me_share && <div><p className="text-xs font-bold uppercase text-emerald-700">Imbal hasil dari modal</p><p className="text-2xl font-extrabold text-emerald-800">{pct(d.me_share.profit_percent)}</p></div>}
            </div>
          )}
        </Card>
      )}

      {p.has("phases") && d.phases.length > 0 && (
        <Card title="Skema bagi hasil" testid="mgmt-phases">
          <ol className="grid gap-3 sm:grid-cols-3">
            {d.phases.map((ph, i) => (
              <li key={i} className={cn("rounded-2xl border-2 p-4", d.current_phase === ph.name ? "border-indigo-500 bg-indigo-50" : "border-slate-200")} data-testid={`mgmt-phase-${i}`}>
                <p className="text-xs font-bold uppercase text-slate-500">{d.current_phase === ph.name ? "Sedang berjalan" : `Tahap ${i + 1}`}</p>
                <p className="font-extrabold">{ph.name}</p>
                <p className="text-2xl font-extrabold text-indigo-700">{pct(ph.percent)}</p>
                <p className="text-xs text-slate-500">{i === 0 ? "dari keuntungan bersih sampai modal kembali" : `dari keuntungan bersih · s/d ${ph.end_date || "tanpa batas"}`}</p>
              </li>
            ))}
          </ol>
        </Card>
      )}

      {p.has("cashflow") && (
        <Card title="Arus kas bulanan" testid="mgmt-cashflow">
          {d.cashflow.length === 0 ? <p className="text-sm text-slate-500">Belum ada transaksi.</p> : (
            <>
              <div className="flex h-48 items-end gap-3 overflow-x-auto pb-1">
                {d.cashflow.map((m) => (
                  <div key={m.month} className="flex min-w-[56px] flex-col items-center gap-1" data-testid={`mgmt-month-${m.month}`}>
                    <div className="flex h-40 items-end gap-1">
                      <div className="w-5 rounded-t-md bg-emerald-500" style={{ height: `${(m.inflow / maxFlow) * 100}%` }} title={`Masuk ${rupiah(m.inflow)}`} />
                      <div className="w-5 rounded-t-md bg-rose-400" style={{ height: `${(m.outflow / maxFlow) * 100}%` }} title={`Keluar ${rupiah(m.outflow)}`} />
                    </div>
                    <span className="text-[10px] font-semibold text-slate-500">{m.month}</span>
                  </div>
                ))}
              </div>
              <table className="mt-4 w-full text-sm"><thead><tr className="text-left text-xs uppercase text-slate-500"><th className="py-1">Bulan</th><th>Masuk</th><th>Keluar</th><th>Bersih</th><th>Kumulatif</th></tr></thead>
                <tbody>{d.cashflow.map((m) => <tr key={m.month} className="border-t"><td className="py-1.5 font-semibold">{m.month}</td><td className="text-emerald-700">{rupiah(m.inflow)}</td><td className="text-rose-600">{rupiah(m.outflow)}</td><td className="font-bold">{rupiah(m.net)}</td><td>{rupiah(m.cumulative)}</td></tr>)}</tbody></table>
            </>
          )}
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {p.has("students") && (
          <Card title="Siswa per paket" testid="mgmt-students">
            {d.students_by_package.length === 0 ? <p className="text-sm text-slate-500">Belum ada pendaftar.</p> : d.students_by_package.map((b) => (
              <div key={b.label} className="mb-2"><div className="flex justify-between text-sm"><span className="truncate font-semibold">{b.label}</span><b>{b.count}</b></div><Progress value={(b.count / Math.max(1, d.students_by_package[0].count)) * 100} tone="bg-indigo-500" /></div>
            ))}
          </Card>
        )}
        {p.has("expenses") && (
          <Card title="Pengeluaran per kategori" testid="mgmt-expenses">
            {d.expenses_by_category.length === 0 ? <p className="text-sm text-slate-500">Belum ada pengeluaran.</p> : d.expenses_by_category.map((b) => (
              <div key={b.label} className="mb-2"><div className="flex justify-between text-sm"><span className="font-semibold">{b.label}</span><b>{rupiah(b.amount)}</b></div><Progress value={(b.amount / Math.max(1, d.expenses_total)) * 100} tone="bg-rose-400" /></div>
            ))}
          </Card>
        )}
        {p.has("hardware") && (
          <Card title="Hardware" testid="mgmt-hardware" className="lg:col-span-2">
            {d.hardware.length === 0 ? <p className="text-sm text-slate-500">Belum ada produk hardware.</p> : (
              <table className="w-full text-sm"><thead><tr className="text-left text-xs uppercase text-slate-500"><th className="py-1">Produk</th><th>Terjual</th><th>Stok</th><th>Pendapatan</th></tr></thead>
                <tbody>{d.hardware.map((h) => <tr key={h.product_id} className="border-t" data-testid={`mgmt-hw-${h.product_id}`}><td className="py-1.5 font-semibold">{h.title}</td><td>{h.sold}</td><td className={h.stock === 0 ? "font-bold text-rose-600" : ""}>{h.stock}</td><td>{rupiah(h.revenue)}</td></tr>)}</tbody></table>
            )}
          </Card>
        )}
      </div>

      {d.shares.length > 0 && (
        <Card title="Bagi hasil per investor (hanya Admin)" testid="mgmt-shares">
          <table className="w-full text-sm"><thead><tr className="text-left text-xs uppercase text-slate-500"><th className="py-1">Investor</th><th>Porsi</th><th>Modal</th><th>Kembali</th><th>Balik modal</th><th>Bagi hasil</th></tr></thead>
            <tbody>{d.shares.map((s) => <tr key={s.account_id} className="border-t"><td className="py-1.5 font-semibold">{s.name}</td><td>{pct(s.share_percent)}</td><td>{rupiah(s.capital)}</td><td>{rupiah(s.returned)}</td><td>{pct(s.payback_percent)}</td><td>{rupiah(s.profit_after_payback)} ({pct(s.profit_percent)})</td></tr>)}</tbody></table>
        </Card>
      )}
    </div>
  );
}

export default function ManagementDashboard() {
  const { data, isLoading, error } = useQuery({ queryKey: ["mgmt-dashboard"], queryFn: () => apiGet<MgmtDashboard>("/management/dashboard") });
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.15em] text-indigo-600">Management Dashboard</p>
      <h1 className="mt-1 text-3xl font-extrabold">Transparansi Keuangan RoboEdu</h1>
      <p className="mb-6 text-slate-600">Data diperbarui otomatis dari transaksi dan pengeluaran yang dicatat Admin. Mode monitoring (hanya lihat).</p>
      {isLoading ? <div className="h-64 animate-pulse rounded-3xl bg-slate-100" /> : error ? <p className="text-rose-600" data-testid="mgmt-denied">{errorMessage(error)}</p> : data && <DashboardView d={data} report />}
    </div>
  );
}

function PublicSwitch() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["mgmt-public"], queryFn: () => apiGet<PublicToggle>("/admin/management/public") });
  const save = useMutation({
    mutationFn: (enabled: boolean) => apiPut<PublicToggle>("/admin/management/public", { enabled }),
    onSuccess: (r) => { toast.success(r.enabled ? "Halaman Transparansi dipublikasikan" : "Halaman Transparansi disembunyikan"); qc.invalidateQueries({ queryKey: ["mgmt-public"] }); },
  });
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border-2 border-indigo-200 bg-indigo-50 p-3 text-sm" data-testid="mgmt-public-switch">
      <Globe className="h-5 w-5 text-indigo-600" />
      <span className="flex-1">Halaman publik <a href="/transparansi" target="_blank" rel="noreferrer" className="font-bold text-indigo-700 underline">/transparansi</a> menampilkan jumlah siswa, pertumbuhan, dan progress balik modal (tanpa nominal Rupiah) untuk menarik investor baru.</span>
      <label className="flex items-center gap-2 font-semibold"><Checkbox checked={!!data?.enabled} onCheckedChange={(v) => save.mutate(!!v)} data-testid="mgmt-public-toggle" /> Publikasikan</label>
    </div>
  );
}

// ---------------- Admin side ----------------
const EMPTY_ACC: MgmtAccountIn = { email: "", name: "", kind: "investor", bank_name: "", account_holder: "", permissions: Object.keys(PERM_LABEL), share_percent: 0, capital_slots: [], active: true };

function AccountForm({ initial, onDone }: { initial: MgmtAccount | null; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<MgmtAccountIn>(initial ?? EMPTY_ACC);
  const set = <K extends keyof MgmtAccountIn>(k: K, v: MgmtAccountIn[K]) => setF((x) => ({ ...x, [k]: v }));
  const save = useMutation({
    mutationFn: () => (initial ? apiPut(`/admin/management/accounts/${initial.id}`, f) : apiPost("/admin/management/accounts", f)),
    onSuccess: () => { toast.success("Akun disimpan"); qc.invalidateQueries({ queryKey: ["mgmt-accounts"] }); qc.invalidateQueries({ queryKey: ["mgmt-dashboard"] }); onDone(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }} data-testid="mgmt-account-form">
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1"><Label>Email login</Label><Input type="email" required value={f.email} onChange={(e) => set("email", e.target.value)} data-testid="mgmt-acc-email" /></div>
        <div className="grid gap-1"><Label>Nama</Label><Input required value={f.name} onChange={(e) => set("name", e.target.value)} data-testid="mgmt-acc-name" /></div>
        <div className="grid gap-1"><Label>Jenis akun</Label>
          <select value={f.kind} onChange={(e) => set("kind", e.target.value as MgmtKind)} className="h-9 rounded-md border px-2 text-sm" data-testid="mgmt-acc-kind"><option value="investor">Investor</option><option value="eksekutor">Eksekutor</option></select></div>
        <label className="flex items-center gap-2 self-end pb-2 text-sm"><Checkbox checked={f.active} onCheckedChange={(v) => set("active", !!v)} data-testid="mgmt-acc-active" /> Akun aktif</label>
        <div className="grid gap-1"><Label>Nama bank</Label><Input value={f.bank_name} onChange={(e) => set("bank_name", e.target.value)} placeholder="BCA" data-testid="mgmt-acc-bank" /></div>
        <div className="grid gap-1"><Label>Nama pemilik rekening</Label><Input value={f.account_holder} onChange={(e) => set("account_holder", e.target.value)} data-testid="mgmt-acc-holder" /></div>
      </div>
      <div className="grid gap-1"><Label>Data yang boleh dilihat</Label>
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-50 p-3">
          {Object.entries(PERM_LABEL).map(([k, l]) => (
            <label key={k} className="flex items-center gap-2 text-sm"><Checkbox checked={f.permissions.includes(k)} onCheckedChange={(v) => set("permissions", v ? [...f.permissions, k] : f.permissions.filter((x) => x !== k))} data-testid={`mgmt-perm-${k}`} /> {l}</label>
          ))}
        </div>
      </div>
      {f.kind === "investor" && (
        <>
          <div className="grid gap-1"><Label>Persentase bagi hasil investor ini (%)</Label><Input type="number" min={0} max={100} step="0.01" value={f.share_percent} onChange={(e) => set("share_percent", Number(e.target.value))} data-testid="mgmt-acc-share" /></div>
          <div className="grid gap-1.5"><Label>Slot modal (maks 10)</Label>
            {f.capital_slots.map((s, i) => (
              <div key={i} className="grid grid-cols-[1fr_140px_1fr_auto] gap-2" data-testid={`mgmt-slot-${i}`}>
                <Input type="number" min={0} step={1000} placeholder="Nominal" value={s.amount} onChange={(e) => set("capital_slots", f.capital_slots.map((x, j) => (j === i ? { ...x, amount: Number(e.target.value) } : x)))} data-testid={`mgmt-slot-amount-${i}`} />
                <Input type="date" value={s.date} onChange={(e) => set("capital_slots", f.capital_slots.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)))} />
                <Input placeholder="Catatan" value={s.note} onChange={(e) => set("capital_slots", f.capital_slots.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)))} />
                <Button type="button" size="icon-sm" variant="ghost" className="text-rose-600" onClick={() => set("capital_slots", f.capital_slots.filter((_, j) => j !== i))} aria-label="Hapus slot"><Trash2 className="h-4 w-4" /></Button>
              </div>
            ))}
            <Button type="button" size="sm" variant="outline" className="w-fit rounded-full" disabled={f.capital_slots.length >= 10} onClick={() => set("capital_slots", [...f.capital_slots, { amount: 0, date: "", note: "" }])} data-testid="mgmt-slot-add"><Plus className="mr-1 h-4 w-4" /> Tambah slot modal</Button>
            <p className="text-xs text-slate-500">Total modal: <b>{rupiah(f.capital_slots.reduce((a, s) => a + (s.amount || 0), 0))}</b></p>
          </div>
        </>
      )}
      <Button type="submit" disabled={save.isPending} data-testid="mgmt-acc-submit">{save.isPending ? "Menyimpan..." : "Simpan akun"}</Button>
    </form>
  );
}

function Accounts() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["mgmt-accounts"], queryFn: () => apiGet<MgmtAccount[]>("/admin/management/accounts") });
  const [editing, setEditing] = useState<MgmtAccount | "new" | null>(null);
  const [preview, setPreview] = useState<MgmtAccount | null>(null);
  const pv = useQuery({ queryKey: ["mgmt-preview", preview?.id], queryFn: () => apiGet<MgmtDashboard>(`/admin/management/preview/${preview!.id}`), enabled: !!preview });
  const del = useMutation({ mutationFn: (id: string) => apiDelete(`/admin/management/accounts/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ["mgmt-accounts"] }) });
  const totalShare = (data ?? []).filter((a) => a.kind === "investor" && a.active).reduce((s, a) => s + a.share_percent, 0);
  return (
    <div className="rounded-3xl border-2 border-slate-200 bg-white p-5" data-testid="mgmt-accounts">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-lg font-bold">Akun Investor & Eksekutor</h3><p className="text-xs text-slate-500">Total porsi investor aktif: {pct(totalShare)} / 100%</p></div>
        <Button className="rounded-full bg-orange-500 hover:bg-orange-600" onClick={() => setEditing("new")} data-testid="mgmt-acc-add"><Plus className="mr-1 h-4 w-4" /> Tambah akun</Button></div>
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-xs uppercase text-slate-500"><th className="py-1">Nama</th><th>Email</th><th>Jenis</th><th>Rekening</th><th>Porsi</th><th>Modal</th><th /></tr></thead>
        <tbody>
          {data?.map((a) => (
            <tr key={a.id} className={cn("border-t", !a.active && "opacity-50")} data-testid={`mgmt-acc-row-${a.id}`}>
              <td className="py-2 font-semibold">{a.name}</td><td>{a.email}</td><td className="capitalize">{a.kind}</td><td className="text-xs">{a.bank_name} · {a.account_holder}</td>
              <td>{a.kind === "investor" ? pct(a.share_percent) : "-"}</td><td>{a.kind === "investor" ? rupiah(a.capital_total) : "-"}</td>
              <td className="whitespace-nowrap text-right">
                <Button size="icon-sm" variant="ghost" onClick={() => setPreview(a)} aria-label="Pratinjau" data-testid={`mgmt-acc-preview-${a.id}`}><Eye className="h-4 w-4" /></Button>
                <Button size="icon-sm" variant="ghost" onClick={() => setEditing(a)} aria-label="Edit" data-testid={`mgmt-acc-edit-${a.id}`}><Pencil className="h-4 w-4" /></Button>
                <Button size="icon-sm" variant="ghost" className="text-rose-600" onClick={() => window.confirm(`Hapus akun ${a.name}?`) && del.mutate(a.id)} aria-label="Hapus" data-testid={`mgmt-acc-delete-${a.id}`}><Trash2 className="h-4 w-4" /></Button>
              </td>
            </tr>
          ))}
        </tbody></table>
        {!data?.length && <p className="py-4 text-sm text-slate-500" data-testid="mgmt-acc-empty">Belum ada akun.</p>}
      </div>
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>{editing === "new" ? "Tambah akun" : "Edit akun"}</DialogTitle><DialogDescription>Akun masuk dengan email ini (Google atau email + password) lalu melihat dashboard sesuai izin.</DialogDescription></DialogHeader>
          {editing !== null && <AccountForm key={editing === "new" ? "new" : editing.id} initial={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-5xl" data-testid="mgmt-preview-dialog"><DialogHeader><DialogTitle>Tampilan dashboard {preview?.name}</DialogTitle><DialogDescription>Persis seperti yang dilihat akun ini.</DialogDescription></DialogHeader>
          {pv.data && <DashboardView d={pv.data} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Expenses() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["mgmt-expenses"], queryFn: () => apiGet<Expense[]>("/admin/management/expenses") });
  const blank: ExpenseIn = { date: new Date().toISOString().slice(0, 10), category: "Iklan", amount: 0, note: "" };
  const [f, setF] = useState<ExpenseIn>(blank);
  const [custom, setCustom] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const done = () => { qc.invalidateQueries({ queryKey: ["mgmt-expenses"] }); qc.invalidateQueries({ queryKey: ["mgmt-dashboard"] }); };
  const save = useMutation({
    mutationFn: () => { const body = { ...f, category: f.category === "Lainnya" && custom.trim() ? custom.trim() : f.category }; return editId ? apiPut(`/admin/management/expenses/${editId}`, body) : apiPost("/admin/management/expenses", body); },
    onSuccess: () => { toast.success("Pengeluaran disimpan"); setF(blank); setCustom(""); setEditId(null); done(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const del = useMutation({ mutationFn: (id: string) => apiDelete(`/admin/management/expenses/${id}`), onSuccess: done });
  return (
    <div className="rounded-3xl border-2 border-slate-200 bg-white p-5" data-testid="mgmt-expense-manager">
      <h3 className="mb-3 text-lg font-bold">Pengeluaran kotor</h3>
      <form className="grid gap-2 sm:grid-cols-[150px_180px_1fr_160px_1fr_auto]" onSubmit={(e) => { e.preventDefault(); save.mutate(); }} data-testid="mgmt-expense-form">
        <Input type="date" required value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} data-testid="mgmt-exp-date" />
        <select value={CATEGORIES.includes(f.category) ? f.category : "Lainnya"} onChange={(e) => setF({ ...f, category: e.target.value })} className="h-9 rounded-md border px-2 text-sm" data-testid="mgmt-exp-category">{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
        <Input placeholder={f.category === "Lainnya" ? "Nama kategori lain" : "—"} disabled={f.category !== "Lainnya"} value={custom} onChange={(e) => setCustom(e.target.value)} data-testid="mgmt-exp-custom" />
        <Input type="number" min={1} step="any" required placeholder="Nominal (Rp)" value={f.amount || ""} onChange={(e) => setF({ ...f, amount: Number(e.target.value) })} data-testid="mgmt-exp-amount" />
        <Input placeholder="Catatan" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} data-testid="mgmt-exp-note" />
        <Button type="submit" disabled={save.isPending} data-testid="mgmt-exp-submit">{editId ? "Perbarui" : "Tambah"}</Button>
      </form>
      <table className="mt-4 w-full text-sm"><thead><tr className="text-left text-xs uppercase text-slate-500"><th className="py-1">Tanggal</th><th>Kategori</th><th>Nominal</th><th>Catatan</th><th /></tr></thead>
        <tbody>{data?.map((x) => (
          <tr key={x.id} className="border-t" data-testid={`mgmt-exp-row-${x.id}`}><td className="py-1.5">{x.date}</td><td>{x.category}</td><td className="font-semibold">{rupiah(x.amount)}</td><td className="text-slate-500">{x.note}</td>
            <td className="whitespace-nowrap text-right">
              <Button size="icon-sm" variant="ghost" onClick={() => { setEditId(x.id); const known = CATEGORIES.includes(x.category); setF({ date: x.date, category: known ? x.category : "Lainnya", amount: x.amount, note: x.note }); setCustom(known ? "" : x.category); }} aria-label="Edit" data-testid={`mgmt-exp-edit-${x.id}`}><Pencil className="h-4 w-4" /></Button>
              <Button size="icon-sm" variant="ghost" className="text-rose-600" onClick={() => window.confirm("Hapus pengeluaran ini?") && del.mutate(x.id)} aria-label="Hapus" data-testid={`mgmt-exp-delete-${x.id}`}><Trash2 className="h-4 w-4" /></Button></td></tr>
        ))}</tbody></table>
    </div>
  );
}

function Scheme() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["mgmt-scheme"], queryFn: () => apiGet<SchemeIn>("/admin/management/scheme") });
  const [phases, setPhases] = useState<Phase[] | null>(null);
  const list = phases ?? data?.phases ?? [];
  const set = (i: number, p: Partial<Phase>) => setPhases(list.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const save = useMutation({
    mutationFn: () => apiPut("/admin/management/scheme", { phases: list }),
    onSuccess: () => { toast.success("Skema disimpan"); qc.invalidateQueries({ queryKey: ["mgmt-dashboard"] }); qc.invalidateQueries({ queryKey: ["mgmt-scheme"] }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div className="rounded-3xl border-2 border-slate-200 bg-white p-5" data-testid="mgmt-scheme">
      <h3 className="text-lg font-bold">Skema bagi hasil bertahap</h3>
      <p className="mb-3 text-xs text-slate-500">Tahap 1 berlaku sampai seluruh modal investor kembali. Tahap berikutnya berlaku sampai tanggal berakhirnya. Persentase = porsi keuntungan bersih untuk semua investor, lalu dibagi sesuai porsi tiap investor.</p>
      {list.map((p, i) => (
        <div key={i} className="mb-2 grid grid-cols-[1fr_110px_160px_auto] items-center gap-2" data-testid={`mgmt-scheme-row-${i}`}>
          <Input value={p.name} onChange={(e) => set(i, { name: e.target.value })} data-testid={`mgmt-scheme-name-${i}`} />
          <Input type="number" min={0} max={100} value={p.percent} onChange={(e) => set(i, { percent: Number(e.target.value) })} data-testid={`mgmt-scheme-percent-${i}`} />
          <Input type="date" value={p.end_date} onChange={(e) => set(i, { end_date: e.target.value })} title={i === 0 ? "Opsional — tahap 1 selesai saat modal kembali" : "Tanggal berakhir"} data-testid={`mgmt-scheme-end-${i}`} />
          <Button size="icon-sm" variant="ghost" className="text-rose-600" disabled={i === 0} onClick={() => setPhases(list.filter((_, j) => j !== i))} aria-label="Hapus tahap"><Trash2 className="h-4 w-4" /></Button>
        </div>
      ))}
      <div className="flex gap-2"><Button size="sm" variant="outline" className="rounded-full" onClick={() => setPhases([...list, { name: `Tahap ${list.length + 1}`, percent: 30, end_date: "" }])} data-testid="mgmt-scheme-add"><Plus className="mr-1 h-4 w-4" /> Tambah tahap</Button>
        <Button size="sm" className="rounded-full" onClick={() => save.mutate()} disabled={!list.length} data-testid="mgmt-scheme-save">Simpan skema</Button></div>
    </div>
  );
}

export function ManagementAdmin() {
  const { data } = useQuery({ queryKey: ["mgmt-dashboard"], queryFn: () => apiGet<MgmtDashboard>("/management/dashboard") });
  return (
    <Tabs defaultValue="ringkasan" data-testid="mgmt-admin">
      <TabsList>
        <TabsTrigger value="ringkasan" data-testid="mgmt-tab-summary"><PiggyBank className="mr-1 h-4 w-4" /> Ringkasan</TabsTrigger>
        <TabsTrigger value="akun" data-testid="mgmt-tab-accounts"><Users className="mr-1 h-4 w-4" /> Akun</TabsTrigger>
        <TabsTrigger value="pengeluaran" data-testid="mgmt-tab-expenses"><Banknote className="mr-1 h-4 w-4" /> Pengeluaran</TabsTrigger>
        <TabsTrigger value="skema" data-testid="mgmt-tab-scheme"><Boxes className="mr-1 h-4 w-4" /> Skema</TabsTrigger>
      </TabsList>
      <TabsContent value="ringkasan" className="mt-4"><PublicSwitch />{data && <DashboardView d={data} report />}</TabsContent>
      <TabsContent value="akun" className="mt-4"><Accounts /></TabsContent>
      <TabsContent value="pengeluaran" className="mt-4"><Expenses /></TabsContent>
      <TabsContent value="skema" className="mt-4"><Scheme /></TabsContent>
    </Tabs>
  );
}
