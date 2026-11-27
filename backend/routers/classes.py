"""Private 1:1 classes (guru + siswa), chat, and the live WebSocket room
(WebRTC voice signalling, collaborative Coding Studio, remote run/upload, admin observer)."""

import json
import logging
import uuid
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field

from clerk_auth import verify_session_token
from lib.auth import current_member, effective_role
from lib.db import db
from models.schemas import now_iso

router = APIRouter()
logger = logging.getLogger(__name__)

Status = Literal["requested", "scheduled", "active", "ended", "declined"]


class ClassCreate(BaseModel):
    title: str = Field(min_length=3, max_length=120)
    scheduled_at: str = Field(default="", max_length=40)
    student_id: Optional[str] = None  # guru / admin
    teacher_id: Optional[str] = None  # siswa / admin
    note: str = Field(default="", max_length=500)


class Classroom(BaseModel):
    id: str
    title: str
    note: str = ""
    teacher_id: str
    teacher_name: str
    student_id: str
    student_name: str
    scheduled_at: str
    status: Status
    created_by: str
    created_at: str
    started_at: str = ""
    ended_at: str = ""


class ClassProject(BaseModel):
    blocks_json: str = ""
    code: str = ""
    mode: str = "live"
    board: str = "uno"
    editor: str = "block"


class ClassDetail(Classroom):
    project: ClassProject = ClassProject()


class ClassMessage(BaseModel):
    id: str
    class_id: str
    user_id: str
    author_name: str
    author_role: str
    text: str
    created_at: str


class Person(BaseModel):
    user_id: str
    name: str
    email: str = ""


async def grant_product(user_id: str, product: dict, session_id: str) -> None:
    """Record ownership; a class product also opens a private class with its teacher."""
    res = await db.purchases.update_one(
        {"user_id": user_id, "product_id": product["id"]},
        {"$setOnInsert": {"user_id": user_id, "product_id": product["id"], "session_id": session_id, "created_at": now_iso()}},
        upsert=True,
    )
    if product["type"] != "class" or not res.upserted_id:
        return
    student = await db.users.find_one({"user_id": user_id}, {"_id": 0}) or {}
    await db.classes.insert_one({
        "id": str(uuid.uuid4()), "title": product["title"], "note": "", "scheduled_at": "",
        "teacher_id": product["owner_id"], "teacher_name": product.get("teacher_name", "Teacher"),
        "student_id": user_id, "student_name": student.get("name") or "Student", "product_id": product["id"],
        "status": "scheduled", "created_by": "purchase", "created_at": now_iso(), "started_at": "", "ended_at": "",
        "project": ClassProject().model_dump(),
    })


class ScheduleIn(BaseModel):
    scheduled_at: str = Field(min_length=10, max_length=40)


def _can_view(c: dict, m: dict) -> bool:
    return m["role"] == "admin" or m["user_id"] in (c["teacher_id"], c["student_id"])


async def _get(class_id: str, m: dict) -> dict:
    c = await db.classes.find_one({"id": class_id}, {"_id": 0})
    if not c or not _can_view(c, m):
        raise HTTPException(status_code=404, detail="Kelas tidak ditemukan")
    return c


async def _person(user_id: str, role: str) -> dict:
    p = await db.users.find_one({"user_id": user_id}, {"_id": 0})
    if not p or effective_role(p.get("role")) != role:
        raise HTTPException(status_code=400, detail=f"{'Guru' if role == 'guru' else 'Siswa'} tidak valid")
    return p


@router.get("/directory", response_model=list[Person])
async def directory(role: Literal["guru", "siswa"], m: dict = Depends(current_member)):
    if m["role"] == role and m["role"] != "admin":
        raise HTTPException(status_code=403, detail="Akses ditolak")
    people = await db.users.find({"role": role}, {"_id": 0}).sort("name", 1).to_list(1000)
    show_email = m["role"] != "siswa"
    return [Person(user_id=p["user_id"], name=p.get("name") or "Pengguna", email=p.get("email", "") if show_email else "") for p in people]


@router.get("/classes", response_model=list[Classroom])
async def list_classes(m: dict = Depends(current_member)):
    q = {} if m["role"] == "admin" else {"$or": [{"teacher_id": m["user_id"]}, {"student_id": m["user_id"]}]}
    return await db.classes.find(q, {"_id": 0, "project": 0}).sort("scheduled_at", -1).to_list(500)


@router.post("/classes", response_model=Classroom, status_code=201)
async def create_class(body: ClassCreate, m: dict = Depends(current_member)):
    if m["role"] == "guru":
        teacher, student = m, await _person(body.student_id or "", "siswa")
        status = "scheduled"
    elif m["role"] == "siswa":
        teacher, student = await _person(body.teacher_id or "", "guru"), m
        status = "requested"
    else:
        teacher, student = await _person(body.teacher_id or "", "guru"), await _person(body.student_id or "", "siswa")
        status = "scheduled"
    doc = {
        "id": str(uuid.uuid4()), "title": body.title, "note": body.note, "scheduled_at": body.scheduled_at,
        "teacher_id": teacher["user_id"], "teacher_name": teacher.get("name") or "Teacher",
        "student_id": student["user_id"], "student_name": student.get("name") or "Student",
        "status": status, "created_by": m["role"], "created_at": now_iso(), "started_at": "", "ended_at": "",
        "project": ClassProject().model_dump(),
    }
    await db.classes.insert_one(doc)
    doc.pop("_id", None)
    return doc


@router.get("/classes/{class_id}", response_model=ClassDetail)
async def get_class(class_id: str, m: dict = Depends(current_member)):
    return await _get(class_id, m)


async def _transition(class_id: str, m: dict, allowed_from: set[str], to: str, who: set[str]) -> dict:
    c = await _get(class_id, m)
    is_teacher = c["teacher_id"] == m["user_id"]
    if not ((is_teacher and "teacher" in who) or (m["role"] == "admin" and "admin" in who)):
        raise HTTPException(status_code=403, detail="Akses ditolak")
    if c["status"] not in allowed_from:
        raise HTTPException(status_code=409, detail="Status kelas tidak sesuai")
    patch = {"status": to}
    if to == "active":
        patch["started_at"] = now_iso()
    if to == "ended":
        patch["ended_at"] = now_iso()
    await db.classes.update_one({"id": class_id}, {"$set": patch})
    c.update(patch)
    await rooms.broadcast(class_id, {"type": "class_status", "status": to})
    c.pop("project", None)
    return c


@router.post("/classes/{class_id}/accept", response_model=Classroom)
async def accept_class(class_id: str, m: dict = Depends(current_member)):
    return await _transition(class_id, m, {"requested"}, "scheduled", {"teacher", "admin"})


@router.post("/classes/{class_id}/decline", response_model=Classroom)
async def decline_class(class_id: str, m: dict = Depends(current_member)):
    return await _transition(class_id, m, {"requested", "scheduled"}, "declined", {"teacher", "admin"})


@router.post("/classes/{class_id}/start", response_model=Classroom)
async def start_class(class_id: str, m: dict = Depends(current_member)):
    return await _transition(class_id, m, {"scheduled"}, "active", {"teacher", "admin"})


@router.patch("/classes/{class_id}/schedule", response_model=Classroom)
async def schedule_class(class_id: str, body: ScheduleIn, m: dict = Depends(current_member)):
    c = await _get(class_id, m)
    if c["teacher_id"] != m["user_id"] and m["role"] != "admin":
        raise HTTPException(status_code=403, detail="Akses ditolak")
    await db.classes.update_one({"id": class_id}, {"$set": {"scheduled_at": body.scheduled_at}})
    c["scheduled_at"] = body.scheduled_at
    c.pop("project", None)
    return c


@router.post("/classes/{class_id}/end", response_model=Classroom)
async def end_class(class_id: str, m: dict = Depends(current_member)):
    return await _transition(class_id, m, {"active"}, "ended", {"teacher", "admin"})


@router.get("/classes/{class_id}/messages", response_model=list[ClassMessage])
async def class_messages(class_id: str, m: dict = Depends(current_member)):
    await _get(class_id, m)
    return await db.class_messages.find({"class_id": class_id}, {"_id": 0}).sort("created_at", 1).to_list(1000)


# ---------------- live room ----------------
class Rooms:
    def __init__(self):
        self.rooms: dict[str, dict[str, dict]] = {}  # class_id -> peer_id -> {ws, user_id, name, role}

    def peers(self, class_id: str) -> list[dict]:
        return [{"peer_id": pid, "user_id": p["user_id"], "name": p["name"], "role": p["role"]}
                for pid, p in self.rooms.get(class_id, {}).items()]

    async def send(self, ws: WebSocket, msg: dict):
        try:
            await ws.send_text(json.dumps(msg))
        except Exception:
            pass

    async def broadcast(self, class_id: str, msg: dict, exclude: str | None = None):
        for pid, p in list(self.rooms.get(class_id, {}).items()):
            if pid != exclude:
                await self.send(p["ws"], msg)


rooms = Rooms()
RELAY = {"blockly_event", "code", "settings", "console", "sync_state", "command", "stage"}
VOICE = {"voice_hello", "voice_bye"}


@router.websocket("/ws/classes/{class_id}")
async def class_socket(ws: WebSocket, class_id: str):
    await ws.accept()
    try:
        claims = verify_session_token(ws.query_params.get("token", ""))
    except Exception:
        await ws.close(code=4401)
        return
    member = await db.users.find_one({"user_id": claims["sub"]}, {"_id": 0})
    c = await db.classes.find_one({"id": class_id}, {"_id": 0})
    if not member or not c or not _can_view(c, {**member, "role": effective_role(member.get("role"))}):
        await ws.close(code=4403)
        return
    uid = member["user_id"]
    role = "teacher" if uid == c["teacher_id"] else "student" if uid == c["student_id"] else "observer"
    peer_id = str(uuid.uuid4())[:8]
    existing = rooms.peers(class_id)
    rooms.rooms.setdefault(class_id, {})[peer_id] = {"ws": ws, "user_id": uid, "name": member.get("name") or "Pengguna", "role": role}
    await rooms.send(ws, {"type": "welcome", "peer_id": peer_id, "role": role, "peers": existing, "status": c["status"]})
    await rooms.broadcast(class_id, {"type": "presence", "peers": rooms.peers(class_id)})
    try:
        while True:
            msg = json.loads(await ws.receive_text())
            t = msg.get("type")
            if t == "signal" and msg.get("to"):
                target = rooms.rooms.get(class_id, {}).get(msg["to"])
                if target:
                    await rooms.send(target["ws"], {"type": "signal", "from": peer_id, "data": msg.get("data")})
            elif t in RELAY and role != "observer":
                if t == "command" and role != "teacher":
                    continue
                await rooms.broadcast(class_id, {**msg, "from": peer_id}, exclude=peer_id)
            elif t == "mute" and msg.get("to"):
                target = rooms.rooms.get(class_id, {}).get(msg["to"])
                if target and (role == "observer" or (role == "teacher" and target["role"] == "student")):
                    await rooms.send(target["ws"], {"type": "mute", "from": peer_id, "by": role})
            elif t in VOICE:
                await rooms.broadcast(class_id, {"type": t, "from": peer_id, "name": member.get("name") or "", "role": role}, exclude=peer_id)
            elif t == "sync_request":
                await rooms.broadcast(class_id, {"type": "sync_request", "from": peer_id}, exclude=peer_id)
            elif t == "save" and role != "observer":
                p = ClassProject(**(msg.get("project") or {}))
                await db.classes.update_one({"id": class_id}, {"$set": {"project": p.model_dump()}})
            elif t == "chat" and role != "observer":
                cur = await db.classes.find_one({"id": class_id}, {"status": 1})
                text = str(msg.get("text", "")).strip()[:2000]
                if not text or not cur or cur["status"] != "active":
                    await rooms.send(ws, {"type": "error", "detail": "Chat hanya aktif saat kelas berlangsung"})
                    continue
                doc = {"id": str(uuid.uuid4()), "class_id": class_id, "user_id": uid,
                       "author_name": member.get("name") or "Pengguna", "author_role": role,
                       "text": text, "created_at": now_iso()}
                await db.class_messages.insert_one(dict(doc))
                await rooms.broadcast(class_id, {"type": "chat", "message": doc})
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        logger.warning("class socket error: %s", exc)
    finally:
        rooms.rooms.get(class_id, {}).pop(peer_id, None)
        if not rooms.rooms.get(class_id):
            rooms.rooms.pop(class_id, None)
        await rooms.broadcast(class_id, {"type": "presence", "peers": rooms.peers(class_id), "left": peer_id})
