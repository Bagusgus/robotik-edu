import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { apiGet } from "@/lib/api";
import type { PaymentStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function PaymentSuccess() {
  const [params] = useSearchParams();
  const sid = params.get("session_id") ?? "";
  const qc = useQueryClient();
  const [startedAt] = useState(() => Date.now());
  const { data, isError } = useQuery({
    queryKey: ["payment", sid],
    queryFn: () => apiGet<PaymentStatus>(`/payments/status/${sid}`),
    enabled: !!sid,
    refetchInterval: (q) => {
      const s = q.state.data?.payment_status;
      return s === "paid" || s === "expired" || Date.now() - startedAt > 40_000 ? false : 2000;
    },
  });
  const paid = data?.payment_status === "paid";
  const failed = isError || data?.payment_status === "expired" || (!paid && !!data && Date.now() - startedAt > 40_000);

  useEffect(() => {
    if (paid) {
      qc.invalidateQueries({ queryKey: ["library"] });
      qc.invalidateQueries({ queryKey: ["access"] });
    }
  }, [paid, qc]);

  return (
    <div className="mx-auto max-w-lg px-4 py-20 text-center" data-testid="payment-status-page">
      {paid ? (
        <>
          <CheckCircle2 className="mx-auto h-16 w-16 text-emerald-500" />
          <h1 className="mt-4 text-3xl font-extrabold" data-testid="payment-status-title">Pembayaran berhasil!</h1>
          <p className="mt-2 text-slate-600">{data.kind === "event" ? "Pendaftaran event Anda sudah lunas. Sampai jumpa di event!" : "Materi sudah aktif di Ruang Belajar Anda. Selamat belajar!"}</p>
          {data.kind !== "event" && <div className="mt-6 flex justify-center gap-3">
            <Link to="/belajar" className={cn(buttonVariants(), "rounded-full")} data-testid="payment-go-learning">Ke Ruang Belajar</Link>
            <Link to={`/produk/${data.product_id}`} className={cn(buttonVariants({ variant: "outline" }), "rounded-full")}>Buka materi</Link>
          </div>}
        </>
      ) : failed || !sid ? (
        <>
          <XCircle className="mx-auto h-16 w-16 text-rose-500" />
          <h1 className="mt-4 text-3xl font-extrabold" data-testid="payment-status-title">Pembayaran belum terkonfirmasi</h1>
          <p className="mt-2 text-slate-600">Jika saldo Anda sudah terpotong, hubungi admin. Anda juga bisa mencoba lagi dari katalog.</p>
          <Link to="/katalog" className={cn(buttonVariants(), "mt-6 rounded-full")}>Kembali ke katalog</Link>
        </>
      ) : (
        <>
          <Loader2 className="mx-auto h-16 w-16 animate-spin text-indigo-500" />
          <h1 className="mt-4 text-3xl font-extrabold" data-testid="payment-status-title">Memeriksa pembayaran...</h1>
          <p className="mt-2 text-slate-600">Mohon tunggu sebentar.</p>
        </>
      )}
    </div>
  );
}
