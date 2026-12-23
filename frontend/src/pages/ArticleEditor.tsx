import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import ImageExt from "@tiptap/extension-image";
import LinkExt from "@tiptap/extension-link";
import Youtube from "@tiptap/extension-youtube";
import TextAlign from "@tiptap/extension-text-align";
import Underline from "@tiptap/extension-underline";
import {
  AlignCenter, AlignLeft, AlignRight, ArrowLeft, Bold, Heading1, Heading2, Heading3, ImagePlus, Italic, Link2, List, ListOrdered, Minus, Quote, Redo2, Underline as UIcon, Undo2, Youtube as YtIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { apiPost, apiPut, errorMessage } from "@/lib/api";
import type { AgeGroup, Facility, ProductFull, ProductIn, ProductType, UploadOut } from "@/lib/types";
import { AGE_LABEL, FACILITY_LABEL } from "@/lib/format";
import { useMyProducts } from "@/components/ProductManager";
import { cn } from "@/lib/utils";
import { CriteriaPlanner, ensurePlan } from "@/components/ClassPlanning";

const MAX = 2 * 1024 * 1024;
export async function uploadImage(file: File): Promise<string> {
  if (file.size > MAX) throw new Error("Ukuran gambar maksimal 2 MB");
  const data_url = await new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = rej;
    r.readAsDataURL(file);
  });
  return (await apiPost<UploadOut>("/uploads", { data_url })).url;
}
export function pickImage(onUrl: (u: string) => void) {
  const i = document.createElement("input");
  i.type = "file";
  i.accept = "image/png,image/jpeg,image/gif,image/webp";
  i.onchange = () => {
    const f = i.files?.[0];
    if (f) uploadImage(f).then(onUrl).catch((e: unknown) => toast.error(e instanceof Error ? e.message : errorMessage(e, "Gagal mengunggah gambar")));
  };
  i.click();
}

const EMPTY: ProductIn = { stock: 0, meeting_criteria: [], title: "", description: "", type: "ebook", age_group: "9-13", price: 0, cover_url: "", content_url: "", published: true, preview_pages: [], abstract: "", body_html: "", facility: "animation", meetings: 4, duration_min: 60, criteria: [] };

function Tool({ on, active, children, label }: { on: () => void; active?: boolean; children: React.ReactNode; label: string }) {
  return (
    <button type="button" onClick={on} title={label} aria-label={label} data-testid={`editor-tool-${label.toLowerCase().replace(/\s+/g, "-")}`}
      className={cn("rounded-md p-1.5 text-slate-600 transition-colors hover:bg-slate-200", active && "bg-slate-900 text-white hover:bg-slate-800")}>{children}</button>
  );
}

function Toolbar({ ed }: { ed: Editor }) {
  const c = () => ed.chain().focus();
  return (
    <div className="sticky top-16 z-10 flex flex-wrap items-center gap-0.5 border-b border-slate-200 bg-slate-50 px-2 py-1.5">
      <Tool label="Heading 1" on={() => c().toggleHeading({ level: 1 }).run()} active={ed.isActive("heading", { level: 1 })}><Heading1 className="h-4 w-4" /></Tool>
      <Tool label="Heading 2" on={() => c().toggleHeading({ level: 2 }).run()} active={ed.isActive("heading", { level: 2 })}><Heading2 className="h-4 w-4" /></Tool>
      <Tool label="Heading 3" on={() => c().toggleHeading({ level: 3 }).run()} active={ed.isActive("heading", { level: 3 })}><Heading3 className="h-4 w-4" /></Tool>
      <span className="mx-1 h-5 w-px bg-slate-300" />
      <Tool label="Bold" on={() => c().toggleBold().run()} active={ed.isActive("bold")}><Bold className="h-4 w-4" /></Tool>
      <Tool label="Italic" on={() => c().toggleItalic().run()} active={ed.isActive("italic")}><Italic className="h-4 w-4" /></Tool>
      <Tool label="Underline" on={() => c().toggleUnderline().run()} active={ed.isActive("underline")}><UIcon className="h-4 w-4" /></Tool>
      <span className="mx-1 h-5 w-px bg-slate-300" />
      <Tool label="Bullet list" on={() => c().toggleBulletList().run()} active={ed.isActive("bulletList")}><List className="h-4 w-4" /></Tool>
      <Tool label="Numbered list" on={() => c().toggleOrderedList().run()} active={ed.isActive("orderedList")}><ListOrdered className="h-4 w-4" /></Tool>
      <Tool label="Quote" on={() => c().toggleBlockquote().run()} active={ed.isActive("blockquote")}><Quote className="h-4 w-4" /></Tool>
      <Tool label="Divider" on={() => c().setHorizontalRule().run()}><Minus className="h-4 w-4" /></Tool>
      <span className="mx-1 h-5 w-px bg-slate-300" />
      <Tool label="Align left" on={() => c().setTextAlign("left").run()} active={ed.isActive({ textAlign: "left" })}><AlignLeft className="h-4 w-4" /></Tool>
      <Tool label="Align center" on={() => c().setTextAlign("center").run()} active={ed.isActive({ textAlign: "center" })}><AlignCenter className="h-4 w-4" /></Tool>
      <Tool label="Align right" on={() => c().setTextAlign("right").run()} active={ed.isActive({ textAlign: "right" })}><AlignRight className="h-4 w-4" /></Tool>
      <span className="mx-1 h-5 w-px bg-slate-300" />
      <Tool label="Link" on={() => { const u = window.prompt("URL tautan:"); if (u) c().setLink({ href: u, target: "_blank" }).run(); }} active={ed.isActive("link")}><Link2 className="h-4 w-4" /></Tool>
      <Tool label="Image" on={() => pickImage((src) => c().setImage({ src }).run())}><ImagePlus className="h-4 w-4" /></Tool>
      <Tool label="Video link" on={() => { const u = window.prompt("Link video YouTube:"); if (u) c().setYoutubeVideo({ src: u }).run(); }}><YtIcon className="h-4 w-4" /></Tool>
      <span className="mx-1 h-5 w-px bg-slate-300" />
      <Tool label="Undo" on={() => c().undo().run()}><Undo2 className="h-4 w-4" /></Tool>
      <Tool label="Redo" on={() => c().redo().run()}><Redo2 className="h-4 w-4" /></Tool>
    </div>
  );
}

/** WordPress-like writing page for Teacher materials. */
export default function ArticleEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const mine = useMyProducts();
  const existing = id ? mine.data?.find((p) => p.id === id) : undefined;
  const [form, setForm] = useState<ProductIn>(EMPTY);
  const [criteria, setCriteria] = useState("");
  const [loaded, setLoaded] = useState(!id);
  const set = <K extends keyof ProductIn>(k: K, v: ProductIn[K]) => setForm((f) => ({ ...f, [k]: v }));
  const ed = useEditor({
    extensions: [StarterKit, Underline, ImageExt, LinkExt.configure({ openOnClick: false }), Youtube.configure({ nocookie: true }), TextAlign.configure({ types: ["heading", "paragraph"] })],
    content: "",
    editorProps: { attributes: { class: "article-body min-h-[420px] px-8 py-6 outline-none", "data-testid": "editor-body" } },
  });
  useEffect(() => {
    if (!existing || loaded || !ed) return;
    const { id: _i, owner_id: _o, teacher_name: _t, created_at: _c, ...rest } = existing as ProductFull;
    setForm({ ...EMPTY, ...rest });
    setCriteria(existing.criteria.join(", "));
    ed.commands.setContent(existing.body_html || "");
    setLoaded(true);
  }, [existing, loaded, ed]);

  const save = useMutation({
    mutationFn: () => {
      const body: ProductIn = { ...form, type: form.facility === "class" ? "class" : form.type, body_html: ed?.getHTML() ?? "", criteria: criteria.split(",").map((x) => x.trim()).filter(Boolean), meeting_criteria: form.facility === "class" ? ensurePlan(form.meetings, form.meeting_criteria).map((r) => r.map((x) => x.trim()).filter(Boolean)) : [], description: form.description || form.abstract || form.title };
      return id ? apiPut<ProductFull>(`/products/${id}`, body) : apiPost<ProductFull>("/products", body);
    },
    onSuccess: () => {
      toast.success("Materi disimpan");
      qc.invalidateQueries({ queryKey: ["products-mine"] });
      qc.invalidateQueries({ queryKey: ["products"] });
      navigate("/guru");
    },
    onError: (e) => toast.error(errorMessage(e, "Gagal menyimpan materi")),
  });

  return (
    <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_320px]" data-testid="article-editor">
      <div>
        <button type="button" onClick={() => navigate("/guru")} className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 hover:underline" data-testid="editor-back"><ArrowLeft className="h-4 w-4" /> Studio Teacher</button>
        <div className="overflow-hidden rounded-2xl border-2 border-slate-200 bg-white">
          <input value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="Tambahkan judul" className="w-full border-b border-slate-100 px-8 pb-3 pt-6 text-3xl font-extrabold outline-none placeholder:text-slate-300" data-testid="editor-title" />
          {ed && <Toolbar ed={ed} />}
          <EditorContent editor={ed} />
        </div>
      </div>
      <aside className="space-y-4 lg:sticky lg:top-24 lg:h-fit">
        <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4">
          <p className="text-sm font-bold">Terbitkan</p>
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={form.published} onCheckedChange={(v) => set("published", !!v)} data-testid="editor-published" /> Tampilkan di katalog</label>
          <Button className="w-full rounded-full bg-orange-500 hover:bg-orange-600" onClick={() => save.mutate()} disabled={save.isPending || !form.title || !form.cover_url} data-testid="editor-save">{save.isPending ? "Menyimpan..." : id ? "Perbarui" : "Terbitkan"}</Button>
        </div>
        <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4">
          <p className="text-sm font-bold">Fasilitas untuk Student</p>
          {(["animation", "robot", "class"] as Facility[]).map((f) => (
            <label key={f} className={cn("flex cursor-pointer items-start gap-2 rounded-xl border-2 p-2 text-sm", form.facility === f ? "border-indigo-500 bg-indigo-50" : "border-slate-200")} data-testid={`editor-facility-${f}`}>
              <input type="radio" name="facility" checked={form.facility === f} onChange={() => set("facility", f)} className="mt-1" /> {FACILITY_LABEL[f]}
            </label>
          ))}
          {form.facility === "class" && (
            <div className="grid grid-cols-2 gap-2">
              <div className="grid gap-1"><Label className="text-xs">Jumlah pertemuan</Label><Input type="number" min={1} value={form.meetings} onChange={(e) => set("meetings", Number(e.target.value))} data-testid="editor-meetings" /></div>
              <div className="grid gap-1"><Label className="text-xs">Durasi (menit)</Label><Input type="number" min={5} value={form.duration_min} onChange={(e) => set("duration_min", Number(e.target.value))} data-testid="editor-duration" /></div>
              <div className="col-span-2 grid gap-1"><Label className="text-xs">Indeks penilaian per pertemuan</Label><CriteriaPlanner meetings={form.meetings} plan={form.meeting_criteria} onChange={(p) => set("meeting_criteria", p)} /></div>
            </div>
          )}
        </div>
        <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4">
          {form.facility !== "class" && (
            <div className="grid gap-1"><Label className="text-xs">Jenis materi</Label>
              <select value={form.type} onChange={(e) => set("type", e.target.value as ProductType)} className="h-9 rounded-md border px-2 text-sm" data-testid="editor-type">
                <option value="ebook">Ebook (tulisan)</option><option value="video">Video Tutorial</option><option value="hardware">Hardware (kit/alat)</option>
              </select>
            </div>
          )}
          {form.type === "hardware" && form.facility !== "class" && (
            <div className="grid gap-1"><Label className="text-xs">Stok tersedia</Label><Input type="number" min={0} value={form.stock} onChange={(e) => set("stock", Math.max(0, Number(e.target.value)))} data-testid="editor-stock" /></div>
          )}
          {form.type === "video" && form.facility !== "class" && (
            <div className="grid gap-1"><Label className="text-xs">Link video (YouTube / MP4) — tidak bisa upload langsung</Label><Input type="url" value={form.content_url} onChange={(e) => set("content_url", e.target.value)} placeholder="https://youtube.com/..." data-testid="editor-video-url" /></div>
          )}
          <div className="grid gap-1"><Label className="text-xs">Abstrak (terlihat sebelum membeli)</Label><Textarea rows={4} value={form.abstract} onChange={(e) => set("abstract", e.target.value)} data-testid="editor-abstract" /></div>
          <div className="grid gap-1"><Label className="text-xs">Kelompok usia</Label>
            <select value={form.age_group} onChange={(e) => set("age_group", e.target.value as AgeGroup)} className="h-9 rounded-md border px-2 text-sm" data-testid="editor-age">
              {(Object.keys(AGE_LABEL) as AgeGroup[]).map((a) => <option key={a} value={a}>{AGE_LABEL[a]}</option>)}
            </select>
          </div>
          <div className="grid gap-1"><Label className="text-xs">Harga (Rp, 0 = gratis)</Label><Input type="number" min={0} step={1000} value={form.price} onChange={(e) => set("price", Number(e.target.value))} data-testid="editor-price" /></div>
          <div className="grid gap-1"><Label className="text-xs">Gambar sampul (maks 2 MB)</Label>
            {form.cover_url && <img src={form.cover_url} alt="" className="h-28 w-full rounded-lg object-cover" data-testid="editor-cover-preview" />}
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="outline" className="rounded-full" onClick={() => pickImage((u) => set("cover_url", u))} data-testid="editor-cover-upload"><ImagePlus className="mr-1 h-4 w-4" /> Unggah</Button>
              <Input value={form.cover_url} onChange={(e) => set("cover_url", e.target.value)} placeholder="atau URL" className="h-8 text-xs" data-testid="editor-cover-url" />
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
