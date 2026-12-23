import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { apiGet } from "@/lib/api";
import type { Slot } from "@/lib/types";
import { cn } from "@/lib/utils";

const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

/** Picks a start time from slots that still have room (max 3 1 Mentor 4 Murid classes online at once). */
export function SlotPicker({ value, onChange, duration, exclude = "", testid = "slot" }: { value: string; onChange: (iso: string) => void; duration: number; exclude?: string; testid?: string }) {
  const [date, setDate] = useState(today);
  const { data, isLoading } = useQuery({
    queryKey: ["availability", date, duration, exclude],
    queryFn: () => apiGet<Slot[]>(`/classes/availability?date=${date}&tz=${new Date().getTimezoneOffset()}&duration=${duration}&exclude=${exclude}`),
    enabled: !!date,
  });
  return (
    <div className="grid gap-2" data-testid={`${testid}-picker`}>
      <Input type="date" value={date} min={today()} onChange={(e) => setDate(e.target.value)} className="h-9 w-44" data-testid={`${testid}-date`} />
      {isLoading ? <div className="h-16 animate-pulse rounded-xl bg-slate-100" /> : (
        <div className="grid max-h-44 grid-cols-4 gap-1.5 overflow-y-auto sm:grid-cols-6">
          {data?.map((s) => (
            <button key={s.start} type="button" disabled={!s.available} onClick={() => onChange(s.start)}
              className={cn("rounded-lg border-2 px-1 py-1 text-xs font-bold transition-colors", value === s.start ? "border-indigo-600 bg-indigo-600 text-white" : s.available ? "border-slate-200 hover:border-indigo-400" : "cursor-not-allowed border-slate-100 bg-slate-100 text-slate-400 line-through")}
              title={`${s.used}/3 kelas online`} data-testid={`${testid}-${s.label.replace(":", "")}`}>
              {s.label}<span className="block text-[9px] font-semibold opacity-70">{s.available ? `${3 - s.used} slot` : "penuh"}</span>
            </button>
          ))}
        </div>
      )}
      <p className="text-[11px] text-slate-500">Maksimal 3 kelas 1 Mentor 4 Murid online bersamaan. Slot abu-abu sudah penuh.</p>
    </div>
  );
}

export const ensurePlan = (n: number, plan: string[][], base: string[] = ["Pemahaman", "Praktik"]) =>
  Array.from({ length: Math.max(1, n) }, (_, i) => (plan[i]?.length ? plan[i] : [...(plan[i - 1] ?? base)]));

/** Assessment indices per meeting (each meeting ≥ 2, can differ). */
export function CriteriaPlanner({ meetings, plan, onChange }: { meetings: number; plan: string[][]; onChange: (p: string[][]) => void }) {
  const rows = ensurePlan(meetings, plan);
  const set = (i: number, row: string[]) => onChange(rows.map((r, j) => (j === i ? row : r)));
  return (
    <div className="grid max-h-72 gap-2 overflow-y-auto" data-testid="criteria-planner">
      {rows.map((row, i) => (
        <div key={i} className="rounded-xl border-2 border-slate-200 p-2" data-testid={`criteria-meeting-${i + 1}`}>
          <p className="mb-1 text-xs font-bold text-slate-600">Pertemuan {i + 1} <span className={cn("font-normal", row.filter((x) => x.trim()).length < 2 && "text-rose-600")}>· min. 2 indeks</span></p>
          <div className="flex flex-wrap gap-1.5">
            {row.map((c, k) => (
              <span key={k} className="flex items-center gap-0.5 rounded-full bg-indigo-50 pl-2">
                <input value={c} onChange={(e) => set(i, row.map((x, j) => (j === k ? e.target.value : x)))} className="w-24 bg-transparent text-xs font-semibold outline-none" data-testid={`criteria-${i + 1}-${k}`} />
                <button type="button" disabled={row.length <= 2} onClick={() => set(i, row.filter((_, j) => j !== k))} className="rounded-full p-1 text-slate-500 hover:text-rose-600 disabled:opacity-30" aria-label="Hapus indeks"><X className="h-3 w-3" /></button>
              </span>
            ))}
            <button type="button" onClick={() => set(i, [...row, `Indeks ${row.length + 1}`])} className="flex items-center gap-0.5 rounded-full border border-dashed border-indigo-300 px-2 text-xs font-bold text-indigo-600" data-testid={`criteria-add-${i + 1}`}><Plus className="h-3 w-3" /> Tambah</button>
          </div>
        </div>
      ))}
    </div>
  );
}
