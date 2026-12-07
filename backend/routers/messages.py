"""Direct messages: Admin <-> Teacher and Admin <-> Student. Phone numbers are rejected."""
import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from lib.auth import current_member, effective_role
from lib.db import db
from lib.moderation import PHONE_REJECT, has_phone
from models.schemas import now_iso

router = APIRouter()


class MessageIn(BaseModel):
    text: str = Field(min_length=1, max_length=2000)


class DirectMessage(BaseModel):
    id: str
    from_id: str
    to_id: str
    text: str
    read: bool
    created_at: str


class Contact(BaseModel):
    user_id: str
    name: str
    role: str
    last_text: str = ""
    last_at: str = ""
    unread: int = 0


class Unread(BaseModel):
    count: int


def _is_admin(m: dict) -> bool:
    return m.get("real_role") == "admin"


async def _peer(peer_id: str, m: dict) -> dict:
    p = await db.users.find_one({"user_id": peer_id}, {"_id": 0})
    if not p or p["user_id"] == m["user_id"]:
        raise HTTPException(status_code=404, detail="Pengguna tidak ditemukan")
    if not _is_admin(m) and effective_role(p.get("role")) != "admin":
        raise HTTPException(status_code=403, detail="Pesan hanya bisa dikirim ke Admin")
    return p


@router.get("/inbox", response_model=list[Contact])
async def inbox(m: dict = Depends(current_member)):
    uid = m["user_id"]
    q = {"role": {"$in": ["guru", "siswa"]}} if _is_admin(m) else {"role": "admin"}
    people = await db.users.find(q, {"_id": 0}).to_list(2000)
    out = []
    for p in people:
        pid = p["user_id"]
        pair = {"$or": [{"from_id": uid, "to_id": pid}, {"from_id": pid, "to_id": uid}]}
        last = await db.direct_messages.find_one(pair, {"_id": 0}, sort=[("created_at", -1)])
        unread = await db.direct_messages.count_documents({"from_id": pid, "to_id": uid, "read": False})
        out.append(Contact(user_id=pid, name=p.get("name") or "Pengguna", role=effective_role(p.get("role")),
                           last_text=(last or {}).get("text", "")[:80], last_at=(last or {}).get("created_at", ""), unread=unread))
    out.sort(key=lambda c: (c.last_at or "", c.name), reverse=True)
    return out


@router.get("/inbox/unread", response_model=Unread)
async def unread(m: dict = Depends(current_member)):
    return Unread(count=await db.direct_messages.count_documents({"to_id": m["user_id"], "read": False}))


@router.get("/inbox/{peer_id}", response_model=list[DirectMessage])
async def thread(peer_id: str, m: dict = Depends(current_member)):
    await _peer(peer_id, m)
    uid = m["user_id"]
    await db.direct_messages.update_many({"from_id": peer_id, "to_id": uid, "read": False}, {"$set": {"read": True}})
    pair = {"$or": [{"from_id": uid, "to_id": peer_id}, {"from_id": peer_id, "to_id": uid}]}
    return await db.direct_messages.find(pair, {"_id": 0}).sort("created_at", 1).to_list(1000)


@router.post("/inbox/{peer_id}", response_model=DirectMessage, status_code=201)
async def send(peer_id: str, body: MessageIn, m: dict = Depends(current_member)):
    await _peer(peer_id, m)
    if not _is_admin(m) and has_phone(body.text):
        raise HTTPException(status_code=400, detail=PHONE_REJECT)
    doc = {"id": str(uuid.uuid4()), "from_id": m["user_id"], "to_id": peer_id, "text": body.text.strip(),
           "read": False, "created_at": now_iso()}
    await db.direct_messages.insert_one(dict(doc))
    return doc
