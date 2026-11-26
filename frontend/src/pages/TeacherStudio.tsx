import { Link } from "react-router-dom";
import { BookOpen, MessagesSquare, PlayCircle, Wallet } from "lucide-react";
import ProductManager, { useMyProducts } from "@/components/ProductManager";
import { useMe } from "@/hooks/useMe";

export default function TeacherStudio() {
  const { me } = useMe();
  const { data } = useMyProducts();
  const list = data ?? [];
  const stats = [
    { icon: BookOpen, label: "Ebook", value: list.filter((p) => p.type === "ebook").length, tone: "bg-orange-100 text-orange-600" },
    { icon: PlayCircle, label: "Video", value: list.filter((p) => p.type === "video").length, tone: "bg-sky-100 text-sky-600" },
    { icon: Wallet, label: "Materi berbayar", value: list.filter((p) => p.price > 0).length, tone: "bg-emerald-100 text-emerald-600" },
  ];
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.15em] text-amber-600">Studio Guru</p>
          <h1 className="mt-1 text-3xl font-extrabold text-slate-900 sm:text-4xl" data-testid="teacher-title">
            Bagikan ilmu, {me?.name || "Guru"}!
          </h1>
          <p className="mt-1 text-slate-600">
            {me?.role === "admin" ? "Sebagai Admin, Anda melihat seluruh materi." : "Kelola ebook & video tutorial yang Anda bagikan."}
          </p>
        </div>
        <Link to="/forum" className="inline-flex items-center gap-2 rounded-full border-2 border-slate-900 bg-yellow-300 px-5 py-2.5 text-sm font-bold shadow-[3px_3px_0_0_#0F172A]" data-testid="teacher-forum-link">
          <MessagesSquare className="h-4 w-4" /> Jawab pertanyaan siswa
        </Link>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {stats.map((s) => (
          <div key={s.label} className="flex items-center gap-4 rounded-3xl border-2 border-slate-200 bg-white p-5">
            <span className={`flex h-12 w-12 items-center justify-center rounded-2xl ${s.tone}`}>
              <s.icon className="h-6 w-6" />
            </span>
            <div>
              <p className="text-2xl font-extrabold" data-testid={`teacher-stat-${s.label.toLowerCase().replace(/\s/g, "-")}`}>{s.value}</p>
              <p className="text-sm text-slate-500">{s.label}</p>
            </div>
          </div>
        ))}
      </div>
      <ProductManager heading="Materi Saya" />
    </div>
  );
}
