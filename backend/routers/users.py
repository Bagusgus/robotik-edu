from fastapi import APIRouter, Depends, HTTPException

from lib.auth import IN_ENV, RANK, ROLES, current_member, effective_role, require_role
from lib.db import db
from routers.management import mgmt_kind_for
from models.schemas import AdminStats, Me, ProfileIn, RoleIn, TeacherApplication, Transaction, UserRow, UsersPage

router = APIRouter()


def require_real_admin(member: dict = Depends(current_member)) -> dict:
    if member.get("real_role") != "admin":
        raise HTTPException(status_code=403, detail="Akses ditolak")
    return {**member, "role": "admin"}


async def _hardware(member: dict) -> bool:
    """Robot mode: Teacher/Admin, or a Student who owns a product whose facility includes Robot (or a private class)."""
    if member["role"] in ("guru", "admin") or member.get("real_role") == "admin":
        return True
    owned = await db.purchases.distinct("product_id", {"user_id": member["user_id"]})
    if not owned:
        return False
    return await db.products.find_one({"id": {"$in": owned}, "$or": [{"facility": {"$in": ["robot", "class"]}}, {"type": "class"}]}) is not None


@router.get("/me", response_model=Me)
async def me(member: dict = Depends(current_member)):
    return Me(user_id=member["user_id"], email=member.get("email", ""), name=member.get("name", ""), role=member["role"],
              real_role=member.get("real_role", member["role"]), age=member.get("age"), region=member.get("region", ""),
              teacher_request=member.get("teacher_request", ""), can_use_hardware=(hw := await _hardware(member)), can_use_robot=hw,
              mgmt_kind=await mgmt_kind_for(member))


@router.put("/me/profile", response_model=Me)
async def update_profile(body: ProfileIn, member: dict = Depends(current_member)):
    await db.users.update_one({"user_id": member["user_id"]}, {"$set": body.model_dump()})
    return await me({**member, **body.model_dump()})


@router.post("/me/teacher-request", response_model=Me)
async def teacher_request(body: TeacherApplication, member: dict = Depends(current_member)):
    if member.get("real_role") != "siswa":
        raise HTTPException(status_code=400, detail="Akun ini sudah Teacher/Admin")
    patch = {"teacher_request": "pending", "teacher_application": body.model_dump()}
    await db.users.update_one({"user_id": member["user_id"]}, {"$set": patch})
    member = {**member, **patch}
    return await me(member)


@router.patch("/me/view-as", response_model=Me)
async def view_as(body: RoleIn, member: dict = Depends(current_member)):
    if member.get("real_role") != "admin" or body.role not in ("admin", "guru", "siswa"):
        raise HTTPException(status_code=403, detail="Hanya Admin yang dapat beralih tampilan")
    await db.users.update_one({"user_id": member["user_id"]}, {"$set": {"view_as": body.role}})
    return await me({**member, "role": body.role})


@router.get("/admin/class-stats")
async def class_stats(_: dict = Depends(require_real_admin)):
    classes = await db.classes.find({}, {"_id": 0, "project": 0}).sort("scheduled_at", -1).to_list(5000)
    people = {p["user_id"]: p for p in await db.users.find({"role": {"$in": ["guru", "siswa"]}}, {"_id": 0}).to_list(5000)}
    out = {"students": [], "teachers": []}
    for uid, p in people.items():
        mine = [c for c in classes if uid == c["teacher_id"] or uid in (c.get("student_ids") or [c.get("student_id")])]
        row = {"user_id": uid, "name": p.get("name") or "Pengguna", "email": p.get("email", ""), "region": p.get("region", ""),
               "total": len(mine), "active": sum(c["status"] == "active" for c in mine),
               "scheduled": sum(c["status"] == "scheduled" for c in mine), "classes": mine}
        out["teachers" if p["role"] == "guru" else "students"].append(row)
    return out


@router.get("/users", response_model=UsersPage)
async def list_users(admin: dict = Depends(require_real_admin)):
    people = await db.users.find(IN_ENV, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return UsersPage(
        roles=[r for r in ROLES if RANK[r] <= RANK[admin["role"]]],
        users=[UserRow(**{**p, "role": effective_role(p.get("role"))}) for p in people],
    )


@router.patch("/users/{user_id}/role")
async def set_role(user_id: str, body: RoleIn, admin: dict = Depends(require_real_admin)):
    if body.role not in ROLES or RANK[body.role] > RANK[admin["role"]]:
        raise HTTPException(status_code=403, detail="Akses ditolak")
    target = await db.users.find_one({"user_id": user_id, **IN_ENV}, {"_id": 0})
    if target is None:
        raise HTTPException(status_code=404, detail="Pengguna tidak ditemukan")
    if (effective_role(target.get("role")) == "admin" and body.role != "admin"
            and await db.users.count_documents({"role": "admin", **IN_ENV}) <= 1):
        raise HTTPException(status_code=409, detail="Minimal harus ada satu admin")
    await db.users.update_one({"user_id": user_id}, {"$set": {"role": body.role, "teacher_request": ""}})
    return {"user_id": user_id, "role": body.role}


@router.get("/admin/stats", response_model=AdminStats)
async def admin_stats(_: dict = Depends(require_real_admin)):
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
async def admin_transactions(_: dict = Depends(require_real_admin)):
    return await db.payment_transactions.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)
