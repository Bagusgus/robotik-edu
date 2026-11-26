import { useEffect } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, BookOpen, CheckCircle2, Lock, PlayCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import ContentViewer from "@/components/ContentViewer";
import { useMe } from "@/hooks/useMe";
import { apiGet, apiPost, errorMessage } from "@/lib/api";
import type { CheckoutOut, Product, ProductAccess } from "@/lib/types";
import { AGE_LABEL, AGE_STYLE, TYPE_LABEL, rupiah } from "@/lib/format";
import { cn } from "@/lib/utils";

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

  const checkout = useMutation({
    mutationFn: () => apiPost<CheckoutOut>("/payments/checkout", { product_id: id, origin_url: window.location.origin }),
    onSuccess: (r) => {
      window.location.href = r.url;
    },
    onError: (e) => toast.error(errorMessage(e, "Gagal memulai pembayaran")),
  });

  const p = product.data;
  const Icon = p?.type === "video" ? PlayCircle : BookOpen;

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
            {access.data?.has_access && access.data.content_url ? (
              <ContentViewer type={p.type} url={access.data.content_url} title={p.title} />
            ) : (
              <div className="relative overflow-hidden rounded-[2rem] border-4 border-slate-900 shadow-[8px_8px_0_0_#0F172A]">
                <img src={p.cover_url} alt={p.title} className="aspect-video w-full object-cover" />
                <div className="absolute inset-0 flex items-center justify-center bg-slate-900/40">
                  <span className="flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-bold text-slate-900">
                    <Lock className="h-4 w-4" /> Pratinjau — konten terkunci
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
              <span className={cn("inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold text-white", p.type === "ebook" ? "bg-orange-500" : "bg-sky-500")}>
                <Icon className="h-3.5 w-3.5" /> {TYPE_LABEL[p.type]}
              </span>
              <span className={cn("rounded-full px-3 py-1 text-xs font-bold", AGE_STYLE[p.age_group])}>{AGE_LABEL[p.age_group]}</span>
            </div>
            <h1 className="mt-4 text-2xl font-extrabold leading-tight text-slate-900 sm:text-3xl" data-testid="detail-title">
              {p.title}
            </h1>
            <p className="mt-2 text-sm text-slate-500">Disusun oleh <b className="text-slate-700">{p.teacher_name}</b></p>
            <p className={cn("mt-6 text-3xl font-extrabold", p.price === 0 ? "text-emerald-600" : "text-indigo-700")} data-testid="detail-price">
              {rupiah(p.price)}
            </p>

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
                  <CheckCircle2 className="h-5 w-5" /> Anda sudah memiliki akses ke materi ini.
                </div>
              ) : (
                <Button
                  className="h-12 w-full rounded-full bg-orange-500 text-base shadow-[0_5px_0_0_#C2410C] transition-transform hover:bg-orange-600 active:translate-y-1 active:shadow-none"
                  onClick={() => checkout.mutate()}
                  disabled={checkout.isPending}
                  data-testid="detail-buy-button"
                >
                  {checkout.isPending ? "Mengarahkan ke pembayaran..." : `Beli Sekarang · ${rupiah(p.price)}`}
                </Button>
              )}
            </div>
            <ul className="mt-6 space-y-2 text-sm text-slate-600">
              <li>✔ Akses selamanya setelah pembelian</li>
              <li>✔ Bisa dipelajari bersama guru di Kelas Privat</li>
              <li>✔ Pembayaran aman via Stripe</li>
            </ul>
          </aside>
        </div>
      )}
    </div>
  );
}
