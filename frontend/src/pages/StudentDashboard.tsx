import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, PlayCircle, Rocket } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { buttonVariants } from "@/components/ui/button";
import ContentViewer from "@/components/ContentViewer";
import { useMe } from "@/hooks/useMe";
import { SavedPrograms } from "@/components/StudioSections";
import { apiGet } from "@/lib/api";
import type { ProductFull } from "@/lib/types";
import { AGE_LABEL, AGE_STYLE, TYPE_LABEL, ROLE_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";

export default function StudentDashboard() {
  const { me } = useMe();
  const [tab, setTab] = useState<"all" | "ebook" | "video">("all");
  const [open, setOpen] = useState<ProductFull | null>(null);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["library", me?.user_id],
    queryFn: () => apiGet<ProductFull[]>("/me/library"),
  });
  const items = (data ?? []).filter((p) => tab === "all" || p.type === tab);
  const ebooks = (data ?? []).filter((p) => p.type === "ebook").length;
  const videos = (data ?? []).filter((p) => p.type === "video").length;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <div className="dot-grid relative overflow-hidden rounded-[2rem] bg-indigo-600 p-7 text-white">
          <Rocket className="animate-float absolute right-6 top-6 h-14 w-14 text-yellow-300" />
          <p className="text-xs font-semibold uppercase tracking-[0.15em] text-indigo-200">Ruang Belajar · {me ? ROLE_LABEL[me.role] : ""}</p>
          <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl" data-testid="learning-greeting">
            Halo, {me?.name || "Robot Builder"}!
          </h1>
          <p className="mt-2 max-w-md text-indigo-100">Pilih materi di bawah dan lanjutkan petualangan robotikmu hari ini.</p>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="rounded-3xl border-2 border-slate-900 bg-orange-100 p-5 shadow-[4px_4px_0_0_#0F172A]">
            <BookOpen className="h-6 w-6 text-orange-600" />
            <p className="mt-3 text-3xl font-extrabold" data-testid="learning-ebook-count">{ebooks}</p>
            <p className="text-sm text-slate-600">Ebook</p>
          </div>
          <div className="rounded-3xl border-2 border-slate-900 bg-sky-100 p-5 shadow-[4px_4px_0_0_#0F172A]">
            <PlayCircle className="h-6 w-6 text-sky-600" />
            <p className="mt-3 text-3xl font-extrabold" data-testid="learning-video-count">{videos}</p>
            <p className="text-sm text-slate-600">Video</p>
          </div>
        </div>
      </div>

      <div className="mt-8 flex flex-wrap items-center gap-2">
        {(["all", "ebook", "video"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            data-testid={`learning-tab-${t}`}
            className={cn(
              "rounded-full border-2 px-4 py-1.5 text-sm font-semibold transition-colors duration-200",
              tab === t ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white hover:border-indigo-300",
            )}
          >
            {t === "all" ? "Semua Materi" : TYPE_LABEL[t]}
          </button>
        ))}
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="learning-library">
        {isLoading && [0, 1, 2].map((i) => <div key={i} className="h-28 animate-pulse rounded-3xl bg-slate-200" />)}
        {isError && <p className="text-slate-500">Materi belum dapat dimuat.</p>}
        {items.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setOpen(p)}
            data-testid={`library-item-${p.id}`}
            className="flex items-center gap-4 rounded-3xl border-2 border-slate-200 bg-white p-3 text-left transition-[transform,border-color] duration-200 hover:-translate-y-0.5 hover:border-indigo-300"
          >
            <img src={p.cover_url} alt="" className="h-20 w-24 shrink-0 rounded-2xl object-cover" />
            <div className="min-w-0">
              <span className={cn("rounded-md px-2 py-0.5 text-[11px] font-bold", AGE_STYLE[p.age_group])}>{AGE_LABEL[p.age_group]}</span>
              <p className="mt-1 line-clamp-2 font-bold text-slate-900">{p.title}</p>
              <p className="mt-0.5 text-xs font-semibold text-indigo-600">
                {p.type === "ebook" ? "Baca ebook →" : "Tonton video →"}
              </p>
            </div>
          </button>
        ))}
      </div>
      {data && items.length === 0 && (
        <div className="mt-4 rounded-3xl bg-white p-8 text-center" data-testid="learning-empty">
          <p className="text-slate-600">Belum ada materi di sini.</p>
          <Link to="/katalog" className={cn(buttonVariants(), "mt-4 rounded-full")}>Cari materi di katalog</Link>
        </div>
      )}

      {me && <div className="mt-8"><SavedPrograms /></div>}

      <Dialog open={!!open} onOpenChange={(v) => !v && setOpen(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-4xl" data-testid="learning-viewer-dialog">
          <DialogHeader>
            <DialogTitle>{open?.title}</DialogTitle>
          </DialogHeader>
          {open && <ContentViewer type={open.type} url={open.content_url} title={open.title} html={open.body_html} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
