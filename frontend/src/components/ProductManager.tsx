import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import ProductFormDialog from "@/components/ProductFormDialog";
import { apiDelete, apiGet, errorMessage } from "@/lib/api";
import type { ProductFull } from "@/lib/types";
import { AGE_LABEL, TYPE_LABEL, rupiah } from "@/lib/format";

export function useMyProducts() {
  return useQuery({ queryKey: ["products-mine"], queryFn: () => apiGet<ProductFull[]>("/products/mine") });
}

export default function ProductManager({ heading }: { heading: string }) {
  const { data, isLoading, isError } = useMyProducts();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<ProductFull | null>(null);
  const [open, setOpen] = useState(false);

  const remove = useMutation({
    mutationFn: (id: string) => apiDelete<void>(`/products/${id}`),
    onSuccess: () => {
      toast.success("Materi dihapus");
      qc.invalidateQueries({ queryKey: ["products-mine"] });
      qc.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const openForm = (p: ProductFull | null) => {
    setEditing(p);
    setOpen(true);
  };

  return (
    <section className="rounded-3xl border-2 border-slate-200 bg-white p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-slate-900">{heading}</h2>
        <Button onClick={() => openForm(null)} className="rounded-full bg-orange-500 hover:bg-orange-600" data-testid="product-add-button">
          <Plus className="mr-1 h-4 w-4" /> Tambah Materi
        </Button>
      </div>
      {isLoading ? (
        <div className="h-32 animate-pulse rounded-xl bg-slate-100" />
      ) : isError ? (
        <p className="text-sm text-slate-500" data-testid="product-manager-error">Gagal memuat materi.</p>
      ) : !data || data.length === 0 ? (
        <p className="rounded-2xl bg-indigo-50 p-6 text-center text-sm text-indigo-800" data-testid="product-manager-empty">
          Belum ada materi. Klik "Tambah Materi" untuk membagikan ebook atau video pertama Anda.
        </p>
      ) : (
        <Table data-testid="product-manager-table">
          <TableHeader>
            <TableRow>
              <TableHead>Materi</TableHead>
              <TableHead>Jenis</TableHead>
              <TableHead>Usia</TableHead>
              <TableHead>Harga</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((p) => (
              <TableRow key={p.id} data-testid={`product-row-${p.id}`}>
                <TableCell className="max-w-xs">
                  <div className="flex items-center gap-3">
                    <img src={p.cover_url} alt="" className="h-10 w-14 rounded-lg object-cover" />
                    <div>
                      <p className="line-clamp-1 font-semibold">{p.title}</p>
                      <p className="text-xs text-slate-500">{p.teacher_name}</p>
                    </div>
                  </div>
                </TableCell>
                <TableCell>{TYPE_LABEL[p.type]}</TableCell>
                <TableCell className="text-xs">{AGE_LABEL[p.age_group]}</TableCell>
                <TableCell className="font-semibold">{rupiah(p.price)}</TableCell>
                <TableCell>
                  <Badge variant={p.published ? "default" : "outline"}>{p.published ? "Terbit" : "Draf"}</Badge>
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-1">
                    <Button size="icon-sm" variant="ghost" onClick={() => openForm(p)} data-testid={`product-edit-${p.id}`} aria-label="Edit">
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="text-rose-600 hover:bg-rose-50"
                      onClick={() => {
                        if (window.confirm(`Hapus materi "${p.title}"?`)) remove.mutate(p.id);
                      }}
                      data-testid={`product-delete-${p.id}`}
                      aria-label="Hapus"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {open && <ProductFormDialog key={editing?.id ?? "new"} open={open} onOpenChange={setOpen} initial={editing} />}
    </section>
  );
}
