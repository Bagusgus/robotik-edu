import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import ProductCard from "@/components/ProductCard";
import { apiGet } from "@/lib/api";
import type { Product } from "@/lib/types";
import { cn } from "@/lib/utils";

const TYPES = [
  { v: "", l: "Semua" },
  { v: "ebook", l: "Ebook" },
  { v: "video", l: "Video Tutorial" },
  { v: "hardware", l: "Hardware" },
  { v: "class", l: "1 Mentor 4 Murid" },
];
const AGES = [
  { v: "", l: "Semua Usia" },
  { v: "5-8", l: "5-8 Thn" },
  { v: "9-13", l: "9-13 Thn" },
  { v: "14-18", l: "14-18 Thn" },
];

function Pill({ active, onClick, children, testid }: { active: boolean; onClick: () => void; children: React.ReactNode; testid: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testid}
      className={cn(
        "rounded-full border-2 px-4 py-1.5 text-sm font-semibold transition-[background-color,color,border-color] duration-200",
        active ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-indigo-300",
      )}
    >
      {children}
    </button>
  );
}

export default function Catalog() {
  const [params, setParams] = useSearchParams();
  const type = params.get("type") ?? "";
  const age = params.get("age") ?? "";
  const [q, setQ] = useState("");

  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
  };

  const { data, isLoading, isError } = useQuery({
    queryKey: ["products", type, age, q],
    queryFn: () => {
      const s = new URLSearchParams();
      if (type) s.set("type", type);
      if (age) s.set("age", age);
      if (q) s.set("q", q);
      return apiGet<Product[]>(`/products?${s.toString()}`);
    },
  });

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="dot-grid rounded-[2rem] border-2 border-indigo-100 bg-gradient-to-br from-indigo-50 via-sky-50 to-orange-50 p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.15em] text-indigo-700">Katalog Materi</p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">Ebook & Video Tutorial Robotik</h1>
        <div className="relative mt-5 max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari materi, mis. Arduino"
            className="h-11 rounded-full border-2 bg-white pl-9"
            data-testid="catalog-search-input"
          />
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          {TYPES.map((t) => (
            <Pill key={t.v} active={type === t.v} onClick={() => setParam("type", t.v)} testid={`filter-type-${t.v || "all"}`}>
              {t.l}
            </Pill>
          ))}
          <span className="mx-1 hidden w-px bg-slate-300 sm:block" />
          {AGES.map((a) => (
            <Pill key={a.v} active={age === a.v} onClick={() => setParam("age", a.v)} testid={`filter-age-${a.v || "all"}`}>
              {a.l}
            </Pill>
          ))}
        </div>
      </div>

      <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4" data-testid="catalog-grid">
        {isLoading && [0, 1, 2, 3].map((i) => <div key={i} className="h-80 animate-pulse rounded-3xl bg-slate-200" />)}
        {isError && <p className="text-slate-500" data-testid="catalog-error">Materi belum dapat dimuat saat ini.</p>}
        {data?.map((p) => <ProductCard key={p.id} product={p} />)}
      </div>
      {data && data.length === 0 && (
        <p className="mt-6 rounded-2xl bg-white p-8 text-center text-slate-500" data-testid="catalog-empty">
          Tidak ada materi yang cocok dengan filter ini.
        </p>
      )}
    </div>
  );
}
