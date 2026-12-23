import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { BookOpen, Code2, GraduationCap, Home, Library, Lock, MessageSquare, Plus, School, ShoppingCart, UserRound, Video, X, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { exclusiveName, isExclusive, pageTitle, useTabs } from "@/lib/tabs";
import { useMe } from "@/hooks/useMe";
import { cn } from "@/lib/utils";

interface Item { path: string; label: string; icon: React.ReactNode; roles?: string[] }
const ITEMS: Item[] = [
  { path: "/", label: "Beranda", icon: <Home className="h-4 w-4" /> },
  { path: "/katalog", label: "Katalog", icon: <Library className="h-4 w-4" /> },
  { path: "/katalog?type=video", label: "Modul Video", icon: <Video className="h-4 w-4" /> },
  { path: "/katalog?type=ebook", label: "Ebook", icon: <BookOpen className="h-4 w-4" /> },
  { path: "/coding", label: "Coding Studio", icon: <Code2 className="h-4 w-4" /> },
  { path: "/belajar", label: "Ruang Belajar", icon: <GraduationCap className="h-4 w-4" />, roles: ["siswa", "guru", "admin"] },
  { path: "/kelas", label: "1 Mentor 4 Murid", icon: <School className="h-4 w-4" />, roles: ["siswa", "guru", "admin"] },
  { path: "/guru", label: "Studio Teacher", icon: <Wrench className="h-4 w-4" />, roles: ["guru", "admin"] },
  { path: "/pesan", label: "Pesan", icon: <MessageSquare className="h-4 w-4" />, roles: ["siswa", "guru", "admin"] },
  { path: "/keranjang", label: "Keranjang", icon: <ShoppingCart className="h-4 w-4" />, roles: ["siswa"] },
  { path: "/profil", label: "Profil", icon: <UserRound className="h-4 w-4" />, roles: ["siswa", "guru", "admin"] },
];

/** Tab strip under the header. */
export function TabStrip() {
  const { tabs, active, activate, close } = useTabs();
  if (tabs.length < 2) return null;
  return (
    <div className="flex gap-1 overflow-x-auto border-t border-slate-200/80 bg-slate-50/90 px-3 pt-1.5" data-testid="app-tab-strip">
      {tabs.map((t) => (
        <div key={t.id} className={cn("group flex shrink-0 items-center gap-1 rounded-t-xl border border-b-0 px-3 py-1.5 text-xs font-semibold transition-colors", t.id === active ? "border-slate-200 bg-white text-indigo-700" : "border-transparent text-slate-500 hover:bg-white/70")} data-testid={`app-tab-${t.id}`}>
          <button type="button" onClick={() => activate(t.id)} className="max-w-[160px] truncate" data-testid={`app-tab-open-${t.id}`}>
            {isExclusive(t.path) && <span className="mr-1 inline-block h-2 w-2 rounded-full bg-emerald-500" />}
            {pageTitle(t.path)}
          </button>
          <button type="button" onClick={() => close(t.id)} className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700" aria-label="Tutup tab" data-testid={`app-tab-close-${t.id}`}><X className="h-3 w-3" /></button>
        </div>
      ))}
    </div>
  );
}

/** Always-visible + button that opens a page in a new in-app tab. */
export function NewTabButton() {
  const { open, holder } = useTabs();
  const { me } = useMe();
  const [show, setShow] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const loc = useLocation();
  useEffect(() => setShow(false), [loc.pathname, loc.search]);
  useEffect(() => {
    if (!show) return;
    const h = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setShow(false);
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [show]);
  const role = me?.role;
  const items = ITEMS.filter((i) => !i.roles || (role && i.roles.includes(role)));
  if (me?.mgmt_kind || me?.real_role === "admin") items.push({ path: "/dashboard", label: "Dashboard Management", icon: <Wrench className="h-4 w-4" /> });
  return (
    <div ref={box} className={cn("fixed left-6 z-[55]", /^\/kelas\/[^/]+/.test(loc.pathname) ? "bottom-24" : "bottom-6")}>
      {show && (
        <div className="absolute bottom-16 left-0 w-60 overflow-hidden rounded-2xl border-2 border-slate-900 bg-white shadow-[5px_5px_0_0_#0F172A]" data-testid="new-tab-menu">
          <p className="border-b px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-500">Buka di tab baru</p>
          {items.map((i) => {
            const locked = i.path === "/coding" && holder ? holder : null;
            return (
              <button key={i.path} type="button" onClick={() => { open(i.path); setShow(false); }}
                className={cn("flex w-full items-center gap-2 px-4 py-2 text-left text-sm font-semibold transition-colors hover:bg-indigo-50", locked && "text-slate-400")} data-testid={`new-tab-item-${i.label.toLowerCase().replace(/\s+/g, "-")}`}>
                {i.icon} {i.label}
                {locked && <span className="ml-auto flex items-center gap-1 text-[10px] font-bold text-amber-600"><Lock className="h-3 w-3" /> {exclusiveName(locked.path)} aktif</span>}
              </button>
            );
          })}
        </div>
      )}
      <Button size="icon" onClick={() => setShow((s) => !s)} className="h-14 w-14 rounded-full bg-indigo-600 [&_svg]:size-7 shadow-[0_6px_0_0_#3730A3] transition-transform duration-150 hover:-translate-y-0.5 hover:bg-indigo-700" aria-label="Buka tab baru" data-testid="new-tab-button">
        <Plus className={cn("h-7 w-7 transition-transform duration-200", show && "rotate-45")} />
      </Button>
    </div>
  );
}

/** Wraps Coding Studio / 1 Mentor 4 Murid routes: blocks the page if the other one is open in another tab. */
export function ExclusiveGuard({ children }: { children: React.ReactNode }) {
  const loc = useLocation();
  const { exclusiveElsewhere, activate, claim } = useTabs();
  const other = exclusiveElsewhere(loc.pathname + loc.search);
  useEffect(() => {
    if (!other) claim();
  }, [other, claim]);
  if (!other) return <>{children}</>;
  const otherName = exclusiveName(other.path);
  const mine = exclusiveName(loc.pathname);
  return (
    <div className="mx-auto max-w-lg px-4 py-20 text-center" data-testid="exclusive-blocked">
      <Lock className="mx-auto h-14 w-14 text-amber-500" />
      <h1 className="mt-4 text-2xl font-extrabold">{otherName} sedang aktif di tab lain</h1>
      <p className="mt-2 text-slate-600">{mine === otherName ? `${mine} hanya bisa dibuka di satu tab.` : `${mine} dan ${otherName} tidak bisa dibuka bersamaan.`} Tutup tab {otherName} terlebih dahulu{other.id ? ", atau kembali ke tab tersebut" : " (di jendela browser lain)"}.</p>
      {other.id && <Button className="mt-6 rounded-full" onClick={() => activate(other.id)} data-testid="exclusive-go-to-tab">Buka tab {otherName}</Button>}
    </div>
  );
}
