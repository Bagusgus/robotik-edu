import { useEffect } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, BookOpen, CheckCircle2, Lock, PlayCircle, ShoppingCart, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import ContentViewer, { Article } from "@/components/ContentViewer";
import { PayMethodPicker, useDefaultMethod } from "@/pages/Events";
import { useState } from "react";
import { FACILITY_LABEL } from "@/lib/format";
import { useMe } from "@/hooks/useMe";
import { apiGet, apiPost, errorMessage } from "@/lib/api";
import type { CheckoutOut, Product, ProductAccess } from "@/lib/types";
import { AGE_LABEL, AGE_STYLE, TYPE_LABEL, rupiah } from "@/lib/format";
import { cn } from "@/lib/utils";

function EbookPreview({ p }: { p: Product }) {
  return (
    <div className="space-y-3" data-testid="ebook-preview">
      <p className="text-sm font-semibold text-slate-600">Pratinjau gratis: halaman {p.preview_pages.join(", ")}</p>
      <iframe src={`/api/products/${p.id}/preview.pdf`} title="Pratinjau ebook" className="h-[60vh] w-full rounded-2xl border-2 border-slate-200 bg-white" />
      <div className="relative overflow-hidden rounded-2xl border-4 border-slate-900" data-testid="ebook-locked-cover">
        <img src={p.cover_url} alt="" className="h-48 w-full object-cover blur-[2px]" />
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-900/60 text-white">
          <Lock className="h-8 w-8" />
          <p className="font-bold">Halaman lainnya terkunci</p>
          <p className="text-sm text-slate-200">Beli ebook ini untuk membuka seluruh halaman</p>
        </div>
      </div>
    </div>
  );
}

export default function ProductDetail() {
  const { id = "" } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { isSignedIn, me } = useMe();

  useEffect(() => {
    if (params.get("batal")) toast.info("Pembayaran dibatalkan.");
  }, [params]);

  const product = useQuery({ queryKey: ["product", id], queryFn: () => apiGet<Product>(`/products/${id}`) });
  const access = useQuery({
    queryKey: ["access", id, me?.user_id],
    queryFn: () => apiGet<ProductAccess>(`/products/${id}/access`),
    enabled: !!me,
  });

  const qc = useQueryClient();
  const enroll = useMutation({
    mutationFn: () => apiPost(`/products/${id}/enroll`),
    onSuccess: () => {
      toast.success("Berhasil! Kelas muncul di Ruang Belajar.");
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const addCart = useMutation({
    mutationFn: () => apiPost(`/cart/${id}`),
    onSuccess: () => {
      toast.success("Ditambahkan ke keranjang");
      qc.invalidateQueries({ queryKey: ["cart"] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const def = useDefaultMethod();
  const [method, setMethod] = useState<"card" | "ewallet" | null>(null);
  const checkout = useMutation({
    mutationFn: () => apiPost<CheckoutOut>("/payments/checkout", { product_id: id, origin_url: window.location.origin, method: method ?? def }),
    onSuccess: (r) => {
      window.location.href = r.url;
    },
    onError: (e) => toast.error(errorMessage(e, "Gagal memulai pembayaran")),
  });

  const p = product.data;
  const Icon = p?.type === "video" ? PlayCircle : p?.type === "class" ? Users : BookOpen;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <Link to="/katalog" className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 hover:underline" data-testid="detail-back-link">
        <ArrowLeft className="h-4 w-4" /> Kembali ke katalog
      </Link>

      {product.isLoading && <div className="mt-6 h-96 animate-pulse rounded-3xl bg-slate-200" />}
      {product.isError && (
        <p className="mt-10 rounded-2xl bg-white p-8 text-center text-slate-500" data-testid="detail-not-found">
          Materi tidak ditemukan atau belum dapat dimuat.
        </p>
      )}

      {p && (
        <div className="mt-6 grid gap-8 lg:grid-cols-[1.4fr_1fr]">
          <div className="space-y-6">
            {p.type === "ebook" && access.data?.has_access && access.data.body_html ? (
              <Article html={access.data.body_html} />
            ) : p.type === "ebook" && !access.data?.has_access && p.abstract ? (
              <div className="space-y-3" data-testid="ebook-abstract">
                <article className="article-body rounded-3xl border-2 border-slate-200 bg-white px-6 py-8 sm:px-10">
                  <h1>{p.title}</h1>
                  <p className="text-xs font-bold uppercase tracking-widest text-slate-400">Abstrak</p>
                  <p className="whitespace-pre-line">{p.abstract}</p>
                </article>
                <div className="flex items-center gap-3 rounded-2xl border-4 border-slate-900 bg-slate-900 p-5 text-white" data-testid="ebook-locked-cover">
                  <Lock className="h-8 w-8 shrink-0" />
                  <div><p className="font-bold">Isi ebook terkunci</p><p className="text-sm text-slate-300">Beli ebook ini untuk membaca seluruh tulisan.</p></div>
                </div>
              </div>
            ) : p.type === "ebook" && !access.data?.has_access && p.preview_pages?.length ? (
              <EbookPreview p={p} />
            ) : access.data?.has_access && access.data.content_url && p.type !== "class" ? (
              <ContentViewer type={p.type} url={access.data.content_url} title={p.title} />
            ) : (
              <div className="relative overflow-hidden rounded-[2rem] border-4 border-slate-900 shadow-[8px_8px_0_0_#0F172A]">
                <img src={p.cover_url} alt={p.title} className="aspect-video w-full object-cover" />
                <div className="absolute inset-0 flex items-center justify-center bg-slate-900/40">
                  <span className="flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-bold text-slate-900">
                    {p.type === "class" ? <Users className="h-4 w-4" /> : <Lock className="h-4 w-4" />} {p.type === "class" ? "Kelas 1 Mentor 4 Murid bersama Mentor" : "Pratinjau — konten terkunci"}
                  </span>
                </div>
              </div>
            )}
            <div className="rounded-3xl border-2 border-slate-200 bg-white p-6">
              <h2 className="text-lg font-bold">Tentang materi ini</h2>
              <p className="mt-2 whitespace-pre-line leading-relaxed text-slate-600" data-testid="detail-description">
                {p.description}
              </p>
            </div>
          </div>

          <aside className="h-fit rounded-3xl border-2 border-slate-900 bg-white p-6 shadow-[6px_6px_0_0_#0F172A] lg:sticky lg:top-24">
            <div className="flex flex-wrap gap-2">
              <span className={cn("inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold text-white", p.type === "ebook" ? "bg-orange-500" : p.type === "class" ? "bg-emerald-500" : "bg-sky-500")}>
                <Icon className="h-3.5 w-3.5" /> {TYPE_LABEL[p.type]}
              </span>
              <span className={cn("rounded-full px-3 py-1 text-xs font-bold", AGE_STYLE[p.age_group])}>{AGE_LABEL[p.age_group]}</span>
              {p.type === "hardware" && <span className={cn("rounded-full px-3 py-1 text-xs font-bold", p.stock > 0 ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800")} data-testid="detail-stock">{p.stock > 0 ? `Stok: ${p.stock}` : "Stok habis"}</span>}
              {p.type !== "hardware" && <span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-bold text-violet-800" data-testid="detail-facility">{FACILITY_LABEL[p.facility] ?? FACILITY_LABEL.animation}{p.facility === "class" ? ` · ${p.meetings}x pertemuan` : ""}</span>}
            </div>
            <h1 className="mt-4 text-2xl font-extrabold leading-tight text-slate-900 sm:text-3xl" data-testid="detail-title">
              {p.title}
            </h1>
            <p className="mt-2 text-sm text-slate-500">Disusun oleh <b className="text-slate-700">{p.teacher_name}</b></p>
            <p className={cn("mt-6 text-3xl font-extrabold", p.price === 0 ? "text-emerald-600" : "text-indigo-700")} data-testid="detail-price">
              {rupiah(p.price)}
            </p>

            {isSignedIn && !access.data?.has_access && p.price > 0 && <div className="mt-4"><PayMethodPicker value={method ?? def} onChange={setMethod} /></div>}
            <div className="mt-6">
              {!isSignedIn ? (
                <Button
                  className="h-12 w-full rounded-full text-base"
                  onClick={() => navigate("/sign-in")}
                  data-testid="detail-signin-to-access"
                >
                  {p.price === 0 ? "Masuk untuk akses gratis" : "Masuk untuk membeli"}
                </Button>
              ) : access.isLoading || !me ? (
                <div className="h-12 animate-pulse rounded-full bg-slate-200" />
              ) : access.data?.has_access ? (
                <div className="flex items-center gap-2 rounded-2xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800" data-testid="detail-has-access">
                  <CheckCircle2 className="h-5 w-5" /> {p.type === "class" ? <span>Anda sudah terdaftar. <Link to="/belajar" className="underline">Buka Ruang Belajar</Link></span> : "Anda sudah memiliki akses ke materi ini."}
                </div>
              ) : (
                <Button
                  className="h-12 w-full rounded-full bg-orange-500 text-base shadow-[0_5px_0_0_#C2410C] transition-transform hover:bg-orange-600 active:translate-y-1 active:shadow-none"
                  onClick={() => (p.price === 0 ? enroll.mutate() : checkout.mutate())}
                  disabled={checkout.isPending || enroll.isPending}
                  data-testid="detail-buy-button"
                >
                  {p.price === 0 ? "Ikuti Kelas Gratis" : checkout.isPending ? "Mengarahkan ke pembayaran..." : `Beli Sekarang · ${rupiah(p.price)}`}
                </Button>
              )}
              {isSignedIn && me?.role === "siswa" && !access.data?.has_access && p.price > 0 && (
                <Button variant="outline" className="mt-2 h-11 w-full rounded-full" onClick={() => addCart.mutate()} disabled={addCart.isPending} data-testid="detail-add-cart-button">
                  <ShoppingCart className="mr-2 h-4 w-4" /> Tambah ke Keranjang
                </Button>
              )}
            </div>
            <ul className="mt-6 space-y-2 text-sm text-slate-600">
              <li>✔ Akses selamanya setelah pembelian</li>
              <li>✔ Bisa dipelajari bersama teacher di kelas 1 Mentor 4 Murid</li>
              <li>✔ Bayar dengan GoPay, OVO, DANA, atau kartu</li>
            </ul>
          </aside>
        </div>
      )}
    </div>
  );
}
