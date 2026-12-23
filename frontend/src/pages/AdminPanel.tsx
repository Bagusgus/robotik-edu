import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BookOpen, Clock, GraduationCap, PlayCircle, ShieldCheck, Users, Wallet } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import ProductManager from "@/components/ProductManager";
import { EventManager } from "@/pages/Events";
import { ManagementAdmin } from "@/pages/Management";
import { useMe } from "@/hooks/useMe";
import { apiGet, apiPatch, errorMessage } from "@/lib/api";
import type { AdminStats, Role, Transaction, UsersPage } from "@/lib/types";
import { ROLE_LABEL, formatDate, rupiah } from "@/lib/format";

function Stats() {
  const { data } = useQuery({ queryKey: ["admin-stats"], queryFn: () => apiGet<AdminStats>("/admin/stats") });
  const cards = [
    { icon: Users, label: "Total Pengguna", value: data?.total_users, tone: "bg-indigo-100 text-indigo-700" },
    { icon: GraduationCap, label: "Student", value: data?.total_siswa, tone: "bg-sky-100 text-sky-700" },
    { icon: ShieldCheck, label: "Teacher / Admin", value: data ? `${data.total_guru} / ${data.total_admin}` : undefined, tone: "bg-amber-100 text-amber-800" },
    { icon: BookOpen, label: "Ebook", value: data?.total_ebooks, tone: "bg-orange-100 text-orange-700" },
    { icon: PlayCircle, label: "Video", value: data?.total_videos, tone: "bg-cyan-100 text-cyan-700" },
    { icon: Wallet, label: "Omset (lunas)", value: data ? rupiah(data.revenue) : undefined, tone: "bg-emerald-100 text-emerald-700" },
    { icon: Clock, label: "Transaksi pending", value: data?.pending_count, tone: "bg-rose-100 text-rose-700" },
  ];
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map((c, i) => (
        <div key={c.label} className={`rounded-3xl border-2 border-slate-200 bg-white p-5 ${i === 5 ? "lg:col-span-2" : ""}`}>
          <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${c.tone}`}>
            <c.icon className="h-5 w-5" />
          </span>
          <p className="mt-3 text-2xl font-extrabold text-slate-900" data-testid={`admin-stat-${i}`}>{c.value ?? "–"}</p>
          <p className="text-sm text-slate-500">{c.label}</p>
        </div>
      ))}
    </div>
  );
}

function UsersTable() {
  const { me } = useMe();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["admin-users"], queryFn: () => apiGet<UsersPage>("/users") });
  const setRole = useMutation({
    mutationFn: ({ id, role }: { id: string; role: string }) => apiPatch(`/users/${id}/role`, { role }),
    onSuccess: () => {
      toast.success("Peran diperbarui");
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      qc.invalidateQueries({ queryKey: ["admin-stats"] });
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (e) => toast.error(errorMessage(e, "Gagal mengubah peran")),
  });
  if (isLoading) return <div className="h-40 animate-pulse rounded-2xl bg-slate-100" />;
  return (
    <div className="rounded-3xl border-2 border-slate-200 bg-white p-5">
      <p className="mb-4 text-sm text-slate-600">
        Pendaftar baru otomatis menjadi <b>Student</b>. Ubah peran menjadi <b>Teacher</b> atau tambahkan <b>Admin</b> baru di sini.
        Pengguna harus mendaftar/masuk terlebih dahulu agar muncul di daftar.
      </p>
      <Table data-testid="admin-users-table">
        <TableHeader>
          <TableRow>
            <TableHead>Nama</TableHead>
            <TableHead>Email</TableHead>
            <TableHead>Bergabung</TableHead>
            <TableHead className="w-44">Peran</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data?.users.map((u) => (
            <TableRow key={u.user_id} data-testid={`admin-user-row-${u.user_id}`}>
              <TableCell className="font-semibold">
                {u.name || "-"} {u.user_id === me?.user_id && <Badge variant="outline">Anda</Badge>}
                {u.teacher_request === "pending" && <Badge className="ml-1 bg-amber-500" data-testid={`admin-teacher-request-${u.user_id}`}>Minta jadi Teacher</Badge>}
                {u.teacher_application && (
                  <details className="mt-1 text-xs font-normal text-slate-600" data-testid={`admin-teacher-application-${u.user_id}`}>
                    <summary className="cursor-pointer font-semibold text-indigo-600">Data pendaftaran Teacher</summary>
                    <p>Nama: {u.teacher_application.name} · Lahir: {u.teacher_application.birth_date}</p>
                    <p>Alamat: {u.teacher_application.address}</p>
                    <p>WhatsApp: {u.teacher_application.whatsapp}</p>
                    <p>Pendidikan: {u.teacher_application.education} · Pengalaman: {u.teacher_application.experience}</p>
                    <a href={u.teacher_application.certificate_url} target="_blank" rel="noreferrer" className="text-indigo-600 underline">Sertifikat</a>
                  </details>
                )}
              </TableCell>
              <TableCell>{u.email}</TableCell>
              <TableCell className="text-xs text-slate-500">{formatDate(u.created_at)}</TableCell>
              <TableCell>
                <Select value={u.role} onValueChange={(v: string) => v !== u.role && setRole.mutate({ id: u.user_id, role: v })}>
                  <SelectTrigger className="w-full" data-testid={`admin-role-select-${u.user_id}`}>
                    <SelectValue>{(v) => ROLE_LABEL[v as Role]}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {data.roles.map((r) => (
                      <SelectItem key={r} value={r} data-testid={`admin-role-option-${r}`}>
                        {ROLE_LABEL[r]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

const PAY_BADGE: Record<string, string> = {
  paid: "bg-emerald-100 text-emerald-700",
  pending: "bg-amber-100 text-amber-800",
  expired: "bg-slate-100 text-slate-600",
};

function Transactions() {
  const { data, isLoading } = useQuery({ queryKey: ["admin-tx"], queryFn: () => apiGet<Transaction[]>("/admin/transactions") });
  if (isLoading) return <div className="h-40 animate-pulse rounded-2xl bg-slate-100" />;
  return (
    <div className="rounded-3xl border-2 border-slate-200 bg-white p-5">
      {!data || data.length === 0 ? (
        <p className="p-6 text-center text-sm text-slate-500" data-testid="admin-tx-empty">Belum ada transaksi.</p>
      ) : (
        <Table data-testid="admin-tx-table">
          <TableHeader>
            <TableRow>
              <TableHead>Tanggal</TableHead>
              <TableHead>Pembeli</TableHead>
              <TableHead>Materi</TableHead>
              <TableHead>Jumlah</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((t) => (
              <TableRow key={t.session_id}>
                <TableCell className="text-xs">{formatDate(t.created_at)}</TableCell>
                <TableCell>{t.user_email || t.user_id}</TableCell>
                <TableCell className="max-w-xs truncate">{t.product_title}</TableCell>
                <TableCell className="font-semibold">{rupiah(t.amount)}</TableCell>
                <TableCell>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${PAY_BADGE[t.payment_status] ?? "bg-slate-100"}`}>
                    {t.payment_status === "paid" ? "Lunas" : t.payment_status === "pending" ? "Menunggu" : t.payment_status}
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

export default function AdminPanel() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.15em] text-rose-600">Panel Admin · Akses Penuh</p>
      <h1 className="mt-1 text-3xl font-extrabold text-slate-900 sm:text-4xl" data-testid="admin-title">Kendali RoboEdu Kids</h1>
      <Tabs defaultValue="ringkasan" className="mt-6">
        <TabsList className="flex-wrap">
          <TabsTrigger value="ringkasan" data-testid="admin-tab-overview">Ringkasan</TabsTrigger>
          <TabsTrigger value="pengguna" data-testid="admin-tab-users">Pengguna & Peran</TabsTrigger>
          <TabsTrigger value="materi" data-testid="admin-tab-products">Semua Materi</TabsTrigger>
          <TabsTrigger value="transaksi" data-testid="admin-tab-transactions">Transaksi</TabsTrigger>
          <TabsTrigger value="event" data-testid="admin-tab-events">Event</TabsTrigger>
          <TabsTrigger value="management" data-testid="admin-tab-management">Management</TabsTrigger>
        </TabsList>
        <TabsContent value="ringkasan" className="mt-5"><Stats /></TabsContent>
        <TabsContent value="pengguna" className="mt-5"><UsersTable /></TabsContent>
        <TabsContent value="materi" className="mt-5"><ProductManager heading="Semua Materi" /></TabsContent>
        <TabsContent value="transaksi" className="mt-5"><Transactions /></TabsContent>
        <TabsContent value="event" className="mt-5"><EventManager /></TabsContent>
        <TabsContent value="management" className="mt-5"><ManagementAdmin /></TabsContent>
      </Tabs>
    </div>
  );
}
