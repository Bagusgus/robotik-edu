import { useState } from "react";
import { SignIn, SignUp } from "@clerk/react";
import { GraduationCap, Presentation } from "lucide-react";
import RobotLogo from "@/components/RobotLogo";
import { INTENT_KEY } from "@/pages/Welcome";
import { cn } from "@/lib/utils";

function RoleChoice() {
  const [v, setV] = useState(() => localStorage.getItem(INTENT_KEY) ?? "student");
  const pick = (x: string) => {
    setV(x);
    localStorage.setItem(INTENT_KEY, x);
  };
  const opts = [
    { k: "student", label: "Masuk sebagai Student", icon: GraduationCap },
    { k: "teacher", label: "Masuk sebagai Teacher", icon: Presentation },
  ];
  return (
    <div className="mb-4 grid w-full max-w-[400px] grid-cols-2 gap-2" data-testid="auth-role-choice">
      {opts.map((o) => (
        <button
          key={o.k}
          type="button"
          onClick={() => pick(o.k)}
          data-testid={`auth-role-${o.k}`}
          className={cn(
            "flex flex-col items-center gap-1 rounded-2xl border-2 p-3 text-sm font-bold transition-colors duration-150",
            v === o.k ? "border-indigo-600 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:border-indigo-300",
          )}
        >
          <o.icon className="h-6 w-6" /> {o.label}
        </button>
      ))}
      {v === "teacher" && <p className="col-span-2 text-center text-xs text-slate-500">Akun Teacher baru aktif setelah disetujui Admin.</p>}
    </div>
  );
}

function AuthShell({ children, title, text }: { children: React.ReactNode; title: string; text: string }) {
  return (
    <div className="grid min-h-[calc(100vh-4rem)] lg:grid-cols-2">
      <div className="dot-grid hidden flex-col justify-center bg-indigo-600 p-12 text-white lg:flex">
        <RobotLogo className="animate-float h-20 w-20" />
        <h1 className="mt-6 text-4xl font-extrabold leading-tight">{title}</h1>
        <p className="mt-3 max-w-md text-indigo-100">{text}</p>
      </div>
      <div className="flex flex-col items-center justify-center px-4 py-10" data-testid="auth-form-container">
        <RoleChoice />
        {children}
      </div>
    </div>
  );
}

export function SignInPage() {
  return (
    <AuthShell title="Selamat datang kembali, Robot Builder!" text="Masuk untuk melanjutkan belajar, membuka materi, dan ikut kelas 1 Mentor 4 Murid.">
      <SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" withSignUp forceRedirectUrl="/selamat-datang" />
    </AuthShell>
  );
}

export function SignUpPage() {
  return (
    <AuthShell title="Ayo mulai petualangan robotikmu!" text="Pilih Student untuk belajar, atau Teacher untuk mengajar (perlu persetujuan Admin).">
      <SignUp routing="path" path="/sign-up" signInUrl="/sign-in" forceRedirectUrl="/selamat-datang" />
    </AuthShell>
  );
}
