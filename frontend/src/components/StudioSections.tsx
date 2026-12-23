import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Bot, Sparkles } from "lucide-react";
import { apiGet } from "@/lib/api";
import type { CodingProjectSummary, StudentProgress } from "@/lib/types";
import { formatDate } from "@/lib/format";

/** Programs saved from the Coding Studio or a 1 Mentor 4 Murid class. */
export function SavedPrograms() {
  const { data, isLoading } = useQuery({ queryKey: ["projects"], queryFn: () => apiGet<CodingProjectSummary[]>("/projects") });
  return (
    <section className="rounded-3xl border-2 border-slate-200 bg-white p-5" data-testid="saved-programs">
      <h2 className="mb-3 text-xl font-bold">Program Tersimpan</h2>
      {isLoading ? <div className="h-16 animate-pulse rounded-xl bg-slate-100" /> : !data?.length ? (
        <p className="text-sm text-slate-500" data-testid="saved-programs-empty">Belum ada program. Simpan dari Coding Studio atau 1 Mentor 4 Murid.</p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((p) => (
            <Link key={p.id} to={`/coding?project=${p.id}`} className="flex items-center gap-3 rounded-2xl border-2 border-slate-200 p-3 transition-colors hover:border-indigo-400" data-testid={`saved-program-${p.id}`}>
              {p.mode === "robot" || p.mode === "upload" ? <Bot className="h-6 w-6 text-emerald-600" /> : <Sparkles className="h-6 w-6 text-violet-600" />}
              <span className="min-w-0">
                <span className="block truncate font-semibold">{p.name}</span>
                <span className="text-xs text-slate-500">{p.class_id ? "Dari kelas · " : ""}{formatDate(p.updated_at)}</span>
              </span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

/** Teacher/Admin: students in 1 Mentor 4 Murid classes with meeting progress and grades. */
export function StudentProgressList() {
  const { data, isLoading } = useQuery({ queryKey: ["teacher-students"], queryFn: () => apiGet<StudentProgress[]>("/teacher/students") });
  return (
    <section className="rounded-3xl border-2 border-slate-200 bg-white p-5" data-testid="student-progress">
      <h2 className="mb-3 text-xl font-bold">Murid Kelas 1 Mentor 4 Murid</h2>
      {isLoading ? <div className="h-16 animate-pulse rounded-xl bg-slate-100" /> : !data?.length ? (
        <p className="text-sm text-slate-500" data-testid="student-progress-empty">Belum ada Student di kelas 1 Mentor 4 Murid.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs uppercase text-slate-500"><th className="py-2">Student</th><th>Kelas</th><th>Progres</th><th>Rata-rata</th><th>Nilai per pertemuan</th></tr></thead>
            <tbody>
              {data.map((r) => (
                <tr key={`${r.class_id}-${r.student_id}`} className="border-t" data-testid={`student-progress-row-${r.class_id}-${r.student_id}`}>
                  <td className="py-2 font-semibold">{r.student_name}</td>
                  <td><Link to={`/kelas/${r.class_id}`} className="text-indigo-600 hover:underline">{r.class_title}</Link></td>
                  <td>{r.meetings_done}/{r.meetings_total}</td>
                  <td className="font-bold">{r.average ?? "-"}</td>
                  <td className="text-xs text-slate-600">{r.sessions.map((s) => `P${s.no}: ${s.average ?? "-"}`).join(" · ") || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
