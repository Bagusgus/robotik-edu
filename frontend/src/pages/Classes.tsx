import { useState } from "react";
import { CriteriaPlanner, SlotPicker, ensurePlan } from "@/components/ClassPlanning";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarPlus, Check, Eye, Radio, UsersRound, Video, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useMe } from "@/hooks/useMe";
import { apiGet, apiPost, apiPut, errorMessage } from "@/lib/api";
import { MAX_STUDENTS, type ClassStatus, type Classroom, type Person } from "@/lib/types";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export const STATUS_LABEL: Record<ClassStatus, string> = {
  requested: "Menunggu persetujuan guru",
  scheduled: "Terjadwal",
  active: "Sedang berlangsung",
  ended: "Selesai",
  declined: "Ditolak",
};
export const STATUS_STYLE: Record<ClassStatus, string> = {
  requested: "bg-amber-100 text-amber-800",
  scheduled: "bg-sky-100 text-sky-800",
  active: "bg-emerald-500 text-white",
  ended: "bg-slate-200 text-slate-700",
  declined: "bg-rose-100 text-rose-700",
};

function PersonSelect({ role, value, onChange, testid }: { role: "guru" | "siswa"; value: string; onChange: (v: string) => void; testid: string }) {
  const { data } = useQuery({ queryKey: ["directory", role], queryFn: () => apiGet<Person[]>(`/directory?role=${role}`) });
  const label = (id: string) => data?.find((p) => p.user_id === id)?.name ?? `Pilih ${role === "guru" ? "guru" : "siswa"}`;
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-full" data-testid={testid}>
        <SelectValue>{(v) => label(v as string)}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {data?.length === 0 && <p className="p-2 text-sm text-slate-500">Belum ada {role}.</p>}
        {data?.map((p) => (
          <SelectItem key={p.user_id} value={p.user_id}>
            {p.name}
            {p.email ? ` · ${p.email}` : ""}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Picks 1-4 murid for a "1 Mentor 4 Murid" room. */
export function StudentsPicker({ value, onChange, testid }: { value: string[]; onChange: (v: string[]) => void; testid: string }) {
  const { data } = useQuery({ queryKey: ["directory", "siswa"], queryFn: () => apiGet<Person[]>("/directory?role=siswa") });
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : value.length >= MAX_STUDENTS ? value : [...value, id]);
  return (
    <div className="grid gap-1.5" data-testid={testid}>
      <p className="text-xs font-semibold text-slate-500" data-testid={`${testid}-count`}>{value.length}/{MAX_STUDENTS} murid dipilih</p>
      <div className="max-h-44 space-y-1 overflow-y-auto rounded-2xl border-2 border-slate-200 p-2">
        {data?.length === 0 && <p className="p-2 text-sm text-slate-500">Belum ada murid.</p>}
        {data?.map((p) => {
          const on = value.includes(p.user_id);
          const full = !on && value.length >= MAX_STUDENTS;
          return (
            <label key={p.user_id} className={cn("flex cursor-pointer items-center gap-2 rounded-xl px-2 py-1.5 text-sm transition-colors", on ? "bg-indigo-50 font-semibold text-indigo-900" : "hover:bg-slate-50", full && "cursor-not-allowed opacity-50")}>
              <input type="checkbox" checked={on} disabled={full} onChange={() => toggle(p.user_id)} className="h-4 w-4 accent-indigo-600" data-testid={`${testid}-option-${p.user_id}`} />
              {p.name}{p.email ? <span className="text-xs text-slate-500">· {p.email}</span> : null}
            </label>
          );
        })}
      </div>
    </div>
  );
}

function RosterDialog({ c, onOpenChange }: { c: Classroom; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const [ids, setIds] = useState<string[]>(c.student_ids?.length ? c.student_ids : [c.student_id].filter(Boolean));
  const save = useMutation({
    mutationFn: () => apiPut<Classroom>(`/classes/${c.id}/students`, { student_ids: ids }),
    onSuccess: () => {
      toast.success("Daftar murid disimpan");
      qc.invalidateQueries({ queryKey: ["classes"] });
      qc.invalidateQueries({ queryKey: ["class", c.id] });
      onOpenChange(false);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" data-testid="class-roster-dialog">
        <DialogHeader>
          <DialogTitle>Murid di "{c.title}"</DialogTitle>
          <DialogDescription>1 Mentor dengan maksimal {MAX_STUDENTS} murid dalam satu kelas.</DialogDescription>
        </DialogHeader>
        <StudentsPicker value={ids} onChange={setIds} testid="class-roster-picker" />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
          <Button disabled={!ids.length || save.isPending} onClick={() => save.mutate()} data-testid="class-roster-save">Simpan</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CreateDialog({ open, onOpenChange, role }: { open: boolean; onOpenChange: (v: boolean) => void; role: string }) {
  const qc = useQueryClient();
  const [title, setTitle] = useState("Kelas Robotik 1 Mentor 4 Murid");
  const [when, setWhen] = useState("");
  const [note, setNote] = useState("");
  const [teacher, setTeacher] = useState("");
  const [students, setStudents] = useState<string[]>([]);
  const [meetings, setMeetings] = useState(4);
  const [duration, setDuration] = useState(60);
  const [plan, setPlan] = useState<string[][]>([]);
  const create = useMutation({
    mutationFn: () =>
      apiPost<Classroom>("/classes", {
        title, note, scheduled_at: when, meetings_total: meetings, duration_min: duration,
        meeting_criteria: ensurePlan(meetings, plan).map((r) => r.map((x) => x.trim()).filter(Boolean)),
        teacher_id: teacher || undefined, student_ids: students,
      }),
    onSuccess: () => {
      toast.success(role === "siswa" ? "Permintaan kelas dikirim ke guru" : "Kelas dijadwalkan");
      qc.invalidateQueries({ queryKey: ["classes"] });
      onOpenChange(false);
    },
    onError: (e) => toast.error(errorMessage(e, "Gagal membuat kelas")),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl" data-testid="class-create-dialog">
        <DialogHeader>
          <DialogTitle>{role === "siswa" ? "Pesan Kelas 1 Mentor 4 Murid" : "Jadwalkan Kelas 1 Mentor 4 Murid"}</DialogTitle>
          <DialogDescription>Satu kelas berisi 1 Mentor dan maksimal 4 Murid, dengan suara (broadcast & bicara private), angkat tangan, chat, dan Coding Studio bersama — untuk Coding Animation maupun Coding Robotik.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
          <div className="grid gap-1.5">
            <Label htmlFor="cl-title">Judul / Topik</Label>
            <Input id="cl-title" value={title} onChange={(e) => setTitle(e.target.value)} required minLength={3} data-testid="class-form-title" />
          </div>
          {role !== "guru" && (
            <div className="grid gap-1.5">
              <Label>Mentor</Label>
              <PersonSelect role="guru" value={teacher} onChange={setTeacher} testid="class-form-teacher" />
            </div>
          )}
          {role !== "siswa" && (
            <div className="grid gap-1.5">
              <Label>Murid (maks. {MAX_STUDENTS})</Label>
              <StudentsPicker value={students} onChange={setStudents} testid="class-form-students" />
            </div>
          )}
          <div className="grid gap-1.5">
            <Label>Jadwal pertemuan pertama</Label>
            <SlotPicker value={when} onChange={setWhen} duration={duration} testid="class-form-slot" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5"><Label>Jumlah pertemuan</Label><Input type="number" min={1} max={100} value={meetings} onChange={(e) => setMeetings(Math.max(1, Number(e.target.value)))} data-testid="class-form-meetings" /></div>
            <div className="grid gap-1.5"><Label>Durasi (menit)</Label><Input type="number" min={5} max={480} value={duration} onChange={(e) => setDuration(Math.max(5, Number(e.target.value)))} data-testid="class-form-duration" /></div>
          </div>
          {role !== "siswa" && (
            <div className="grid gap-1.5"><Label>Indeks penilaian per pertemuan</Label><CriteriaPlanner meetings={meetings} plan={plan} onChange={setPlan} /></div>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="cl-note">Catatan (opsional)</Label>
            <Textarea id="cl-note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} data-testid="class-form-note" />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
            <Button type="submit" disabled={create.isPending || !when || (role !== "siswa" && !students.length)} data-testid="class-form-submit">
              {role === "siswa" ? "Kirim Permintaan" : "Jadwalkan"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function Classes() {
  const { me } = useMe();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [roster, setRoster] = useState<Classroom | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ["classes"], queryFn: () => apiGet<Classroom[]>("/classes"), refetchInterval: 10000 });
  const act = useMutation({
    mutationFn: ({ id, action }: { id: string; action: string }) => apiPost<Classroom>(`/classes/${id}/${action}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["classes"] }),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const role = me?.role ?? "siswa";
  const order: ClassStatus[] = ["active", "requested", "scheduled", "ended", "declined"];
  const list = [...(data ?? [])].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.15em] text-indigo-600">
            {role === "admin" ? "Pemantauan Admin" : "1 Mentor · maksimal 4 Murid"}
          </p>
          <h1 className="mt-1 text-3xl font-extrabold text-slate-900 sm:text-4xl" data-testid="classes-title">1 Mentor 4 Murid</h1>
          <p className="mt-1 text-slate-600">Suara langsung (broadcast & bicara private), angkat tangan, chat, dan Coding Studio bersama — mentor memantau aktivitas semua murid.</p>
        </div>
        <Button onClick={() => setOpen(true)} className="rounded-full bg-orange-500 hover:bg-orange-600" data-testid="class-create-button">
          <CalendarPlus className="mr-1 h-4 w-4" /> {role === "siswa" ? "Pesan Kelas" : "Jadwalkan Kelas"}
        </Button>
      </div>

      <div className="mt-8 grid gap-4 md:grid-cols-2" data-testid="classes-list">
        {isLoading && [0, 1].map((i) => <div key={i} className="h-40 animate-pulse rounded-3xl bg-slate-200" />)}
        {data?.length === 0 && (
          <p className="rounded-3xl bg-white p-8 text-center text-slate-500 md:col-span-2" data-testid="classes-empty">Belum ada kelas.</p>
        )}
        {list.map((c) => {
          const isTeacher = me?.user_id === c.teacher_id;
          const participant = isTeacher || (c.student_ids?.length ? c.student_ids.includes(me?.user_id ?? "") : me?.user_id === c.student_id);
          return (
            <div
              key={c.id}
              className={cn("rounded-3xl border-2 bg-white p-5", c.status === "active" ? "border-emerald-500 shadow-[6px_6px_0_0_#10B981]" : "border-slate-200")}
              data-testid={`class-card-${c.id}`}
            >
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-lg font-bold text-slate-900">{c.title}</h3>
                <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold", STATUS_STYLE[c.status])} data-testid="class-status">
                  {c.status === "active" && <Radio className="h-3 w-3 animate-pulse" />}
                  {STATUS_LABEL[c.status]}
                </span>
              </div>
              <p className="mt-2 text-sm text-slate-600">
                Mentor: <b>{c.teacher_name}</b>
              </p>
              <p className="text-sm text-slate-600" data-testid={`class-roster-${c.id}`}>
                Murid ({c.students?.length ?? 1}/{MAX_STUDENTS}): <b>{c.students?.length ? c.students.map((s) => s.name).join(", ") : c.student_name}</b>
              </p>
              <p className="text-sm text-slate-500">Jadwal: {formatDate(c.scheduled_at)}</p>
              {c.note && <p className="mt-1 text-sm italic text-slate-500">"{c.note}"</p>}
              <div className="mt-4 flex flex-wrap gap-2">
                {c.status === "requested" && (isTeacher || role === "admin") && (
                  <>
                    <Button size="sm" className="rounded-full" onClick={() => act.mutate({ id: c.id, action: "accept" })} data-testid={`class-accept-${c.id}`}>
                      <Check className="mr-1 h-4 w-4" /> Terima
                    </Button>
                    <Button size="sm" variant="outline" className="rounded-full" onClick={() => act.mutate({ id: c.id, action: "decline" })} data-testid={`class-decline-${c.id}`}>
                      <X className="mr-1 h-4 w-4" /> Tolak
                    </Button>
                  </>
                )}
                {(isTeacher || role === "admin") && c.status !== "ended" && c.status !== "declined" && (
                  <Button size="sm" variant="outline" className="rounded-full" onClick={() => setRoster(c)} data-testid={`class-roster-edit-${c.id}`}>
                    <UsersRound className="mr-1 h-4 w-4" /> Kelola Murid
                  </Button>
                )}
                {participant && (c.status === "scheduled" || c.status === "active") && (
                  <Link to={`/kelas/${c.id}`} className={cn(buttonVariants({ size: "sm" }), "rounded-full bg-emerald-600 hover:bg-emerald-700")} data-testid={`class-enter-${c.id}`}>
                    <Video className="mr-1 h-4 w-4" /> {c.status === "active" ? "Masuk Kelas" : isTeacher ? "Buka & Mulai" : "Masuk Ruang Tunggu"}
                  </Link>
                )}
                {(role === "admin" || (participant && c.status === "ended")) && (
                  <Link to={`/kelas/${c.id}`} className={cn(buttonVariants({ size: "sm", variant: "outline" }), "rounded-full")} data-testid={`class-monitor-${c.id}`}>
                    <Eye className="mr-1 h-4 w-4" /> {role === "admin" && c.status === "active" ? "Pantau Langsung" : "Lihat Riwayat"}
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {open && <CreateDialog open={open} onOpenChange={setOpen} role={role} />}
      {roster && <RosterDialog c={roster} onOpenChange={(v) => !v && setRoster(null)} />}
    </div>
  );
}
