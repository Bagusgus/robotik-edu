import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import ClassList from "@/components/ClassList";
import AdminClassStats from "@/components/AdminClassStats";
import ProductManager from "@/components/ProductManager";
import { useMe } from "@/hooks/useMe";
import { SavedPrograms, StudentProgressList } from "@/components/StudioSections";
import { apiGet } from "@/lib/api";
import type { Classroom } from "@/lib/types";

export default function TeacherStudio() {
  const { me } = useMe();
  const isAdmin = me?.role === "admin";
  const { data } = useQuery({ queryKey: ["classes"], queryFn: () => apiGet<Classroom[]>("/classes"), enabled: !!me && !isAdmin });
  const upcoming = useMemo(
    () => (data ?? []).filter((c) => c.status === "scheduled" || c.status === "active").sort((a, b) => (a.scheduled_at || "9").localeCompare(b.scheduled_at || "9")),
    [data],
  );
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-10 sm:px-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.15em] text-amber-600">Studio Teacher</p>
        <h1 className="mt-1 text-3xl font-extrabold text-slate-900 sm:text-4xl" data-testid="teacher-title">
          {isAdmin ? "Aktivitas Teacher & Student" : `Halo, ${me?.name || "Teacher"}!`}
        </h1>
        <p className="mt-1 text-slate-600">
          {isAdmin ? "Jumlah kelas yang dibuat dan aktif per Teacher, serta riwayat setiap Student." : "Jadwal mengajar mendatang dan semua materi yang Anda buat."}
        </p>
      </div>
      {isAdmin ? (
        <AdminClassStats show={["teachers", "students"]} />
      ) : (
        <section>
          <h2 className="mb-3 text-xl font-bold">Jadwal Mengajar Mendatang</h2>
          <ClassList classes={upcoming} viewer="teacher" empty="Belum ada jadwal. Kelas muncul saat Student membeli/ikut kelas 1 Mentor 4 Murid Anda." />
        </section>
      )}
      <StudentProgressList />
      <ProductManager heading={isAdmin ? "Semua Materi" : "Materi Saya"} />
      {!isAdmin && <SavedPrograms />}
    </div>
  );
}
