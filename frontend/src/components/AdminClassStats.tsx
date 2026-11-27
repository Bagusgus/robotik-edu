import { Fragment, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiGet } from "@/lib/api";
import type { ClassStats, PersonClassStats } from "@/lib/types";
import { formatDate } from "@/lib/format";
import { STATUS_LABEL } from "@/pages/Classes";

function Rows({ rows, kind }: { rows: PersonClassStats[]; kind: "students" | "teachers" }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Table data-testid={`admin-${kind}-table`}>
      <TableHeader>
        <TableRow>
          <TableHead>Nama</TableHead>
          <TableHead>{kind === "students" ? "Kelas diikuti" : "Kelas dibuka"}</TableHead>
          <TableHead>Aktif</TableHead>
          <TableHead>Terjadwal</TableHead>
          <TableHead className="text-right">Riwayat</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (
          <Fragment key={r.user_id}>
            <TableRow data-testid={`admin-${kind}-row-${r.user_id}`}>
              <TableCell>
                <p className="font-semibold">{r.name}</p>
                <p className="text-xs text-slate-500">{r.email}{r.region ? ` · ${r.region}` : ""}</p>
              </TableCell>
              <TableCell className="font-bold">{r.total}</TableCell>
              <TableCell>{r.active}</TableCell>
              <TableCell>{r.scheduled}</TableCell>
              <TableCell className="text-right">
                <button type="button" className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-600" onClick={() => setOpen(open === r.user_id ? null : r.user_id)} data-testid={`admin-history-toggle-${r.user_id}`}>
                  Lihat <ChevronDown className="h-4 w-4" />
                </button>
              </TableCell>
            </TableRow>
            {open === r.user_id && (
              <TableRow>
                <TableCell colSpan={5} className="bg-slate-50">
                  {r.classes.length === 0 ? (
                    <p className="text-sm text-slate-500">Belum ada kelas.</p>
                  ) : (
                    <ul className="space-y-1 text-sm">
                      {r.classes.map((c) => (
                        <li key={c.id} className="flex flex-wrap items-center gap-2">
                          <Link to={`/kelas/${c.id}`} className="font-semibold text-indigo-600 hover:underline">{c.title}</Link>
                          <span className="text-slate-500">· {kind === "students" ? `Teacher ${c.teacher_name}` : `Student ${c.student_name}`} · {STATUS_LABEL[c.status]} · {c.scheduled_at ? formatDate(c.scheduled_at) : "belum dijadwalkan"}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </TableCell>
              </TableRow>
            )}
          </Fragment>
        ))}
      </TableBody>
    </Table>
  );
}

export default function AdminClassStats({ show }: { show: ("students" | "teachers")[] }) {
  const { data, isLoading } = useQuery({ queryKey: ["class-stats"], queryFn: () => apiGet<ClassStats>("/admin/class-stats") });
  if (isLoading) return <div className="h-40 animate-pulse rounded-2xl bg-slate-200" />;
  return (
    <div className="space-y-6">
      {show.map((k) => (
        <section key={k} className="rounded-3xl border-2 border-slate-200 bg-white p-5">
          <h2 className="mb-3 text-xl font-bold">{k === "students" ? "Student" : "Teacher"}</h2>
          {data && data[k].length ? <Rows rows={data[k]} kind={k} /> : <p className="text-sm text-slate-500">Belum ada data.</p>}
        </section>
      ))}
    </div>
  );
}
