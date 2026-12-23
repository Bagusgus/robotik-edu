// Hand-written mirrors of backend/models/schemas.py — keep in sync.
export type ProductType = "ebook" | "video" | "class" | "hardware";
export type Facility = "animation" | "robot" | "class";
export type AgeGroup = "5-8" | "9-13" | "14-18";
export type Role = "admin" | "guru" | "siswa";

export interface ProductIn {
  title: string;
  description: string;
  type: ProductType;
  age_group: AgeGroup;
  price: number;
  cover_url: string;
  content_url: string;
  published: boolean;
  preview_pages: number[];
  abstract: string;
  body_html: string;
  facility: Facility;
  meetings: number;
  duration_min: number;
  criteria: string[];
  meeting_criteria: string[][];
  stock: number;
}

export interface Product {
  id: string;
  title: string;
  description: string;
  type: ProductType;
  age_group: AgeGroup;
  price: number;
  cover_url: string;
  owner_id: string;
  teacher_name: string;
  published: boolean;
  created_at: string;
  preview_pages: number[];
  abstract: string;
  facility: Facility;
  meetings: number;
  duration_min: number;
  criteria: string[];
  meeting_criteria: string[][];
  stock: number;
  sold: number;
}

export interface ProductFull extends Product {
  content_url: string;
  body_html: string;
}

export interface ProductAccess {
  has_access: boolean;
  reason: "purchased" | "free" | "staff" | "owner" | "none" | "guest";
  content_url: string | null;
  body_html: string;
}

export interface Me {
  user_id: string;
  email: string;
  name: string;
  role: Role;
  real_role: Role;
  age: number | null;
  region: string;
  teacher_request: string;
  can_use_hardware: boolean;
  can_use_robot: boolean;
  mgmt_kind: string;
}

export interface TeacherApplication {
  name: string;
  birth_date: string;
  address: string;
  whatsapp: string;
  education: string;
  experience: string;
  certificate_url: string;
}

export interface UserRow {
  user_id: string;
  email: string;
  name: string;
  role: Role;
  created_at: string;
  teacher_request: string;
  teacher_application: TeacherApplication | null;
}

export interface UsersPage {
  roles: Role[];
  users: UserRow[];
}

export interface ForumMessage {
  id: string;
  user_id: string;
  author_name: string;
  author_role: string;
  text: string;
  created_at: string;
}

export interface CheckoutOut {
  url: string;
  session_id: string;
}

export interface PaymentStatus {
  session_id: string;
  status: string;
  payment_status: string;
  product_id: string;
  kind: string;
}

export interface Transaction {
  session_id: string;
  user_id: string;
  user_email: string;
  product_id: string;
  provider: string;
  kind: string;
  product_title: string;
  amount: number;
  currency: string;
  status: string;
  payment_status: string;
  created_at: string;
}

export interface AdminStats {
  total_users: number;
  total_siswa: number;
  total_guru: number;
  total_admin: number;
  total_products: number;
  total_ebooks: number;
  total_videos: number;
  revenue: number;
  paid_count: number;
  pending_count: number;
}

// Coding Studio — mirrors backend/routers/coding.py
export type CodingBoard = "uno" | "nano" | "nano_old" | "mega";

export interface CodingProjectIn {
  name: string;
  board: CodingBoard;
  mode: "live" | "upload" | "animation" | "robot";
  editor: "block" | "text";
  blocks_json: string;
  code: string;
}

export interface CodingProject extends CodingProjectIn {
  class_id: string;
  id: string;
  owner_id: string;
  created_at: string;
  updated_at: string;
}

export interface CodingProjectSummary {
  id: string;
  name: string;
  class_id: string;
  board: CodingBoard;
  mode: "live" | "upload" | "animation" | "robot";
  editor: "block" | "text";
  updated_at: string;
}

export interface CompileOut {
  ok: boolean;
  hex: string;
  log: string;
}

export interface ToolchainStatus {
  ready: boolean;
  installing: boolean;
  error: string;
}

// "1 Mentor 4 Murid" room classes — mirrors backend/routers/classes.py
export type ClassStatus = "requested" | "scheduled" | "active" | "ended" | "declined";
export const MAX_STUDENTS = 4;

export interface ClassMember {
  user_id: string;
  name: string;
}

export interface StudentGrade {
  scores: Record<string, number>;
  note: string;
  average: number | null;
}

export interface Classroom {
  id: string;
  title: string;
  note: string;
  teacher_id: string;
  teacher_name: string;
  student_id: string;
  student_name: string;
  students: ClassMember[];
  student_ids: string[];
  scheduled_at: string;
  status: ClassStatus;
  created_by: string;
  created_at: string;
  started_at: string;
  ended_at: string;
  meetings_total: number;
  meetings_done: number;
  duration_min: number;
  criteria: string[];
  meeting_criteria: string[][];
  locked: boolean;
}

export interface ClassSession {
  class_id: string;
  no: number;
  started_at: string;
  ended_at: string;
  grades: Record<string, StudentGrade>;
  average: number | null;
  criteria: string[];
}

export interface Slot { start: string; label: string; used: number; available: boolean }

export interface StudentProgress {
  student_id: string;
  student_name: string;
  class_id: string;
  class_title: string;
  teacher_name: string;
  meetings_done: number;
  meetings_total: number;
  status: string;
  average: number | null;
  sessions: ClassSession[];
}

export interface ClassProject {
  blocks_json: string;
  code: string;
  mode: string;
  board: CodingBoard;
  editor: "block" | "text";
}

export interface ClassDetail extends Classroom {
  /** the mentor's own program (shown to every murid during Tutorial) */
  project: ClassProject;
  /** murid user_id -> that murid's own program */
  projects: Record<string, ClassProject>;
}

export interface ClassMessage {
  id: string;
  class_id: string;
  user_id: string;
  author_name: string;
  author_role: string;
  text: string;
  created_at: string;
}

export interface Person {
  user_id: string;
  name: string;
  email: string;
}

export interface PersonClassStats {
  user_id: string;
  name: string;
  email: string;
  region: string;
  total: number;
  active: number;
  scheduled: number;
  classes: Classroom[];
}

export interface ClassStats {
  students: PersonClassStats[];
  teachers: PersonClassStats[];
}

// Messages — mirrors backend/routers/messages.py
export interface DirectMessage { id: string; from_id: string; to_id: string; text: string; read: boolean; created_at: string }
export interface Contact { user_id: string; name: string; role: Role; last_text: string; last_at: string; unread: number }
export interface Unread { count: number }

// Uploads — backend/routers/uploads.py
export interface UploadOut { id: string; url: string }

// Events — mirrors backend/routers/events.py
export interface EventIn { title: string; description: string; poster_url: string; date: string; time: string; location: string; price: number; published: boolean }
export interface AppEvent extends EventIn { id: string; created_at: string; registrants: number }
export interface Registration { id: string; event_id: string; event_title: string; name: string; address: string; whatsapp: string; email: string; amount: number; payment_status: string; created_at: string }
export interface RegisterOut { registration: Registration; payment_url: string }
export interface PaymentMethods { card: boolean; ewallet: boolean }

// Management dashboard — mirrors backend/routers/management.py
export type MgmtKind = "investor" | "eksekutor";
export interface CapitalSlot { amount: number; date: string; note: string }
export interface MgmtAccountIn { email: string; name: string; kind: MgmtKind; bank_name: string; account_holder: string; permissions: string[]; share_percent: number; capital_slots: CapitalSlot[]; active: boolean }
export interface MgmtAccount extends MgmtAccountIn { id: string; created_at: string; capital_total: number }
export interface ExpenseIn { date: string; category: string; amount: number; note: string }
export interface Expense extends ExpenseIn { id: string; created_at: string }
export interface Phase { name: string; percent: number; end_date: string }
export interface SchemeIn { phases: Phase[] }
export interface Bucket { label: string; count: number; amount: number }
export interface HardwareRow { product_id: string; title: string; sold: number; stock: number; revenue: number }
export interface CashMonth { month: string; inflow: number; outflow: number; net: number; cumulative: number }
export interface InvestorShare { account_id: string; name: string; share_percent: number; capital: number; returned: number; payback_percent: number; profit_after_payback: number; profit_percent: number }
export interface MgmtDashboard {
  account: MgmtAccount | null; permissions: string[]; students_total: number; students_by_package: Bucket[]; hardware: HardwareRow[];
  expenses_by_category: Bucket[]; expenses_total: number; revenue_total: number; net_total: number; cashflow: CashMonth[];
  capital_total: number; payback_percent: number; payback_reached_at: string; current_phase: string; phases: Phase[];
  investor_pool: number; shares: InvestorShare[]; me_share: InvestorShare | null;
}
export interface PublicMonth { month: string; new_students: number; total_students: number }
export interface PublicSummary { enabled: boolean; students_total: number; packages: number; investors: number; payback_percent: number; current_phase: string; growth: PublicMonth[] }
export interface PublicToggle { enabled: boolean }
