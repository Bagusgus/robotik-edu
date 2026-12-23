import { Routes, Route, Link } from "react-router-dom";
import ClerkAuthProvider from "@/components/auth/ClerkAuthProvider";
import Layout from "@/components/Layout";
import RequireRole from "@/components/RequireRole";
import Home from "@/pages/Home";
import Catalog from "@/pages/Catalog";
import ProductDetail from "@/pages/ProductDetail";
import { SignInPage, SignUpPage } from "@/pages/AuthPages";
import LearningRoom from "@/pages/LearningRoom";
import Cart from "@/pages/Cart";
import Profile from "@/pages/Profile";
import Welcome from "@/pages/Welcome";
import TeacherStudio from "@/pages/TeacherStudio";
import AdminPanel from "@/pages/AdminPanel";
import PaymentSuccess from "@/pages/PaymentSuccess";
import CodingStudio from "@/pages/CodingStudio";
import Classes from "@/pages/Classes";
import ClassRoom from "@/pages/ClassRoom";
import { ExclusiveGuard } from "@/components/AppTabs";
import ManagementDashboard from "@/pages/Management";
import Transparency from "@/pages/Transparency";
import ArticleEditor from "@/pages/ArticleEditor";
import Inbox from "@/pages/Inbox";
import EventPage from "@/pages/Events";

function NotFound() {
  return (
    <div className="mx-auto max-w-lg px-4 py-24 text-center" data-testid="not-found">
      <h1 className="text-4xl font-extrabold">404</h1>
      <p className="mt-2 text-slate-600">Halaman tidak ditemukan.</p>
      <Link to="/" className="mt-4 inline-block font-semibold text-indigo-600 hover:underline">Kembali ke Beranda</Link>
    </div>
  );
}

export default function App() {
  return (
    <ClerkAuthProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Home />} />
          <Route path="/katalog" element={<Catalog />} />
          <Route path="/produk/:id" element={<ProductDetail />} />
          <Route path="/sign-in/*" element={<SignInPage />} />
          <Route path="/sign-up/*" element={<SignUpPage />} />
          <Route path="/belajar" element={<RequireRole roles={["siswa", "guru", "admin"]}><LearningRoom /></RequireRole>} />
          <Route path="/kelas" element={<RequireRole roles={["siswa", "guru", "admin"]}><Classes /></RequireRole>} />
          <Route path="/kelas/:id" element={<RequireRole roles={["siswa", "guru", "admin"]}><ExclusiveGuard><ClassRoom /></ExclusiveGuard></RequireRole>} />
          <Route path="/guru" element={<RequireRole roles={["guru", "admin"]}><TeacherStudio /></RequireRole>} />
          <Route path="/guru/tulis" element={<RequireRole roles={["guru", "admin"]}><ArticleEditor /></RequireRole>} />
          <Route path="/guru/tulis/:id" element={<RequireRole roles={["guru", "admin"]}><ArticleEditor /></RequireRole>} />
          <Route path="/pesan" element={<RequireRole roles={["siswa", "guru", "admin"]}><Inbox /></RequireRole>} />
          <Route path="/event/:id" element={<EventPage />} />
          <Route path="/dashboard" element={<RequireRole roles={["siswa", "guru", "admin"]}><ManagementDashboard /></RequireRole>} />
          <Route path="/transparansi" element={<Transparency />} />
          <Route path="/admin" element={<RequireRole roles={["admin"]}><AdminPanel /></RequireRole>} />
          <Route path="/coding" element={<ExclusiveGuard><CodingStudio /></ExclusiveGuard>} />
          <Route path="/keranjang" element={<RequireRole roles={["siswa", "guru", "admin"]}><Cart /></RequireRole>} />
          <Route path="/profil" element={<RequireRole roles={["siswa", "guru", "admin"]}><Profile /></RequireRole>} />
          <Route path="/selamat-datang" element={<RequireRole roles={["siswa", "guru", "admin"]}><Welcome /></RequireRole>} />
          <Route path="/pembayaran/sukses" element={<PaymentSuccess />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </ClerkAuthProvider>
  );
}
