import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Clock, GraduationCap } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { useMe } from "@/hooks/useMe";
import { apiPost } from "@/lib/api";
import type { Me } from "@/lib/types";
import { cn } from "@/lib/utils";

export const INTENT_KEY = "roboedu-intent";

/** Landing after sign-in/sign-up: turns a "Teacher" choice into a request for Admin approval. */
export default function Welcome() {
  const { me } = useMe();
  const qc = useQueryClient();
  const [intent] = useState(() => localStorage.getItem(INTENT_KEY) ?? "student");
  const sent = useRef(false);
  const req = useMutation({
    mutationFn: () => apiPost<Me>("/me/teacher-request"),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["me"] }),
  });
  useEffect(() => {
    if (me && intent === "teacher" && me.real_role === "siswa" && !me.teacher_request && !sent.current) {
      sent.current = true;
      req.mutate();
    }
    if (me) localStorage.removeItem(INTENT_KEY);
  }, [me, intent, req]);

  const pending = me?.real_role === "siswa" && (me.teacher_request === "pending" || (intent === "teacher" && req.isPending));
  return (
    <div className="mx-auto max-w-lg px-4 py-20 text-center" data-testid="welcome-page">
      {pending ? (
        <>
          <Clock className="mx-auto h-14 w-14 text-amber-500" />
          <h1 className="mt-4 text-3xl font-extrabold" data-testid="welcome-title">Permintaan Teacher dikirim</h1>
          <p className="mt-2 text-slate-600">Admin akan meninjau akun Anda. Sementara itu Anda bisa menjelajah sebagai Student.</p>
        </>
      ) : (
        <>
          <GraduationCap className="mx-auto h-14 w-14 text-indigo-600" />
          <h1 className="mt-4 text-3xl font-extrabold" data-testid="welcome-title">Selamat datang, {me?.name || "Robot Builder"}!</h1>
          <p className="mt-2 text-slate-600">Akun Anda siap digunakan.</p>
        </>
      )}
      <Link to="/belajar" className={cn(buttonVariants(), "mt-6 rounded-full")} data-testid="welcome-continue">Lanjut ke Ruang Belajar</Link>
    </div>
  );
}
