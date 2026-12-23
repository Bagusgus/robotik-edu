import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { GraduationCap, HandCoins, Package, TrendingUp } from "lucide-react";
import { apiGet } from "@/lib/api";
import type { PublicSummary } from "@/lib/types";

/** Public investor-facing summary. Admin publishes it from Admin › Management. No Rupiah amounts are shown. */
export default function Transparency() {
  const { data, isLoading } = useQuery({ queryKey: ["public-transparency"], queryFn: () => apiGet<PublicSummary>("/public/transparency") });
  if (isLoading) return <div className="mx-auto my-16 h-72 max-w-5xl animate-pulse rounded-3xl bg-slate-100" />;
  if (!data?.enabled) return <p className="py-24 text-center text-slate-500" data-testid="transparency-disabled">Halaman transparansi belum dipublikasikan.</p>;
  const max = Math.max(1, ...data.growth.map((g) => g.total_students));
  const stats = [
    { icon: <GraduationCap className="h-6 w-6" />, label: "Siswa belajar", value: data.students_total.toLocaleString("id-ID"), tone: "bg-indigo-100 text-indigo-700" },
    { icon: <Package className="h-6 w-6" />, label: "Paket aktif dipilih", value: String(data.packages), tone: "bg-amber-100 text-amber-700" },
    { icon: <HandCoins className="h-6 w-6" />, label: "Investor bergabung", value: String(data.investors), tone: "bg-emerald-100 text-emerald-700" },
  ];
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6" data-testid="transparency-page">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-indigo-600">Transparansi</p>
      <h1 className="mt-2 max-w-3xl text-4xl font-extrabold leading-tight text-slate-900 sm:text-5xl">Tumbuh bersama, terbuka untuk semua.</h1>
      <p className="mt-3 max-w-2xl text-lg text-slate-600">Data diambil langsung dari sistem RoboEdu Kids — jumlah siswa, pertumbuhan, dan progress balik modal investor diperbarui otomatis.</p>

      <div className="mt-10 grid gap-5 sm:grid-cols-3">
        {stats.map((s, i) => (
          <motion.div key={s.label} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08 }} className="rounded-3xl border-4 border-slate-900 bg-white p-6 shadow-[6px_6px_0_0_#0F172A]" data-testid={`transparency-stat-${i}`}>
            <span className={`inline-flex h-12 w-12 items-center justify-center rounded-2xl ${s.tone}`}>{s.icon}</span>
            <p className="mt-4 text-4xl font-extrabold">{s.value}</p>
            <p className="text-sm font-semibold text-slate-500">{s.label}</p>
          </motion.div>
        ))}
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="rounded-3xl border-2 border-slate-200 bg-white p-6" data-testid="transparency-growth">
          <h2 className="flex items-center gap-2 text-xl font-extrabold"><TrendingUp className="h-5 w-5 text-emerald-600" /> Pertumbuhan siswa</h2>
          {data.growth.length === 0 ? <p className="mt-4 text-sm text-slate-500">Belum ada data.</p> : (
            <div className="mt-6 flex h-56 items-end gap-3 overflow-x-auto">
              {data.growth.map((g) => (
                <div key={g.month} className="flex min-w-[52px] flex-1 flex-col items-center gap-1" data-testid={`transparency-month-${g.month}`}>
                  <span className="text-xs font-bold text-slate-700">{g.total_students}</span>
                  <motion.div initial={{ height: 0 }} animate={{ height: `${(g.total_students / max) * 170}px` }} transition={{ duration: 0.6 }} className="w-full max-w-[40px] rounded-t-xl bg-gradient-to-t from-indigo-600 to-violet-400" title={`+${g.new_students} siswa baru`} />
                  <span className="text-[10px] font-semibold text-slate-500">{g.month}</span>
                </div>
              ))}
            </div>
          )}
        </section>
        <section className="rounded-3xl border-4 border-slate-900 bg-gradient-to-br from-emerald-400 to-teal-500 p-6 text-white shadow-[6px_6px_0_0_#0F172A]" data-testid="transparency-payback">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-50">Progress balik modal investor</p>
          <p className="mt-3 text-6xl font-extrabold" data-testid="transparency-payback-percent">{data.payback_percent.toLocaleString("id-ID", { maximumFractionDigits: 1 })}%</p>
          <div className="mt-4 h-4 overflow-hidden rounded-full bg-white/30"><motion.div initial={{ width: 0 }} animate={{ width: `${Math.min(100, data.payback_percent)}%` }} transition={{ duration: 0.8 }} className="h-full rounded-full bg-white" /></div>
          <p className="mt-3 text-sm text-emerald-50">Tahap berjalan: <b>{data.current_phase || "-"}</b>. Keuntungan bersih dialokasikan 100% untuk mengembalikan modal investor terlebih dahulu.</p>
          <Link to="/pesan" className="mt-6 inline-block rounded-full bg-white px-5 py-2.5 text-sm font-bold text-emerald-700 transition-transform duration-150 hover:-translate-y-0.5" data-testid="transparency-contact">Tertarik berinvestasi? Hubungi Admin</Link>
        </section>
      </div>
    </div>
  );
}
