import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ShoppingCart, Trash2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { apiDelete, apiGet, apiPost, errorMessage } from "@/lib/api";
import { useState } from "react";
import { PayMethodPicker, useDefaultMethod } from "@/pages/Events";
import type { CheckoutOut, Product } from "@/lib/types";
import { TYPE_LABEL, rupiah } from "@/lib/format";
import { cn } from "@/lib/utils";

export default function Cart() {
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const { data, isLoading } = useQuery({ queryKey: ["cart"], queryFn: () => apiGet<Product[]>("/cart") });
  const remove = useMutation({
    mutationFn: (id: string) => apiDelete<Product[]>(`/cart/${id}`),
    onSuccess: (d) => qc.setQueryData(["cart"], d),
  });
  const def = useDefaultMethod();
  const [method, setMethod] = useState<"card" | "ewallet" | null>(null);
  const checkout = useMutation({
    mutationFn: () => apiPost<CheckoutOut>("/payments/checkout", { product_ids: (data ?? []).map((p) => p.id), origin_url: window.location.origin, method: method ?? def }),
    onSuccess: (r) => {
      window.location.href = r.url;
    },
    onError: (e) => toast.error(errorMessage(e, "Gagal memulai pembayaran")),
  });
  const total = (data ?? []).reduce((s, p) => s + p.price, 0);
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <h1 className="flex items-center gap-2 text-3xl font-extrabold" data-testid="cart-title">
        <ShoppingCart className="h-7 w-7 text-orange-500" /> Keranjang
      </h1>
      {params.get("batal") && <p className="mt-2 text-sm text-amber-700">Pembayaran dibatalkan.</p>}
      <div className="mt-6 space-y-3" data-testid="cart-items">
        {isLoading && <div className="h-24 animate-pulse rounded-2xl bg-slate-200" />}
        {data?.length === 0 && (
          <div className="rounded-3xl bg-white p-8 text-center" data-testid="cart-empty">
            <p className="text-slate-600">Keranjang masih kosong.</p>
            <Link to="/katalog" className={cn(buttonVariants(), "mt-4 rounded-full")}>Lihat katalog</Link>
          </div>
        )}
        {data?.map((p) => (
          <div key={p.id} className="flex items-center gap-4 rounded-2xl border-2 border-slate-200 bg-white p-3" data-testid={`cart-item-${p.id}`}>
            <img src={p.cover_url} alt="" className="h-16 w-20 rounded-xl object-cover" />
            <div className="min-w-0 flex-1">
              <Link to={`/produk/${p.id}`} className="font-bold hover:underline">{p.title}</Link>
              <p className="text-xs text-slate-500">{TYPE_LABEL[p.type]} · {p.teacher_name}</p>
            </div>
            <span className="font-extrabold text-indigo-700">{rupiah(p.price)}</span>
            <Button size="icon-sm" variant="ghost" className="text-rose-600" onClick={() => remove.mutate(p.id)} data-testid={`cart-remove-${p.id}`} aria-label="Hapus">
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
      </div>
      {!!data?.length && (
        <div className="mt-6 flex items-center justify-between rounded-3xl border-2 border-slate-900 bg-white p-5 shadow-[6px_6px_0_0_#0F172A]">
          <div>
            <p className="text-sm text-slate-500">Total</p>
            <p className="text-2xl font-extrabold" data-testid="cart-total">{rupiah(total)}</p>
          </div>
          <div className="w-64"><PayMethodPicker value={method ?? def} onChange={setMethod} /></div>
          <Button className="h-12 rounded-full bg-orange-500 px-6 text-base hover:bg-orange-600" onClick={() => checkout.mutate()} disabled={checkout.isPending} data-testid="cart-checkout-button">
            {checkout.isPending ? "Mengarahkan..." : "Bayar Sekarang"}
          </Button>
        </div>
      )}
    </div>
  );
}
