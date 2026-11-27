// Hand-written mirrors of backend/models/schemas.py — keep in sync.
export type ProductType = "ebook" | "video" | "class";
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
}

export interface ProductFull extends Product {
  content_url: string;
}

export interface ProductAccess {
  has_access: boolean;
  reason: "purchased" | "free" | "staff" | "owner" | "none" | "guest";
  content_url: string | null;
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
}

export interface UserRow {
  user_id: string;
  email: string;
  name: string;
  role: Role;
  created_at: string;
  teacher_request: string;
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
}

export interface Transaction {
  session_id: string;
  user_id: string;
  user_email: string;
  product_id: string;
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
  mode: "live" | "upload";
  editor: "block" | "text";
  blocks_json: string;
  code: string;
}

export interface CodingProject extends CodingProjectIn {
  id: string;
  owner_id: string;
  created_at: string;
  updated_at: string;
}

export interface CodingProjectSummary {
  id: string;
  name: string;
  board: CodingBoard;
  mode: "live" | "upload";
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

// Private classes — mirrors backend/routers/classes.py
export type ClassStatus = "requested" | "scheduled" | "active" | "ended" | "declined";

export interface Classroom {
  id: string;
  title: string;
  note: string;
  teacher_id: string;
  teacher_name: string;
  student_id: string;
  student_name: string;
  scheduled_at: string;
  status: ClassStatus;
  created_by: string;
  created_at: string;
  started_at: string;
  ended_at: string;
}

export interface ClassProject {
  blocks_json: string;
  code: string;
  mode: "live" | "upload";
  board: CodingBoard;
  editor: "block" | "text";
}

export interface ClassDetail extends Classroom {
  project: ClassProject;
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
