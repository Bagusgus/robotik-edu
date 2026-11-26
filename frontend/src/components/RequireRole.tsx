import type React from "react";
import { Link, Navigate } from "react-router-dom";
import { ShieldAlert } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { useMe } from "@/hooks/useMe";
import type { Role } from "@/lib/types";

export default function RequireRole({ roles, children }: { roles: Role[]; children: React.ReactNode }) {
  const { me, isLoaded, isSignedIn, isError } = useMe();
  if (!isLoaded) return <PageSkeleton />;
  if (!isSignedIn) return <Navigate to="/sign-in" replace />;
  if (isError)
    return (
      <Notice title="Gagal memuat profil" text="Periksa koneksi Anda lalu muat ulang halaman." />
    );
  if (!me) return <PageSkeleton />;
  if (!roles.includes(me.role))
    return (
      <Notice
        title="Akses ditolak"
        text="Halaman ini khusus untuk peran tertentu. Hubungi Admin bila Anda membutuhkan akses."
      />
    );
  return <>{children}</>;
}

function PageSkeleton() {
  return (
    <div className="mx-auto max-w-7xl space-y-4 px-4 py-10 sm:px-6" data-testid="page-skeleton">
      <div className="h-10 w-64 animate-pulse rounded-xl bg-slate-200" />
      <div className="grid gap-4 md:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-40 animate-pulse rounded-2xl bg-slate-200" />
        ))}
      </div>
    </div>
  );
}

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <div className="mx-auto max-w-lg px-4 py-20 text-center" data-testid="access-denied">
      <ShieldAlert className="mx-auto h-12 w-12 text-orange-500" />
      <h1 className="mt-4 text-2xl font-bold text-slate-900">{title}</h1>
      <p className="mt-2 text-slate-600">{text}</p>
      <Link to="/" className={buttonVariants({ className: "mt-6" })}>
        Kembali ke Beranda
      </Link>
    </div>
  );
}
