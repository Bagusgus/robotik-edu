import type { AgeGroup, ProductType, Role } from "@/lib/types";

export const FACILITY_LABEL: Record<string, string> = {
  animation: "A. Coding Animation",
  robot: "B. Coding Robotic & Animation",
  class: "C. 1 Mentor 4 Murid",
};

export const TYPE_LABEL: Record<ProductType, string> = { ebook: "Ebook", video: "Video Tutorial", class: "1 Mentor 4 Murid", hardware: "Hardware" };

export const AGE_LABEL: Record<AgeGroup, string> = {
  "5-8": "Usia 5-8 · Junior",
  "9-13": "Usia 9-13 · Explorer",
  "14-18": "Usia 14-18 · Master",
};

export const ROLE_LABEL: Record<Role, string> = { admin: "Admin", guru: "Teacher", siswa: "Student" };

export const ROLE_BADGE: Record<string, string> = {
  admin: "bg-rose-100 text-rose-700 border-rose-200",
  guru: "bg-amber-100 text-amber-800 border-amber-200",
  siswa: "bg-sky-100 text-sky-700 border-sky-200",
};

export const AGE_STYLE: Record<AgeGroup, string> = {
  "5-8": "bg-emerald-100 text-emerald-800",
  "9-13": "bg-violet-100 text-violet-800",
  "14-18": "bg-indigo-100 text-indigo-800",
};

const IDR = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });

export function rupiah(n: number): string {
  return n === 0 ? "Gratis" : IDR.format(n);
}

export function formatDate(iso: string): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
