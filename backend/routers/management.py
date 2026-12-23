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


# ---------- monthly PDF report ----------
def _rp(n: float) -> str:
    return f"{'-' if n < 0 else ''}Rp {abs(round(n)):,.0f}".replace(",", ".")


async def _viewer_dashboard(member: dict) -> Dashboard:
    email = (member.get("email") or "").lower()
    acc = await db.mgmt_accounts.find_one({"email": email, "active": True}, {"_id": 0}) if email else None
    if acc and member.get("real_role") != "guru":
        return _redact(await _compute(acc))
    if member.get("real_role") == "admin":
        return await _compute(None)
    raise HTTPException(status_code=403, detail="Laporan hanya untuk Investor, Eksekutor, dan Admin")


@router.get("/management/report")
async def monthly_report(month: str, member: dict = Depends(current_member)):
    from io import BytesIO

    from fastapi.responses import Response
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    if len(month) != 7 or month[4] != "-":
        raise HTTPException(status_code=400, detail="Format bulan YYYY-MM")
    d = await _viewer_dashboard(member)
    p = set(d.permissions)
    st = getSampleStyleSheet()
    h = st["Heading2"]
    body = st["BodyText"]
    story = [Paragraph("RoboEdu Kids — Laporan Keuangan Bulanan", st["Title"]),
             Paragraph(f"Periode: <b>{month}</b> · Dicetak: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M')} UTC", body)]
    if d.account:
        story.append(Paragraph(f"Untuk: <b>{d.account.name}</b> ({'Investor' if d.account.kind == 'investor' else 'Eksekutor'}) · "
                               f"Rekening pencairan: {d.account.bank_name or '-'} a.n. {d.account.account_holder or '-'}", body))
    story.append(Spacer(1, 6 * mm))

    def table(rows, widths=None, money_cols=()):
        t = Table(rows, colWidths=widths, hAlign="LEFT")
        t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#4F46E5")), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                               ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"), ("FONTSIZE", (0, 0), (-1, -1), 9),
                               ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F1F5F9")]),
                               ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#CBD5E1")), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                               *[("ALIGN", (c, 1), (c, -1), "RIGHT") for c in money_cols]]))
        return t

    if "cashflow" in p:
        m = next((x for x in d.cashflow if x.month == month), None)
        story += [Paragraph("Arus kas bulan ini", h), table([["Pemasukan", "Pengeluaran", "Bersih", "Kumulatif"],
                  [_rp(m.inflow if m else 0), _rp(m.outflow if m else 0), _rp(m.net if m else 0), _rp(m.cumulative if m else 0)]],
                  [42 * mm] * 4, (0, 1, 2, 3)), Spacer(1, 4 * mm)]
        story += [Paragraph("Riwayat arus kas", h), table([["Bulan", "Masuk", "Keluar", "Bersih", "Kumulatif"]] +
                  [[x.month, _rp(x.inflow), _rp(x.outflow), _rp(x.net), _rp(x.cumulative)] for x in d.cashflow if x.month <= month] or [["-"] * 5],
                  [28 * mm, 36 * mm, 36 * mm, 36 * mm, 36 * mm], (1, 2, 3, 4)), Spacer(1, 4 * mm)]
    if "expenses" in p:
        exp = await db.mgmt_expenses.find({"deleted": {"$ne": True}, "date": {"$regex": f"^{month}"}}, {"_id": 0}).to_list(10000)
        cats: dict[str, float] = {}
        for e in exp:
            cats[e["category"]] = cats.get(e["category"], 0) + e["amount"]
        story += [Paragraph("Pengeluaran per kategori (bulan ini)", h),
                  table([["Kategori", "Jumlah"]] + [[k, _rp(v)] for k, v in cats.items()] + [["Total", _rp(sum(cats.values()))]], [90 * mm, 50 * mm], (1,)),
                  Spacer(1, 4 * mm)]
    if "students" in p:
        story += [Paragraph(f"Siswa per paket (total {d.students_total})", h),
                  table([["Paket", "Siswa"]] + [[b.label[:60], str(b.count)] for b in d.students_by_package] or [["-", "0"]], [120 * mm, 30 * mm], (1,)),
                  Spacer(1, 4 * mm)]
    if "hardware" in p and d.hardware:
        story += [Paragraph("Hardware", h), table([["Produk", "Terjual", "Stok", "Pendapatan"]] +
                  [[x.title[:50], str(x.sold), str(x.stock), _rp(x.revenue)] for x in d.hardware], [80 * mm, 22 * mm, 22 * mm, 40 * mm], (1, 2, 3)),
                  Spacer(1, 4 * mm)]
    if "payback" in p:
        pb = d.me_share.payback_percent if d.me_share else d.payback_percent
        rows = [["Progress balik modal", f"{pb:.2f}%"], ["Tahap berjalan", d.current_phase or "-"]]
        if d.me_share:
            rows += [["Modal disetor", _rp(d.me_share.capital)], ["Modal kembali", _rp(d.me_share.returned)]]
        if "profit_share" in p and pb >= 100:
            rows += [["Bagi hasil", _rp(d.me_share.profit_after_payback if d.me_share else d.investor_pool)]]
            if d.me_share:
                rows += [["Imbal hasil dari modal", f"{d.me_share.profit_percent:.2f}%"]]
        story += [Paragraph("Balik modal & bagi hasil (posisi saat dicetak)", h), table([["Keterangan", "Nilai"]] + rows, [90 * mm, 60 * mm], (1,))]
    story += [Spacer(1, 8 * mm), Paragraph("Laporan ini dibuat otomatis oleh sistem RoboEdu Kids dari transaksi lunas dan pengeluaran yang dicatat Admin.", st["Italic"])]
    buf = BytesIO()
    SimpleDocTemplate(buf, pagesize=A4, leftMargin=16 * mm, rightMargin=16 * mm, topMargin=16 * mm, bottomMargin=16 * mm, title=f"Laporan {month}").build(story)
    return Response(buf.getvalue(), media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="laporan-roboedu-{month}.pdf"'})


# ---------- public transparency page ----------
class PublicMonth(BaseModel):
    month: str
    new_students: int
    total_students: int


class PublicSummary(BaseModel):
    enabled: bool
    students_total: int = 0
    packages: int = 0
    investors: int = 0
    payback_percent: float = 0
    current_phase: str = ""
    growth: list[PublicMonth] = []


class PublicToggle(BaseModel):
    enabled: bool


@router.get("/public/transparency", response_model=PublicSummary)
async def public_transparency():
    cfg = await db.settings.find_one({"id": "public_transparency"}, {"_id": 0}) or {}
    if not cfg.get("enabled"):
        return PublicSummary(enabled=False)
    d = await _compute(None)
    first: dict[str, str] = {}
    async for p in db.purchases.find({}, {"_id": 0, "user_id": 1, "created_at": 1}):
        m = (p.get("created_at") or "")[:7]
        if m and (p["user_id"] not in first or m < first[p["user_id"]]):
            first[p["user_id"]] = m
    per: dict[str, int] = {}
    for m in first.values():
        per[m] = per.get(m, 0) + 1
    total, growth = 0, []
    for m in sorted(per):
        total += per[m]
        growth.append(PublicMonth(month=m, new_students=per[m], total_students=total))
    return PublicSummary(enabled=True, students_total=d.students_total, packages=len(d.students_by_package),
                         investors=await db.mgmt_accounts.count_documents({"kind": "investor", "active": True}),
                         payback_percent=d.payback_percent, current_phase=d.current_phase, growth=growth)


@router.get("/admin/management/public", response_model=PublicToggle)
async def get_public(_: dict = Depends(require_real_admin)):
    cfg = await db.settings.find_one({"id": "public_transparency"}, {"_id": 0}) or {}
    return PublicToggle(enabled=bool(cfg.get("enabled")))


@router.put("/admin/management/public", response_model=PublicToggle)
async def put_public(body: PublicToggle, _: dict = Depends(require_real_admin)):
    await db.settings.update_one({"id": "public_transparency"}, {"$set": {"id": "public_transparency", "enabled": body.enabled}}, upsert=True)
    return body
