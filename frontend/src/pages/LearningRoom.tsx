import { useQuery } from "@tanstack/react-query";
import ClassList from "@/components/ClassList";
import AdminClassStats from "@/components/AdminClassStats";
import StudentDashboard from "@/pages/StudentDashboard";
import { useMe } from "@/hooks/useMe";
import { apiGet } from "@/lib/api";
import type { Classroom } from "@/lib/types";

export default function LearningRoom() {
  const { me } = useMe();
  const role = me?.role;
  const { data } = useQuery({ queryKey: ["classes"], queryFn: () => apiGet<Classroom[]>("/classes"), enabled: !!me && role !== "admin" });
  const list = data ?? [];
  if (role === "admin")
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <h1 className="mb-1 text-3xl font-extrabold" data-testid="learning-admin-title">Ruang Belajar — Pemantauan</h1>
        <p className="mb-6 text-slate-600">Jumlah kelas tiap Student dan Teacher, lengkap dengan riwayatnya.</p>
        <AdminClassStats show={["students", "teachers"]} />
      </div>
    );
  if (role === "guru")
    return (
      <div className="mx-auto max-w-7xl space-y-8 px-4 py-10 sm:px-6">
        <h1 className="text-3xl font-extrabold" data-testid="learning-teacher-title">Ruang Belajar Teacher</h1>
        <section>
          <h2 className="mb-3 text-xl font-bold">Kelas Aktif</h2>
          <ClassList classes={list.filter((c) => c.status === "active")} viewer="teacher" empty="Tidak ada kelas yang sedang berlangsung." />
        </section>
        <section>
          <h2 className="mb-3 text-xl font-bold">Kelas Dibuka (Terjadwal)</h2>
          <ClassList classes={list.filter((c) => c.status === "scheduled" || c.status === "requested")} viewer="teacher" empty="Belum ada kelas terjadwal." />
        </section>
      </div>
    );
  return (
    <div>
      <section className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
        <h2 className="mb-3 text-xl font-bold" data-testid="learning-classes-title">Kelas 1 Mentor 4 Murid Saya</h2>
        <ClassList classes={list.filter((c) => c.status !== "declined")} viewer="student" empty="Belum ada kelas. Beli atau ikuti kelas 1 Mentor 4 Murid di Katalog." />
      </section>
      <StudentDashboard />
    </div>
  );
}
