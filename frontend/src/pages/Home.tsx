import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { BookOpen, Cpu, GraduationCap, MessagesSquare, PlayCircle, ShieldCheck, Sparkles, Users } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import ProductCard from "@/components/ProductCard";
import { apiGet } from "@/lib/api";
import type { Product } from "@/lib/types";
import { cn } from "@/lib/utils";

const HERO_IMG =
  "https://images.unsplash.com/photo-1737228813532-9cd720824ba7?crop=entropy&cs=srgb&fm=jpg&q=80&w=1400";

const AGE_TRACKS = [
  { age: "5-8", title: "Junior Roboteer", text: "Kenal robot lewat cerita, warna, dan rakit sederhana.", color: "bg-emerald-400", rot: "-rotate-1" },
  { age: "9-13", title: "Explorer Builder", text: "Coding blok, sensor, dan robot line follower pertama.", color: "bg-violet-400", rot: "rotate-1" },
  { age: "14-18", title: "Pro IoT & AI", text: "Arduino, ESP32, IoT, hingga persiapan lomba nasional.", color: "bg-sky-400", rot: "-rotate-[0.5deg]" },
];

const ACCESS = [
  { icon: Users, title: "Pengunjung", text: "Jelajahi katalog ebook & video, lihat detail, dan beli materi.", tone: "bg-slate-100 text-slate-700" },
  { icon: GraduationCap, title: "Siswa", text: "Akses materi, Coding Studio, dan kelas privat 1:1 dengan guru.", tone: "bg-sky-100 text-sky-700" },
  { icon: Sparkles, title: "Guru", text: "Bagikan materi, mengajar langsung di Coding Studio siswa dengan suara.", tone: "bg-amber-100 text-amber-800" },
  { icon: ShieldCheck, title: "Admin", text: "Kelola pengguna, peran, seluruh materi, dan transaksi.", tone: "bg-rose-100 text-rose-700" },
];

export default function Home() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["products", "", "", ""],
    queryFn: () => apiGet<Product[]>("/products"),
  });
  const featured = (data ?? []).slice(0, 4);

  return (
    <div>
      {/* HERO */}
      <section className="dot-grid relative overflow-hidden">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 pb-16 pt-12 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:pt-20">
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            <span className="inline-flex items-center gap-2 rounded-full border-2 border-indigo-200 bg-white px-3 py-1 text-xs font-bold uppercase tracking-[0.15em] text-indigo-700">
              <Cpu className="h-3.5 w-3.5" /> Edukasi Robotik 5-18 Tahun
            </span>
            <h1 className="mt-5 text-4xl font-extrabold leading-[1.08] tracking-tight text-slate-900 sm:text-5xl lg:text-6xl" data-testid="hero-title">
              Rakit, Program, dan <span className="relative whitespace-nowrap text-indigo-600">Hidupkan<svg className="absolute -bottom-2 left-0 h-3 w-full" viewBox="0 0 200 12" preserveAspectRatio="none"><path d="M2 9 Q 50 1 100 7 T 198 4" stroke="#F97316" strokeWidth="4" fill="none" strokeLinecap="round" /></svg></span>{" "}
              Robot Pertamamu!
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-slate-600">
              Ebook bergambar dan video tutorial robotik yang seru, disusun oleh guru berpengalaman. Belajar dari rumah,
              belajar langsung 1:1 bersama guru di kelas privat.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                to="/katalog"
                data-testid="hero-catalog-button"
                className={cn(buttonVariants({ size: "lg" }), "h-12 rounded-full px-7 text-base shadow-[0_6px_0_0_#3730A3] transition-transform active:translate-y-1 active:shadow-none")}
              >
                Jelajahi Materi
              </Link>
              <Link
                to="/sign-up"
                data-testid="hero-signup-button"
                className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-12 rounded-full border-2 border-slate-900 px-7 text-base")}
              >
                Daftar sebagai Siswa
              </Link>
            </div>
            <div className="mt-10 flex flex-wrap gap-6 text-sm">
              {[
                ["8+", "Materi siap pakai"],
                ["3", "Jenjang usia"],
                ["1:1", "Kelas privat live"],
              ].map(([n, l]) => (
                <div key={l}>
                  <p className="text-2xl font-extrabold text-slate-900">{n}</p>
                  <p className="text-slate-500">{l}</p>
                </div>
              ))}
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.6, delay: 0.1 }}
            className="relative"
          >
            <div className="absolute -right-6 -top-6 h-40 w-40 rounded-full bg-orange-300/60 blur-2xl" />
            <div className="absolute -bottom-8 -left-8 h-48 w-48 rounded-full bg-cyan-300/50 blur-2xl" />
            <div className="relative rotate-2 overflow-hidden rounded-[2rem] border-4 border-slate-900 bg-white shadow-[10px_10px_0_0_#0F172A]">
              <img src={HERO_IMG} alt="Anak-anak belajar merakit robot" className="aspect-[4/3] w-full object-cover" />
            </div>
            <div className="animate-float absolute -left-4 bottom-8 flex items-center gap-2 rounded-2xl border-2 border-slate-900 bg-yellow-300 px-4 py-2 text-sm font-bold shadow-[4px_4px_0_0_#0F172A]">
              <PlayCircle className="h-5 w-5" /> Video seru!
            </div>
            <div className="animate-float-slow absolute -right-2 top-10 flex items-center gap-2 rounded-2xl border-2 border-slate-900 bg-white px-4 py-2 text-sm font-bold shadow-[4px_4px_0_0_#0F172A]">
              <BookOpen className="h-5 w-5 text-orange-500" /> Ebook bergambar
            </div>
          </motion.div>
        </div>
      </section>

      {/* AGE TRACKS */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <p className="text-xs font-semibold uppercase tracking-[0.15em] text-orange-600">Jalur Belajar</p>
        <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl lg:text-4xl">Sesuai usia, sesuai kemampuan</h2>
        <div className="mt-8 grid gap-5 md:grid-cols-3">
          {AGE_TRACKS.map((t) => (
            <Link
              key={t.age}
              to={`/katalog?age=${t.age}`}
              data-testid={`age-track-${t.age}`}
              className={cn(
                "group rounded-3xl border-2 border-slate-900 bg-white p-6 shadow-[6px_6px_0_0_#0F172A] transition-transform duration-200 hover:-translate-y-1",
                t.rot,
              )}
            >
              <span className={cn("inline-block rounded-xl px-3 py-1 text-sm font-extrabold text-slate-900", t.color)}>Usia {t.age}</span>
              <h3 className="mt-4 text-xl font-bold text-slate-900">{t.title}</h3>
              <p className="mt-2 text-slate-600">{t.text}</p>
              <p className="mt-4 text-sm font-semibold text-indigo-600 group-hover:underline">Lihat materi →</p>
            </Link>
          ))}
        </div>
      </section>

      {/* FEATURED */}
      <section className="bg-indigo-600 py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.15em] text-indigo-200">Materi Pilihan</p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-4xl">Mulai dari sini</h2>
            </div>
            <Link to="/katalog" className="rounded-full bg-white px-5 py-2.5 text-sm font-bold text-indigo-700 hover:bg-indigo-50" data-testid="featured-see-all">
              Lihat semua materi
            </Link>
          </div>
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4" data-testid="featured-products">
            {isLoading &&
              [0, 1, 2, 3].map((i) => <div key={i} className="h-80 animate-pulse rounded-3xl bg-indigo-500" />)}
            {isError && <p className="text-indigo-100">Materi belum dapat dimuat saat ini.</p>}
            {featured.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </div>
      </section>

      {/* ACCESS LEVELS */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.4fr]">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.15em] text-orange-600">Untuk Semua</p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl lg:text-4xl">Satu platform, empat jalur akses</h2>
            <p className="mt-4 text-slate-600">
              Pendaftar baru otomatis menjadi Siswa. Guru ditetapkan oleh Admin agar setiap materi dan kelas
              terjaga kualitasnya.
            </p>
            <Link to="/kelas" className={cn(buttonVariants({ variant: "outline" }), "mt-6 rounded-full border-2")} data-testid="access-classes-link">
              <MessagesSquare className="mr-2 h-4 w-4" /> Lihat Kelas Privat
            </Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {ACCESS.map((a) => (
              <div key={a.title} className="rounded-3xl border-2 border-slate-200 bg-white p-5" data-testid={`access-card-${a.title.toLowerCase()}`}>
                <span className={cn("inline-flex h-11 w-11 items-center justify-center rounded-2xl", a.tone)}>
                  <a.icon className="h-5 w-5" />
                </span>
                <h3 className="mt-3 text-lg font-bold text-slate-900">{a.title}</h3>
                <p className="mt-1 text-sm text-slate-600">{a.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-7xl px-4 pb-20 sm:px-6">
        <div className="relative overflow-hidden rounded-[2rem] bg-orange-500 p-8 sm:p-12">
          <div className="absolute -right-10 -top-10 h-56 w-56 rounded-full bg-yellow-300/50" />
          <div className="relative max-w-2xl">
            <h2 className="text-3xl font-extrabold text-white sm:text-4xl">Siap jadi insinyur robot cilik?</h2>
            <p className="mt-3 text-orange-50">Daftar gratis dan langsung akses materi gratis pilihan hari ini.</p>
            <Link to="/sign-up" className="mt-6 inline-block rounded-full bg-slate-900 px-7 py-3 font-bold text-white transition-transform hover:-translate-y-0.5" data-testid="cta-signup-button">
              Daftar Sekarang
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
