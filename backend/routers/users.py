from fastapi import APIRouter, Depends, HTTPException

from lib.auth import IN_ENV, RANK, ROLES, current_member, effective_role, require_role
from lib.db import db
from models.schemas import AdminStats, Me, RoleIn, Transaction, UserRow, UsersPage

router = APIRouter()


@router.get("/me", response_model=Me)
async def me(member: dict = Depends(current_member)):
    return Me(user_id=member["user_id"], email=member.get("email", ""), name=member.get("name", ""), role=member["role"])


@router.get("/users", response_model=UsersPage)
async def list_users(admin: dict = Depends(require_role("admin"))):
    people = await db.users.find(IN_ENV, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return UsersPage(
        roles=[r for r in ROLES if RANK[r] <= RANK[admin["role"]]],
        users=[UserRow(**{**p, "role": effective_role(p.get("role"))}) for p in people],
    )


@router.patch("/users/{user_id}/role")
async def set_role(user_id: str, body: RoleIn, admin: dict = Depends(require_role("admin"))):
    if body.role not in ROLES or RANK[body.role] > RANK[admin["role"]]:
        raise HTTPException(status_code=403, detail="Akses ditolak")
    target = await db.users.find_one({"user_id": user_id, **IN_ENV}, {"_id": 0})
    if target is None:
        raise HTTPException(status_code=404, detail="Pengguna tidak ditemukan")
    if (effective_role(target.get("role")) == "admin" and body.role != "admin"
            and await db.users.count_documents({"role": "admin", **IN_ENV}) <= 1):
        raise HTTPException(status_code=409, detail="Minimal harus ada satu admin")
    await db.users.update_one({"user_id": user_id}, {"$set": {"role": body.role}})
    return {"user_id": user_id, "role": body.role}


@router.get("/admin/stats", response_model=AdminStats)
async def admin_stats(_: dict = Depends(require_role("admin"))):
    roles = {r: await db.users.count_documents({"role": r, **IN_ENV}) for r in ROLES}
    paid = await db.payment_transactions.find({"payment_status": "paid"}, {"_id": 0, "amount": 1}).to_list(10000)
    return AdminStats(
        total_users=sum(roles.values()),
        total_siswa=roles["siswa"], total_guru=roles["guru"], total_admin=roles["admin"],
        total_products=await db.products.count_documents({}),
        total_ebooks=await db.products.count_documents({"type": "ebook"}),
        total_videos=await db.products.count_documents({"type": "video"}),
        revenue=float(sum(p.get("amount", 0) for p in paid)),
        paid_count=len(paid),
        pending_count=await db.payment_transactions.count_documents({"payment_status": {"$ne": "paid"}}),
    )


@router.get("/admin/transactions", response_model=list[Transaction])
async def admin_transactions(_: dict = Depends(require_role("admin"))):
    return await db.payment_transactions.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)
