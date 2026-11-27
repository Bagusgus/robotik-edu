import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Cake, MapPin, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import ClassList from "@/components/ClassList";
import { useMe } from "@/hooks/useMe";
import { apiGet, apiPut, errorMessage } from "@/lib/api";
import type { Classroom, Me } from "@/lib/types";
import { ROLE_BADGE, ROLE_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";

function EditProfile({ me, onClose }: { me: Me; onClose: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(me.name);
  const [age, setAge] = useState(me.age ? String(me.age) : "");
  const [region, setRegion] = useState(me.region);
  const save = useMutation({
    mutationFn: () => apiPut<Me>("/me/profile", { name, age: age ? Number(age) : null, region }),
    onSuccess: () => {
      toast.success("Profil diperbarui");
      qc.invalidateQueries({ queryKey: ["me"] });
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e, "Gagal menyimpan profil")),
  });
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent data-testid="profile-edit-dialog">
        <DialogHeader><DialogTitle>Edit Profil</DialogTitle></DialogHeader>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <div className="grid gap-1.5"><Label htmlFor="pr-name">Nama</Label><Input id="pr-name" value={name} onChange={(e) => setName(e.target.value)} required data-testid="profile-name-input" /></div>
          <div className="grid gap-1.5"><Label htmlFor="pr-age">Umur</Label><Input id="pr-age" type="number" min={3} max={120} value={age} onChange={(e) => setAge(e.target.value)} data-testid="profile-age-input" /></div>
          <div className="grid gap-1.5"><Label htmlFor="pr-region">Daerah Asal</Label><Input id="pr-region" value={region} onChange={(e) => setRegion(e.target.value)} placeholder="mis. Bandung, Jawa Barat" data-testid="profile-region-input" /></div>
          <DialogFooter><Button type="submit" disabled={save.isPending} data-testid="profile-save-button">Simpan</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function Profile() {
  const { me } = useMe();
  const [editing, setEditing] = useState(false);
  const { data } = useQuery({ queryKey: ["classes"], queryFn: () => apiGet<Classroom[]>("/classes"), enabled: !!me });
  if (!me) return null;
  const viewer = me.role === "guru" ? "teacher" : "student";
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="overflow-hidden rounded-[2rem] border-2 border-slate-200 bg-white">
        <div className="dot-grid h-40 bg-gradient-to-r from-indigo-500 via-sky-400 to-orange-400" />
        <div className="flex flex-wrap items-end gap-5 px-6 pb-6">
          <div className="-mt-14 flex h-28 w-28 items-center justify-center rounded-full border-4 border-white bg-indigo-600 text-5xl font-extrabold text-white shadow-lg" data-testid="profile-avatar">
            {(me.name || "?").slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1 pt-3">
            <h1 className="text-3xl font-extrabold text-slate-900" data-testid="profile-name">{me.name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-slate-600">
              <span className={cn("rounded-full border px-2.5 py-0.5 text-xs font-bold", ROLE_BADGE[me.role])}>{ROLE_LABEL[me.role]}</span>
              <span className="inline-flex items-center gap-1" data-testid="profile-age"><Cake className="h-4 w-4" /> {me.age ? `${me.age} tahun` : "Umur belum diisi"}</span>
              <span className="inline-flex items-center gap-1" data-testid="profile-region"><MapPin className="h-4 w-4" /> {me.region || "Daerah belum diisi"}</span>
              <span className="text-slate-400">{me.email}</span>
            </div>
          </div>
          <Button variant="outline" className="rounded-full" onClick={() => setEditing(true)} data-testid="profile-edit-button">
            <Pencil className="mr-1 h-4 w-4" /> Edit Profil
          </Button>
        </div>
      </div>
      <section className="mt-6">
        <h2 className="mb-3 text-xl font-bold">{viewer === "teacher" ? "Kelas yang Diajar" : "Kelas yang Diambil"}</h2>
        <ClassList classes={data ?? []} viewer={viewer} empty="Belum ada kelas." />
      </section>
      {editing && <EditProfile me={me} onClose={() => setEditing(false)} />}
    </div>
  );
}
