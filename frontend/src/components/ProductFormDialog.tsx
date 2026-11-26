import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiPost, apiPut, errorMessage } from "@/lib/api";
import type { AgeGroup, ProductFull, ProductIn, ProductType } from "@/lib/types";
import { AGE_LABEL, TYPE_LABEL } from "@/lib/format";

const EMPTY: ProductIn = {
  title: "",
  description: "",
  type: "ebook",
  age_group: "9-13",
  price: 0,
  cover_url: "",
  content_url: "",
  published: true,
};

function toInput(p: ProductFull): ProductIn {
  const { title, description, type, age_group, price, cover_url, content_url, published } = p;
  return { title, description, type, age_group, price, cover_url, content_url, published };
}

export default function ProductFormDialog({
  open,
  onOpenChange,
  initial,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  initial: ProductFull | null;
}) {
  // Parent remounts this via `key` when the edited product changes.
  const [form, setForm] = useState<ProductIn>(initial ? toInput(initial) : EMPTY);
  const qc = useQueryClient();
  const set = <K extends keyof ProductIn>(k: K, v: ProductIn[K]) => setForm((f) => ({ ...f, [k]: v }));

  const save = useMutation({
    mutationFn: () =>
      initial ? apiPut<ProductFull>(`/products/${initial.id}`, form) : apiPost<ProductFull>("/products", form),
    onSuccess: () => {
      toast.success(initial ? "Materi diperbarui" : "Materi berhasil dibagikan!");
      qc.invalidateQueries({ queryKey: ["products"] });
      qc.invalidateQueries({ queryKey: ["products-mine"] });
      qc.invalidateQueries({ queryKey: ["library"] });
      onOpenChange(false);
    },
    onError: (e) => toast.error(errorMessage(e, "Gagal menyimpan materi")),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl" data-testid="product-form-dialog">
        <DialogHeader>
          <DialogTitle>{initial ? "Edit Materi" : "Bagikan Materi Baru"}</DialogTitle>
          <DialogDescription>Isi detail ebook atau video tutorial. Harga 0 berarti materi gratis untuk siswa.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="pf-title">Judul</Label>
            <Input id="pf-title" data-testid="product-form-title" value={form.title} onChange={(e) => set("title", e.target.value)} required minLength={3} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="pf-desc">Deskripsi</Label>
            <Textarea id="pf-desc" data-testid="product-form-description" value={form.description} onChange={(e) => set("description", e.target.value)} required minLength={10} rows={4} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label>Jenis</Label>
              <Select value={form.type} onValueChange={(v: string) => set("type", v as ProductType)}>
                <SelectTrigger data-testid="product-form-type" className="w-full">
                  <SelectValue>{(v) => TYPE_LABEL[v as ProductType]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ebook">Ebook</SelectItem>
                  <SelectItem value="video">Video Tutorial</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>Kelompok Usia</Label>
              <Select value={form.age_group} onValueChange={(v: string) => set("age_group", v as AgeGroup)}>
                <SelectTrigger data-testid="product-form-age" className="w-full">
                  <SelectValue>{(v) => AGE_LABEL[v as AgeGroup]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="5-8">{AGE_LABEL["5-8"]}</SelectItem>
                  <SelectItem value="9-13">{AGE_LABEL["9-13"]}</SelectItem>
                  <SelectItem value="14-18">{AGE_LABEL["14-18"]}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="pf-price">Harga (Rp)</Label>
            <Input id="pf-price" data-testid="product-form-price" type="number" min={0} step={1000} value={form.price} onChange={(e) => set("price", Number(e.target.value))} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="pf-cover">URL Gambar Sampul</Label>
            <Input id="pf-cover" data-testid="product-form-cover" type="url" placeholder="https://..." value={form.cover_url} onChange={(e) => set("cover_url", e.target.value)} required />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="pf-content">{form.type === "ebook" ? "URL File Ebook (PDF)" : "URL Video (YouTube / MP4)"}</Label>
            <Input id="pf-content" data-testid="product-form-content" type="url" placeholder="https://..." value={form.content_url} onChange={(e) => set("content_url", e.target.value)} required />
          </div>
          <label className="flex items-center gap-2 text-sm font-medium">
            <Checkbox checked={form.published} onCheckedChange={(v) => set("published", !!v)} data-testid="product-form-published" />
            Tampilkan di katalog (terbit)
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} data-testid="product-form-cancel">
              Batal
            </Button>
            <Button type="submit" disabled={save.isPending} data-testid="product-form-submit">
              {save.isPending ? "Menyimpan..." : "Simpan Materi"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
