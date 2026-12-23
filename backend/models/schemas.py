"""Pydantic models — mirrored by hand in frontend/src/lib/types.ts."""

import uuid
from datetime import datetime, timezone
from typing import Literal, Optional

from pydantic import BaseModel, Field

ProductType = Literal["ebook", "video", "class", "hardware"]
Facility = Literal["animation", "robot", "class"]
AgeGroup = Literal["5-8", "9-13", "14-18"]


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class ProductIn(BaseModel):
    title: str = Field(min_length=3, max_length=120)
    description: str = Field(min_length=10, max_length=4000)
    type: ProductType
    age_group: AgeGroup
    price: float = Field(ge=0, le=100_000_000)
    cover_url: str = Field(min_length=5)
    content_url: str = Field(default="", max_length=2000)
    published: bool = True
    preview_pages: list[int] = Field(default_factory=list, max_length=10)
    abstract: str = Field(default="", max_length=3000)
    body_html: str = Field(default="", max_length=400_000)
    facility: Facility = "animation"
    meetings: int = Field(default=4, ge=1, le=100)
    duration_min: int = Field(default=60, ge=5, le=480)
    criteria: list[str] = Field(default_factory=list, max_length=10)
    meeting_criteria: list[list[str]] = Field(default_factory=list, max_length=100)
    stock: int = Field(default=0, ge=0, le=1_000_000)


class Product(BaseModel):
    """Public view — never carries content_url."""
    id: str
    title: str
    description: str
    type: ProductType
    age_group: AgeGroup
    price: float
    cover_url: str
    owner_id: str
    teacher_name: str
    published: bool
    created_at: str
    preview_pages: list[int] = []
    abstract: str = ""
    facility: Facility = "animation"
    meetings: int = 4
    duration_min: int = 60
    criteria: list[str] = []
    meeting_criteria: list[list[str]] = []
    stock: int = 0
    sold: int = 0


class ProductFull(Product):
    content_url: str
    body_html: str = ""


class ProductAccess(BaseModel):
    has_access: bool
    reason: Literal["purchased", "free", "staff", "owner", "none", "guest"]
    content_url: Optional[str] = None
    body_html: str = ""


class Me(BaseModel):
    user_id: str
    email: str = ""
    name: str = ""
    role: str
    real_role: str = ""
    age: Optional[int] = None
    region: str = ""
    teacher_request: str = ""
    can_use_hardware: bool = False
    can_use_robot: bool = False
    mgmt_kind: str = ""  # "investor" | "eksekutor" when the email has an active management account


class TeacherApplication(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    birth_date: str = Field(min_length=8, max_length=20)
    address: str = Field(min_length=5, max_length=300)
    whatsapp: str = Field(min_length=8, max_length=20, pattern=r"^\+?[0-9 \-]{8,20}$")
    education: str = Field(min_length=2, max_length=200)
    experience: str = Field(min_length=1, max_length=100)
    certificate_url: str = Field(min_length=8, max_length=1000, pattern=r"^https?://")


class ProfileIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    age: Optional[int] = Field(default=None, ge=3, le=120)
    region: str = Field(default="", max_length=80)


class UserRow(BaseModel):
    user_id: str
    email: str = ""
    name: str = ""
    role: str
    created_at: str = ""
    teacher_request: str = ""
    teacher_application: Optional[TeacherApplication] = None


class UsersPage(BaseModel):
    roles: list[str]
    users: list[UserRow]


class RoleIn(BaseModel):
    role: str


class ForumMessageIn(BaseModel):
    text: str = Field(min_length=1, max_length=2000)


class ForumMessage(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    user_id: str
    author_name: str
    author_role: str
    text: str
    created_at: str = Field(default_factory=now_iso)


class CheckoutIn(BaseModel):
    product_id: str = ""
    product_ids: list[str] = []
    origin_url: str
    method: Literal["card", "ewallet"] = "card"


class CheckoutOut(BaseModel):
    url: str
    session_id: str


class PaymentStatus(BaseModel):
    session_id: str
    status: str
    payment_status: str
    product_id: str = ""
    kind: str = "product"


class Transaction(BaseModel):
    session_id: str
    user_id: str
    user_email: str = ""
    product_id: str = ""
    provider: str = "stripe"
    kind: str = "product"
    product_title: str = ""
    amount: float
    currency: str
    status: str
    payment_status: str
    created_at: str


class AdminStats(BaseModel):
    total_users: int
    total_siswa: int
    total_guru: int
    total_admin: int
    total_products: int
    total_ebooks: int
    total_videos: int
    revenue: float
    paid_count: int
    pending_count: int
