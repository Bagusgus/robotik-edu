import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Clock, GraduationCap } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useMe } from "@/hooks/useMe";
import { apiPost, errorMessage } from "@/lib/api";
import type { Me, TeacherApplication } from "@/lib/types";
import { cn } from "@/lib/utils";

export const INTENT_KEY = "roboedu-intent";

const FIELDS: { k: keyof TeacherApplication; label: string; type?: string; ph?: string }[] = [
  { k: "name", label: "Nama lengkap" },
  { k: "birth_date", label: "Tanggal lahir", type: "date" },
  { k: "address", label: "Alamat" },
  { k: "whatsapp", label: "No WhatsApp (hanya dilihat Admin)", type: "tel", ph: "08xxxxxxxxxx" },
  { k: "education", label: "Pendidikan terakhir", ph: "S1 Teknik Elektro" },
  { k: "experience", label: "Durasi pengalaman mengajar", ph: "2 tahun" },
  { k: "certificate_url", label: "Link sertifikat pendukung (Google Drive, dll.)", type: "url", ph: "https://drive.google.com/..." },
];

export function TeacherApplicationForm() {
  const { me } = useMe();
  const qc = useQueryClient();
  const [f, setF] = useState<TeacherApplication>({ name: me?.name ?? "", birth_date: "", address: "", whatsapp: "", education: "", experience: "", certificate_url: "" });
  const send = useMutation({
    mutationFn: () => apiPost<Me>("/me/teacher-request", f),
    onSuccess: () => {
      toast.success("Pendaftaran Teacher dikirim ke Admin");
      localStorage.removeItem(INTENT_KEY);
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (e) => toast.error(errorMessage(e, "Periksa kembali data Anda")),
  });
  return (
    <form className="mt-6 grid gap-3 text-left" onSubmit={(e) => { e.preventDefault(); send.mutate(); }} data-testid="teacher-application-form">
      {FIELDS.map((x) => (
        <div key={x.k} className="grid gap-1">
          <Label>{x.label}</Label>
          <Input required type={x.type ?? "text"} placeholder={x.ph} value={f[x.k]} onChange={(e) => setF({ ...f, [x.k]: e.target.value })} data-testid={`teacher-app-${x.k}`} />
        </div>
      ))}
      <Button type="submit" className="rounded-full bg-orange-500 hover:bg-orange-600" disabled={send.isPending} data-testid="teacher-app-submit">{send.isPending ? "Mengirim..." : "Kirim Pendaftaran Teacher"}</Button>
    </form>
  );
}

/** Landing after sign-in/sign-up: a "Teacher" choice shows the application form for Admin approval. */
export default function Welcome() {
  const { me } = useMe();
  const [intent] = useState(() => localStorage.getItem(INTENT_KEY) ?? "student");
  useEffect(() => {
    if (me && intent !== "teacher") localStorage.removeItem(INTENT_KEY);
  }, [me, intent]);
  const pending = me?.real_role === "siswa" && me.teacher_request === "pending";
  const wantsTeacher = me?.real_role === "siswa" && intent === "teacher" && !pending;
  return (
    <div className="mx-auto max-w-lg px-4 py-16 text-center" data-testid="welcome-page">
      {pending ? (
        <>
          <Clock className="mx-auto h-14 w-14 text-amber-500" />
          <h1 className="mt-4 text-3xl font-extrabold" data-testid="welcome-title">Pendaftaran Teacher dikirim</h1>
          <p className="mt-2 text-slate-600">Admin akan meninjau data Anda. Sementara itu Anda bisa menjelajah sebagai Student.</p>
        </>
      ) : wantsTeacher ? (
        <>
          <GraduationCap className="mx-auto h-14 w-14 text-amber-600" />
          <h1 className="mt-4 text-3xl font-extrabold" data-testid="welcome-title">Daftar sebagai Teacher</h1>
          <p className="mt-2 text-slate-600">Lengkapi data berikut. Admin akan menyetujui akun Teacher Anda.</p>
          <TeacherApplicationForm />
        </>
      ) : (
        <>
          <GraduationCap className="mx-auto h-14 w-14 text-indigo-600" />
          <h1 className="mt-4 text-3xl font-extrabold" data-testid="welcome-title">Selamat datang, {me?.name || "Robot Builder"}!</h1>
          <p className="mt-2 text-slate-600">Akun Anda siap digunakan.</p>
        </>
      )}
      <Link to="/belajar" className={cn(buttonVariants({ variant: wantsTeacher ? "ghost" : "default" }), "mt-6 rounded-full")} data-testid="welcome-continue">Lanjut ke Ruang Belajar</Link>
    </div>
  );
}
