import { useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { TabsProvider } from "@/lib/tabs";
import { NewTabButton, TabStrip } from "@/components/AppTabs";
import { Show, UserButton } from "@clerk/react";
import { Bell, Menu, ShoppingCart, UserRound } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiPatch } from "@/lib/api";
import type { Me, Unread } from "@/lib/types";
import { Toaster } from "@/components/ui/sonner";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { buttonVariants } from "@/components/ui/button";
import RobotLogo from "@/components/RobotLogo";
import { useMe } from "@/hooks/useMe";
import { ROLE_BADGE, ROLE_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";

type NavItem = { to: string; label: string; testid: string };

function useNavItems(): NavItem[] {
  const { me } = useMe();
  const items: NavItem[] = [
    { to: "/", label: "Beranda", testid: "nav-home" },
    { to: "/katalog", label: "Katalog", testid: "nav-catalog" },
  ];
  if (me) items.push({ to: "/belajar", label: "Ruang Belajar", testid: "nav-learning" });
  items.push({ to: "/coding", label: "Coding Studio", testid: "nav-coding" });
  if (me) {
    items.push({ to: "/kelas", label: "1 Mentor 4 Murid", testid: "nav-classes" });
    if (me.role === "guru" || me.role === "admin") items.push({ to: "/guru", label: "Studio Teacher", testid: "nav-teacher" });
    if (me.role === "admin") items.push({ to: "/admin", label: "Admin", testid: "nav-admin" });
    if (me.mgmt_kind || me.real_role === "admin") items.push({ to: "/dashboard", label: "Dashboard", testid: "nav-mgmt-dashboard" });
  }
  return items;
}

function navClass({ isActive }: { isActive: boolean }) {
  return cn(
    "whitespace-nowrap rounded-full px-3 py-2 text-sm font-semibold transition-colors duration-200",
    isActive ? "bg-indigo-600 text-white shadow-sm" : "text-slate-600 hover:bg-indigo-50 hover:text-indigo-700",
  );
}

function ViewAs() {
  const { me } = useMe();
  const qc = useQueryClient();
  const set = useMutation({
    mutationFn: (role: string) => apiPatch<Me>("/me/view-as", { role }),
    onSuccess: () => qc.invalidateQueries(),
  });
  if (me?.real_role !== "admin") return null;
  return (
    <select
      value={me.role}
      onChange={(e) => set.mutate(e.target.value)}
      className="h-8 rounded-full border-2 border-rose-200 bg-rose-50 px-2 text-xs font-bold text-rose-700"
      data-testid="admin-view-as-select"
      title="Mode uji coba: lihat aplikasi sebagai peran lain"
    >
      <option value="admin">Lihat sebagai: Admin</option>
      <option value="guru">Lihat sebagai: Teacher</option>
      <option value="siswa">Lihat sebagai: Student</option>
    </select>
  );
}

function InboxBell() {
  const { me } = useMe();
  const { data } = useQuery({ queryKey: ["unread"], queryFn: () => apiGet<Unread>("/inbox/unread"), enabled: !!me, refetchInterval: 15000 });
  return (
    <Link to="/pesan" className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "relative")} data-testid="header-inbox-link" aria-label="Pesan">
      <Bell className="h-5 w-5" />
      {!!data?.count && <span className="absolute -right-0.5 -top-0.5 rounded-full bg-orange-500 px-1.5 text-[10px] font-bold text-white" data-testid="header-inbox-unread">{data.count}</span>}
    </Link>
  );
}

function AuthControls() {
  const { me } = useMe();
  return (
    <div className="flex items-center gap-2">
      <Show when="signed-out">
        <Link to="/sign-in" data-testid="header-sign-in-button" className={buttonVariants({ variant: "ghost", size: "sm" })}>
          Masuk
        </Link>
        <Link
          to="/sign-up"
          data-testid="header-sign-up-button"
          className={cn(buttonVariants({ size: "sm" }), "rounded-full bg-orange-500 px-4 text-white hover:bg-orange-600")}
        >
          Daftar Gratis
        </Link>
      </Show>
      <Show when="signed-in">
        <ViewAs />
        {me?.role === "siswa" && (
          <Link to="/keranjang" className={buttonVariants({ variant: "ghost", size: "icon" })} data-testid="header-cart-link" aria-label="Keranjang">
            <ShoppingCart className="h-5 w-5" />
          </Link>
        )}
        <InboxBell />
        <Link to="/profil" className={buttonVariants({ variant: "ghost", size: "icon" })} data-testid="header-profile-link" aria-label="Profil">
          <UserRound className="h-5 w-5" />
        </Link>
        {me && (
          <span
            data-testid="header-role-badge"
            className={cn("hidden rounded-full border px-2.5 py-1 text-xs font-bold sm:inline-block", ROLE_BADGE[me.role])}
          >
            {ROLE_LABEL[me.role]}
          </span>
        )}
        <div data-testid="header-user-button">
          <UserButton />
        </div>
      </Show>
    </div>
  );
}

export default function Layout() {
  return (
    <TabsProvider>
      <LayoutBody />
      <NewTabButton />
    </TabsProvider>
  );
}

function LayoutBody() {
  const items = useNavItems();
  const [open, setOpen] = useState(false);
  return (
    <div className="flex min-h-screen flex-col bg-[#FAFAFD]">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2" data-testid="header-logo-link">
            <RobotLogo />
            <span className="text-lg font-extrabold tracking-tight text-slate-900">
              RoboEdu<span className="text-orange-500">Kids</span>
            </span>
          </Link>
          <nav className="ml-2 hidden items-center gap-0.5 xl:flex">
            {items.map((i) => (
              <NavLink key={i.to} to={i.to} end={i.to === "/"} className={navClass} data-testid={i.testid}>
                {i.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <AuthControls />
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger
                className={cn(buttonVariants({ variant: "outline", size: "icon" }), "xl:hidden")}
                data-testid="mobile-menu-button"
                aria-label="Buka menu"
              >
                <Menu className="h-5 w-5" />
              </SheetTrigger>
              <SheetContent side="right" className="w-72 p-6">
                <SheetTitle className="mb-4">Menu</SheetTitle>
                <nav className="flex flex-col gap-1">
                  {items.map((i) => (
                    <NavLink
                      key={i.to}
                      to={i.to}
                      end={i.to === "/"}
                      className={navClass}
                      onClick={() => setOpen(false)}
                      data-testid={`mobile-${i.testid}`}
                    >
                      {i.label}
                    </NavLink>
                  ))}
                </nav>
              </SheetContent>
            </Sheet>
          </div>
        </div>
        <TabStrip />
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200 bg-slate-950 text-slate-300">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-[2fr_1fr_1fr]">
          <div>
            <div className="flex items-center gap-2">
              <RobotLogo />
              <span className="text-lg font-extrabold text-white">
                RoboEdu<span className="text-orange-400">Kids</span>
              </span>
            </div>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-slate-400">
              Platform edukasi robotik untuk anak & remaja usia 5-18 tahun. Belajar merakit, memprogram, dan berkreasi
              lewat ebook dan video tutorial.
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.15em] text-slate-500">Jelajahi</p>
            <ul className="mt-3 space-y-2 text-sm">
              <li><Link to="/katalog" className="hover:text-white">Katalog Materi</Link></li>
              <li><Link to="/kelas" className="hover:text-white">1 Mentor 4 Murid</Link></li>
              <li><Link to="/belajar" className="hover:text-white">Ruang Belajar</Link></li>
              <li><Link to="/transparansi" className="hover:text-white" data-testid="footer-transparency-link">Transparansi</Link></li>
            </ul>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.15em] text-slate-500">Kontak</p>
            <ul className="mt-3 space-y-2 text-sm text-slate-400">
              <li>halo@roboedukids.id</li>
              <li>Senin - Sabtu, 08.00 - 17.00 WIB</li>
            </ul>
          </div>
        </div>
        <div className="border-t border-slate-800 py-4 text-center text-xs text-slate-500">
          © 2026 RoboEdu Kids. Semua hak dilindungi.
        </div>
      </footer>
      <Toaster richColors />
    </div>
  );
}
