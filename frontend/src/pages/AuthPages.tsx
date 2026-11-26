import { SignIn, SignUp } from "@clerk/react";
import RobotLogo from "@/components/RobotLogo";

function AuthShell({ children, title, text }: { children: React.ReactNode; title: string; text: string }) {
  return (
    <div className="grid min-h-[calc(100vh-4rem)] lg:grid-cols-2">
      <div className="dot-grid hidden flex-col justify-center bg-indigo-600 p-12 text-white lg:flex">
        <RobotLogo className="animate-float h-20 w-20" />
        <h1 className="mt-6 text-4xl font-extrabold leading-tight">{title}</h1>
        <p className="mt-3 max-w-md text-indigo-100">{text}</p>
      </div>
      <div className="flex items-center justify-center px-4 py-10" data-testid="auth-form-container">
        {children}
      </div>
    </div>
  );
}

export function SignInPage() {
  return (
    <AuthShell title="Selamat datang kembali, Robot Builder!" text="Masuk untuk melanjutkan belajar, membuka materi, dan bertanya di forum.">
      <SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" withSignUp />
    </AuthShell>
  );
}

export function SignUpPage() {
  return (
    <AuthShell title="Ayo mulai petualangan robotikmu!" text="Pendaftar baru otomatis menjadi Siswa dan bisa langsung mengakses materi gratis.">
      <SignUp routing="path" path="/sign-up" signInUrl="/sign-in" />
    </AuthShell>
  );
}
