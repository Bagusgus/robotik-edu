"""Pydantic models — mirrored by hand in frontend/src/lib/types.ts."""

import uuid
from datetime import datetime, timezone
from typing import Literal, Optional

from pydantic import BaseModel, Field

ProductType = Literal["ebook", "video", "class"]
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


class ProductFull(Product):
    content_url: str


class ProductAccess(BaseModel):
    has_access: bool
    reason: Literal["purchased", "free", "staff", "owner", "none", "guest"]
    content_url: Optional[str] = None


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


class CheckoutOut(BaseModel):
    url: str
    session_id: str


class PaymentStatus(BaseModel):
    session_id: str
    status: str
    payment_status: str
    product_id: str


class Transaction(BaseModel):
    session_id: str
    user_id: str
    user_email: str = ""
    product_id: str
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
