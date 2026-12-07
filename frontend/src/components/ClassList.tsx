import { SlotPicker } from "@/components/ClassPlanning";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarPlus, MessageCircle, Video } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button, buttonVariants } from "@/components/ui/button";
import { apiPatch, errorMessage } from "@/lib/api";
import type { Classroom } from "@/lib/types";
import { formatDate } from "@/lib/format";
import { STATUS_LABEL, STATUS_STYLE } from "@/pages/Classes";
import { cn } from "@/lib/utils";

const gcal = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export function googleCalendarUrl(c: Classroom) {
  const start = new Date(c.scheduled_at);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  const q = new URLSearchParams({
    action: "TEMPLATE",
    text: `RoboEdu: ${c.title}`,
    dates: `${gcal(start.toISOString())}/${gcal(end.toISOString())}`,
    details: `Kelas privat 1:1 dengan ${c.student_name}. Buka: ${window.location.origin}/kelas/${c.id}`,
  });
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

function ScheduleEditor({ c }: { c: Classroom }) {
  const qc = useQueryClient();
  const [when, setWhen] = useState("");
  const save = useMutation({
    mutationFn: () => apiPatch(`/classes/${c.id}/schedule`, { scheduled_at: when }),
    onSuccess: () => {
      toast.success("Jadwal disimpan");
      qc.invalidateQueries({ queryKey: ["classes"] });
      qc.invalidateQueries({ queryKey: ["availability"] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div className="grid gap-2">
      <SlotPicker value={when} onChange={setWhen} duration={c.duration_min || 60} exclude={c.id} testid={`schedule-${c.id}`} />
      <Button size="sm" disabled={!when || save.isPending} onClick={() => save.mutate()} data-testid={`schedule-save-${c.id}`}>
        Simpan jadwal
      </Button>
    </div>
  );
}

export default function ClassList({ classes, viewer, empty }: { classes: Classroom[]; viewer: "student" | "teacher"; empty: string }) {
  if (!classes.length) return <p className="rounded-2xl bg-white p-6 text-center text-sm text-slate-500">{empty}</p>;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {classes.map((c) => (
        <div key={c.id} className={cn("rounded-2xl border-2 bg-white p-4", c.status === "active" ? "border-emerald-500" : "border-slate-200")} data-testid={`class-item-${c.id}`}>
          <div className="flex items-start justify-between gap-2">
            <p className="font-bold text-slate-900">{c.title}</p>
            <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold", STATUS_STYLE[c.status])}>{STATUS_LABEL[c.status]}</span>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            {viewer === "student" ? `Teacher: ${c.teacher_name}` : `Student: ${c.student_name}`} · {c.scheduled_at ? formatDate(c.scheduled_at) : "Belum dijadwalkan"}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {(c.status === "active" || c.status === "scheduled") && (
              <Link to={`/kelas/${c.id}`} className={cn(buttonVariants({ size: "sm" }), "rounded-full bg-emerald-600 hover:bg-emerald-700")} data-testid={`class-item-enter-${c.id}`}>
                <Video className="mr-1 h-4 w-4" /> {c.status === "active" ? "Masuk Kelas" : "Buka Kelas"}
              </Link>
            )}
            {c.status === "active" && (
              <Link to={`/kelas/${c.id}?chat=1`} className={cn(buttonVariants({ size: "sm", variant: "outline" }), "rounded-full")} data-testid={`class-item-chat-${c.id}`}>
                <MessageCircle className="mr-1 h-4 w-4" /> Chat {viewer === "student" ? "Teacher" : "Student"}
              </Link>
            )}
            {viewer === "teacher" && c.status === "scheduled" && c.scheduled_at && (
              <a href={googleCalendarUrl(c)} target="_blank" rel="noreferrer" className={cn(buttonVariants({ size: "sm", variant: "outline" }), "rounded-full")} data-testid={`class-item-gcal-${c.id}`}>
                <CalendarPlus className="mr-1 h-4 w-4" /> Tambah ke Google Calendar
              </a>
            )}
          </div>
          {viewer === "teacher" && c.status === "scheduled" && <div className="mt-3"><ScheduleEditor c={c} /></div>}
        </div>
      ))}
    </div>
  );
}
