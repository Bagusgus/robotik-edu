// In-app tabs (one browser window). Coding Studio and a 1 Mentor 4 Murid room are mutually exclusive:
// only one of them may be open across all tabs (and across browser windows via a localStorage heartbeat).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";

export interface AppTab { id: string; path: string }
interface Ctx {
  tabs: AppTab[];
  active: string;
  open: (path: string) => void;
  activate: (id: string) => void;
  close: (id: string) => void;
  /** another tab that holds Coding Studio / 1 Mentor 4 Murid, if any */
  exclusiveElsewhere: (path: string) => AppTab | null;
  /** tab currently holding Coding Studio / 1 Mentor 4 Murid */
  holder: AppTab | null;
  claim: () => void;
}
const TabsCtx = createContext<Ctx | null>(null);
const KEY = "roboedu-tabs";
const LOCK = "roboedu-exclusive";
const WIN = Math.random().toString(36).slice(2);
const uid = () => Math.random().toString(36).slice(2, 9);

export const isExclusive = (path: string) => /^\/coding(\?|$)/.test(path) || /^\/kelas\/[^/?]+/.test(path);
export const exclusiveName = (path: string) => (path.startsWith("/coding") ? "Coding Studio" : "1 Mentor 4 Murid");

export function pageTitle(path: string): string {
  const p = path.split("?")[0];
  const q = new URLSearchParams(path.split("?")[1] ?? "");
  if (p === "/katalog") return q.get("type") === "ebook" ? "Ebook" : q.get("type") === "video" ? "Modul Video" : q.get("type") === "class" ? "Katalog Kelas" : "Katalog";
  const map: Record<string, string> = {
    "/": "Beranda", "/coding": "Coding Studio", "/belajar": "Ruang Belajar", "/kelas": "1 Mentor 4 Murid", "/guru": "Studio Teacher",
    "/guru/tulis": "Tulis Materi", "/pesan": "Pesan", "/admin": "Admin", "/keranjang": "Keranjang", "/profil": "Profil",
    "/selamat-datang": "Selamat Datang", "/dashboard": "Dashboard", "/transparansi": "Transparansi", "/pembayaran/sukses": "Pembayaran",
  };
  if (map[p]) return map[p];
  if (p.startsWith("/kelas/")) return "1 Mentor 4 Murid (Live)";
  if (p.startsWith("/produk/")) return "Detail Materi";
  if (p.startsWith("/event/")) return "Event";
  if (p.startsWith("/guru/tulis/")) return "Edit Materi";
  return "Halaman";
}

function readLock(): { win: string; path: string; ts: number } | null {
  try {
    const l = JSON.parse(localStorage.getItem(LOCK) ?? "null");
    return l && Date.now() - l.ts < 7000 ? l : null;
  } catch {
    return null;
  }
}

export function TabsProvider({ children }: { children: React.ReactNode }) {
  const loc = useLocation();
  const navigate = useNavigate();
  const here = loc.pathname + loc.search;
  const [state, setState] = useState<{ tabs: AppTab[]; active: string; owner?: string }>(() => {
    try {
      const s = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
      if (s?.tabs?.length && s.tabs.some((t: AppTab) => t.id === s.active)) return s;
    } catch {
      /* fresh */
    }
    const id = uid();
    return { tabs: [{ id, path: here }], active: id };
  });
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => sessionStorage.setItem(KEY, JSON.stringify(state)), [state]);
  // the active tab follows in-tab navigation
  useEffect(() => {
    setState((s) => ({
      ...s,
      owner: s.owner === s.active && !isExclusive(here) ? undefined : s.owner,
      tabs: s.tabs.map((t) => (t.id === s.active ? { ...t, path: here } : t)),
    }));
  }, [here]);
  // cross-window heartbeat while any tab of this window holds an exclusive page
  const heldPath = state.tabs.find((t) => t.id === state.owner && isExclusive(t.path))?.path ?? "";
  useEffect(() => {
    const here = heldPath;
    if (!here) {
      if (readLock()?.win === WIN) localStorage.removeItem(LOCK);
      return;
    }
    const beat = () => {
      const l = readLock();
      if (!l || l.win === WIN) localStorage.setItem(LOCK, JSON.stringify({ win: WIN, path: here, ts: Date.now() }));
    };
    beat();
    const t = setInterval(beat, 2500);
    const off = () => readLock()?.win === WIN && localStorage.removeItem(LOCK);
    window.addEventListener("beforeunload", off);
    return () => {
      clearInterval(t);
      window.removeEventListener("beforeunload", off);
      off();
    };
  }, [heldPath]);

  const exclusiveElsewhere = useCallback((path: string): AppTab | null => {
    if (!isExclusive(path)) return null;
    const s = stateRef.current;
    const other = s.tabs.find((t) => t.id === s.owner && t.id !== s.active && isExclusive(t.path));
    if (other) return other;
    const l = readLock();
    return l && l.win !== WIN ? { id: "", path: l.path } : null;
  }, []);

  const open = useCallback((path: string) => {
    const s = stateRef.current;
    if (isExclusive(path)) {
      const holder = s.tabs.find((t) => t.id === s.owner && isExclusive(t.path));
      const l = readLock();
      if (holder || (l && l.win !== WIN)) {
        const name = exclusiveName(holder?.path ?? l!.path);
        toast.error(`${name} sedang aktif di tab lain. Tutup tab tersebut dulu untuk membuka ${exclusiveName(path)}.`);
        return;
      }
    }
    const id = uid();
    setState({ ...s, tabs: [...s.tabs, { id, path }], active: id });
    navigate(path);
  }, [navigate]);

  const activate = useCallback((id: string) => {
    const t = stateRef.current.tabs.find((x) => x.id === id);
    if (!t) return;
    setState((s) => ({ ...s, active: id }));
    navigate(t.path);
  }, [navigate]);

  const close = useCallback((id: string) => {
    const s = stateRef.current;
    if (s.tabs.length <= 1) return;
    const i = s.tabs.findIndex((t) => t.id === id);
    const tabs = s.tabs.filter((t) => t.id !== id);
    const owner = s.owner === id ? undefined : s.owner;
    if (id !== s.active) return setState({ ...s, tabs, owner });
    const next = tabs[Math.max(0, i - 1)];
    setState({ tabs, active: next.id, owner });
    navigate(next.path);
  }, [navigate]);

  const claim = useCallback(() => setState((s) => (s.owner === s.active ? s : { ...s, owner: s.active })), []);
  const holder = state.tabs.find((t) => t.id === state.owner && isExclusive(t.path)) ?? null;
  const value = useMemo(() => ({ ...state, holder, open, activate, close, exclusiveElsewhere, claim }), [state, holder, open, activate, close, exclusiveElsewhere, claim]);
  return <TabsCtx.Provider value={value}>{children}</TabsCtx.Provider>;
}

export function useTabs() {
  const c = useContext(TabsCtx);
  if (!c) throw new Error("useTabs outside TabsProvider");
  return c;
}
