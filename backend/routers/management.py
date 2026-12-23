"""Management dashboard for Investors and Executors (Eksekutor), fully managed by the real Admin.

Money model
- revenue  = every paid payment_transactions row (products, hardware, events)
- expenses = manual gross expenses per category (Admin)
- net      = revenue - expenses, replayed chronologically:
  Stage 1: 100% of net profit goes to investors until the total capital (sum of their capital slots) is returned.
  Next stages: the stage's % of net profit goes to investors until that stage's end date.
  Stage 1 repays each investor pro rata to their capital; later stages pay each investor their share_percent.
"""
import uuid
from datetime import datetime, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr, Field

from lib.auth import current_member
from lib.db import db
from models.schemas import now_iso

router = APIRouter()
Kind = Literal["investor", "eksekutor"]
PERMS = ["students", "hardware", "expenses", "cashflow", "payback", "profit_share", "phases"]
CATEGORIES = ["Iklan", "Operasional Admin", "Sewa Web", "Pengembangan", "Lainnya"]


async def require_real_admin(member: dict = Depends(current_member)) -> dict:
    if member.get("real_role") != "admin":
        raise HTTPException(status_code=403, detail="Khusus Admin")
    return member


# ---------- models ----------
class CapitalSlot(BaseModel):
    amount: float = Field(ge=0, le=1e13)
    date: str = Field(default="", max_length=10)
    note: str = Field(default="", max_length=120)


class AccountIn(BaseModel):
    email: EmailStr
    name: str = Field(min_length=1, max_length=100)
    kind: Kind
    bank_name: str = Field(default="", max_length=80)
    account_holder: str = Field(default="", max_length=100)
    permissions: list[str] = Field(default_factory=lambda: list(PERMS))
    share_percent: float = Field(default=0, ge=0, le=100)
    capital_slots: list[CapitalSlot] = Field(default_factory=list, max_length=10)
    active: bool = True


class Account(AccountIn):
    id: str
    created_at: str
    capital_total: float = 0


class ExpenseIn(BaseModel):
    date: str = Field(min_length=10, max_length=10)
    category: str = Field(min_length=2, max_length=60)
    amount: float = Field(gt=0, le=1e13)
    note: str = Field(default="", max_length=300)


class Expense(ExpenseIn):
    id: str
    created_at: str


class Phase(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    percent: float = Field(ge=0, le=100)
    end_date: str = Field(default="", max_length=10)  # stage 1 ends when capital is returned (date optional)


class SchemeIn(BaseModel):
    phases: list[Phase] = Field(min_length=1, max_length=10)


class Bucket(BaseModel):
    label: str
    count: int
    amount: float = 0


class HardwareRow(BaseModel):
    product_id: str
    title: str
    sold: int
    stock: int
    revenue: float


class Month(BaseModel):
    month: str
    inflow: float
    outflow: float
    net: float
    cumulative: float


class InvestorShare(BaseModel):
    account_id: str
    name: str
    share_percent: float
    capital: float
    returned: float
    payback_percent: float
    profit_after_payback: float
    profit_percent: float  # profit after payback as % of capital


class Dashboard(BaseModel):
    account: Optional[Account] = None
    permissions: list[str]
    students_total: int = 0
    students_by_package: list[Bucket] = []
    hardware: list[HardwareRow] = []
    expenses_by_category: list[Bucket] = []
    expenses_total: float = 0
    revenue_total: float = 0
    net_total: float = 0
    cashflow: list[Month] = []
    capital_total: float = 0
    payback_percent: float = 0
    payback_reached_at: str = ""
    current_phase: str = ""
    phases: list[Phase] = []
    investor_pool: float = 0
    shares: list[InvestorShare] = []
    me_share: Optional[InvestorShare] = None


# ---------- helpers ----------
def _capital(a: dict) -> float:
    return float(sum(s.get("amount", 0) for s in a.get("capital_slots") or []))


async def mgmt_kind_for(member: dict) -> str:
    email = (member.get("email") or "").lower()
    if not email:
        return ""
    a = await db.mgmt_accounts.find_one({"email": email, "active": True}, {"_id": 0, "kind": 1})
    return a["kind"] if a else ""


async def _scheme() -> list[dict]:
    doc = await db.settings.find_one({"id": "profit_scheme"}, {"_id": 0})
    return (doc or {}).get("phases") or [{"name": "Tahap 1 · Balik modal", "percent": 100, "end_date": ""}, {"name": "Tahap 2", "percent": 30, "end_date": ""}]


async def _compute(viewer: Optional[dict]) -> Dashboard:
    perms = PERMS if viewer is None else [p for p in viewer.get("permissions") or [] if p in PERMS]
    d = Dashboard(account=Account(**viewer, capital_total=_capital(viewer)) if viewer else None, permissions=perms)

    # students per package (distinct buyers per product)
    rows = await db.purchases.aggregate([{"$group": {"_id": "$product_id", "users": {"$addToSet": "$user_id"}}}]).to_list(1000)
    titles = {p["id"]: p["title"] for p in await db.products.find({}, {"_id": 0, "id": 1, "title": 1}).to_list(2000)}
    d.students_by_package = sorted([Bucket(label=titles.get(r["_id"], r["_id"]), count=len(r["users"])) for r in rows], key=lambda b: -b.count)
    d.students_total = len(await db.purchases.distinct("user_id"))

    for p in await db.products.find({"type": "hardware"}, {"_id": 0}).to_list(500):
        sales = await db.hardware_sales.find({"product_id": p["id"]}, {"_id": 0}).to_list(100000)
        d.hardware.append(HardwareRow(product_id=p["id"], title=p["title"], sold=sum(s["qty"] for s in sales), stock=int(p.get("stock", 0)),
                                      revenue=float(sum(s["qty"] * s.get("price", 0) for s in sales))))

    expenses = await db.mgmt_expenses.find({"deleted": {"$ne": True}}, {"_id": 0}).to_list(100000)
    cats: dict[str, float] = {}
    for e in expenses:
        cats[e["category"]] = cats.get(e["category"], 0) + e["amount"]
    d.expenses_by_category = [Bucket(label=k, count=sum(1 for e in expenses if e["category"] == k), amount=v) for k, v in sorted(cats.items(), key=lambda x: -x[1])]
    d.expenses_total = float(sum(cats.values()))

    txs = await db.payment_transactions.find({"payment_status": "paid"}, {"_id": 0, "amount": 1, "updated_at": 1, "created_at": 1}).to_list(100000)
    d.revenue_total = float(sum(t.get("amount", 0) for t in txs))
    d.net_total = d.revenue_total - d.expenses_total

    events = [((t.get("updated_at") or t.get("created_at") or "")[:10], float(t.get("amount", 0))) for t in txs]
    events += [(e["date"], -float(e["amount"])) for e in expenses]
    events.sort(key=lambda x: x[0])
    months: dict[str, list[float]] = {}
    for day, amt in events:
        m = months.setdefault(day[:7], [0.0, 0.0])
        m[0 if amt >= 0 else 1] += abs(amt)
    cum = 0.0
    for k in sorted(months):
        inflow, outflow = months[k]
        cum += inflow - outflow
        d.cashflow.append(Month(month=k, inflow=inflow, outflow=outflow, net=inflow - outflow, cumulative=cum))

    investors = await db.mgmt_accounts.find({"kind": "investor", "active": True}, {"_id": 0}).to_list(1000)
    d.capital_total = float(sum(_capital(a) for a in investors))
    phases = await _scheme()
    d.phases = [Phase(**p) for p in phases]

    # replay chronologically: stage 1 until capital returned, then dated stages
    returned, pool, cum = 0.0, 0.0, 0.0
    later = sorted(phases[1:], key=lambda p: p.get("end_date") or "9999")
    for day, amt in events:
        cum += amt
        if returned < d.capital_total:
            returned = min(max(cum, 0) * phases[0]["percent"] / 100, d.capital_total)
            if returned < d.capital_total:
                continue
            d.payback_reached_at = d.payback_reached_at or day
            amt = cum - d.capital_total * 100 / max(phases[0]["percent"], 1e-9)  # profit left after the capital is back
            if amt <= 0:
                continue
        ph = next((p for p in later if not p.get("end_date") or day <= p["end_date"]), None)
        if ph:
            pool += amt * ph["percent"] / 100
    d.payback_percent = round(returned / d.capital_total * 100, 2) if d.capital_total else 0
    d.investor_pool = round(max(pool, 0), 2)
    today = datetime.now(timezone.utc).date().isoformat()
    if returned < d.capital_total or not d.capital_total:
        d.current_phase = phases[0]["name"]
    else:
        cur = next((p for p in later if not p.get("end_date") or today <= p["end_date"]), None)
        d.current_phase = cur["name"] if cur else "Skema selesai"

    for a in investors:
        cap = _capital(a)
        share = a.get("share_percent", 0) / 100
        ret = round(returned * cap / d.capital_total, 2) if d.capital_total else 0  # capital comes back pro rata
        prof = round(d.investor_pool * share, 2)
        d.shares.append(InvestorShare(account_id=a["id"], name=a["name"], share_percent=a.get("share_percent", 0), capital=cap, returned=ret,
                                      payback_percent=round(min(ret / cap * 100, 100), 2) if cap else 0, profit_after_payback=prof,
                                      profit_percent=round(prof / cap * 100, 2) if cap else 0))
    if viewer and viewer["kind"] == "investor":
        d.me_share = next((s for s in d.shares if s.account_id == viewer["id"]), None)
    return d


def _redact(d: Dashboard) -> Dashboard:
    """Keep only what the account is allowed to see; investors never see other investors' rows."""
    p = set(d.permissions)
    if "students" not in p:
        d.students_total, d.students_by_package = 0, []
    if "hardware" not in p:
        d.hardware = []
    if "expenses" not in p:
        d.expenses_by_category, d.expenses_total = [], 0
    if "cashflow" not in p:
        d.cashflow, d.revenue_total, d.net_total = [], 0, 0
    if "payback" not in p:
        d.payback_percent, d.capital_total, d.payback_reached_at = 0, 0, ""
    if "phases" not in p:
        d.phases, d.current_phase = [], ""
    if "profit_share" not in p:
        d.investor_pool, d.me_share = 0, None
    d.shares = []
    if d.account:
        d.account.capital_slots = d.account.capital_slots if d.account.kind == "investor" else []
    return d


# ---------- viewer ----------
@router.get("/management/dashboard", response_model=Dashboard)
async def my_dashboard(member: dict = Depends(current_member)):
    email = (member.get("email") or "").lower()
    acc = await db.mgmt_accounts.find_one({"email": email, "active": True}, {"_id": 0}) if email else None
    if acc and member.get("real_role") != "guru":
        return _redact(await _compute(acc))
    if member.get("real_role") == "admin":
        return await _compute(None)
    raise HTTPException(status_code=403, detail="Dashboard hanya untuk Investor, Eksekutor, dan Admin")


@router.get("/admin/management/preview/{account_id}", response_model=Dashboard)
async def preview(account_id: str, _: dict = Depends(require_real_admin)):
    acc = await db.mgmt_accounts.find_one({"id": account_id}, {"_id": 0})
    if not acc:
        raise HTTPException(status_code=404, detail="Akun tidak ditemukan")
    return _redact(await _compute(acc))


# ---------- admin: accounts ----------
def _norm(body: AccountIn) -> dict:
    d = body.model_dump()
    d["email"] = str(body.email).lower()
    d["permissions"] = [p for p in d["permissions"] if p in PERMS]
    if d["kind"] != "investor":
        d["share_percent"], d["capital_slots"] = 0, []
    return d


async def _check_shares(exclude: str, d: dict):
    if d["kind"] != "investor":
        return
    others = await db.mgmt_accounts.find({"kind": "investor", "active": True, "id": {"$ne": exclude}}, {"_id": 0, "share_percent": 1}).to_list(1000)
    if d["active"] and sum(o.get("share_percent", 0) for o in others) + d["share_percent"] > 100.0001:
        raise HTTPException(status_code=400, detail="Total persentase bagi hasil semua investor melebihi 100%")


@router.get("/admin/management/accounts", response_model=list[Account])
async def list_accounts(_: dict = Depends(require_real_admin)):
    docs = await db.mgmt_accounts.find({"deleted": {"$ne": True}}, {"_id": 0}).sort("created_at", 1).to_list(5000)
    return [{**a, "capital_total": _capital(a)} for a in docs]


@router.post("/admin/management/accounts", response_model=Account, status_code=201)
async def create_account(body: AccountIn, _: dict = Depends(require_real_admin)):
    d = _norm(body)
    if await db.mgmt_accounts.find_one({"email": d["email"]}):
        raise HTTPException(status_code=409, detail="Email sudah terdaftar sebagai akun management")
    await _check_shares("", d)
    doc = {**d, "id": str(uuid.uuid4()), "created_at": now_iso()}
    await db.mgmt_accounts.insert_one(dict(doc))
    return {**doc, "capital_total": _capital(doc)}


@router.put("/admin/management/accounts/{account_id}", response_model=Account)
async def update_account(account_id: str, body: AccountIn, _: dict = Depends(require_real_admin)):
    d = _norm(body)
    if await db.mgmt_accounts.find_one({"email": d["email"], "id": {"$ne": account_id}, "deleted": {"$ne": True}}):
        raise HTTPException(status_code=409, detail="Email sudah dipakai akun lain")
    await _check_shares(account_id, d)
    doc = await db.mgmt_accounts.find_one_and_update({"id": account_id, "deleted": {"$ne": True}}, {"$set": d}, projection={"_id": 0}, return_document=True)
    if not doc:
        raise HTTPException(status_code=404, detail="Akun tidak ditemukan")
    return {**doc, "capital_total": _capital(doc)}


@router.delete("/admin/management/accounts/{account_id}", status_code=204)
async def delete_account(account_id: str, _: dict = Depends(require_real_admin)):
    """Soft delete: the account stops working, history stays."""
    res = await db.mgmt_accounts.update_one({"id": account_id, "deleted": {"$ne": True}}, {"$set": {"deleted": True, "active": False, "email": f"deleted:{account_id}"}})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Akun tidak ditemukan")


# ---------- admin: expenses ----------
@router.get("/admin/management/expenses", response_model=list[Expense])
async def list_expenses(_: dict = Depends(require_real_admin)):
    return await db.mgmt_expenses.find({"deleted": {"$ne": True}}, {"_id": 0}).sort("date", -1).to_list(100000)


@router.post("/admin/management/expenses", response_model=Expense, status_code=201)
async def add_expense(body: ExpenseIn, _: dict = Depends(require_real_admin)):
    doc = {**body.model_dump(), "id": str(uuid.uuid4()), "created_at": now_iso()}
    await db.mgmt_expenses.insert_one(dict(doc))
    return doc


@router.put("/admin/management/expenses/{expense_id}", response_model=Expense)
async def edit_expense(expense_id: str, body: ExpenseIn, _: dict = Depends(require_real_admin)):
    doc = await db.mgmt_expenses.find_one_and_update({"id": expense_id, "deleted": {"$ne": True}}, {"$set": body.model_dump()}, projection={"_id": 0}, return_document=True)
    if not doc:
        raise HTTPException(status_code=404, detail="Pengeluaran tidak ditemukan")
    return doc


@router.delete("/admin/management/expenses/{expense_id}", status_code=204)
async def delete_expense(expense_id: str, _: dict = Depends(require_real_admin)):
    res = await db.mgmt_expenses.update_one({"id": expense_id, "deleted": {"$ne": True}}, {"$set": {"deleted": True}})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Pengeluaran tidak ditemukan")


# ---------- admin: profit-sharing scheme ----------
@router.get("/admin/management/scheme", response_model=SchemeIn)
async def get_scheme(_: dict = Depends(require_real_admin)):
    return SchemeIn(phases=[Phase(**p) for p in await _scheme()])


@router.put("/admin/management/scheme", response_model=SchemeIn)
async def put_scheme(body: SchemeIn, _: dict = Depends(require_real_admin)):
    ends = [p.end_date for p in body.phases[1:] if p.end_date]
    if ends != sorted(ends):
        raise HTTPException(status_code=400, detail="Tanggal berakhir tiap tahap harus berurutan")
    await db.settings.update_one({"id": "profit_scheme"}, {"$set": {"id": "profit_scheme", "phases": [p.model_dump() for p in body.phases]}}, upsert=True)
    return body
