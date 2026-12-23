"""Room classes "1 Mentor 4 Murid" (guru + up to 4 siswa), chat, and the live WebSocket room
(WebRTC voice signalling with broadcast / private talk, raise-hand queue, collaborative Coding Studio,
remote run/upload, admin observer)."""

import asyncio
import json
import logging
import uuid
from datetime import datetime, timedelta, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field

from clerk_auth import verify_session_token
from lib.auth import current_member, effective_role
from lib.db import db
from lib.moderation import PHONE_REJECT, has_phone
from models.schemas import now_iso

router = APIRouter()
logger = logging.getLogger(__name__)

Status = Literal["requested", "scheduled", "active", "ended", "declined"]
MAX_STUDENTS = 4
ROOM_NAME = "1 Mentor 4 Murid"


class ClassMember(BaseModel):
    user_id: str
    name: str


def sids(c: dict) -> list[str]:
    return c.get("student_ids") or ([c["student_id"]] if c.get("student_id") else [])


def roster_fields(students: list[dict]) -> dict:
    """Roster + legacy single-student fields (first murid / joined names) kept for older views."""
    members = [{"user_id": s["user_id"], "name": s.get("name") or "Murid"} for s in students][:MAX_STUDENTS]
    return {"students": members, "student_ids": [x["user_id"] for x in members],
            "student_id": members[0]["user_id"] if members else "", "student_name": ", ".join(x["name"] for x in members)}


async def migrate_rooms() -> None:
    """Older 1:1 classes get a roster list (non-destructive $set)."""
    async for c in db.classes.find({"student_ids": {"$exists": False}}, {"_id": 0, "id": 1, "student_id": 1, "student_name": 1}):
        first = [{"user_id": c["student_id"], "name": c.get("student_name")}] if c.get("student_id") else []
        await db.classes.update_one({"id": c["id"]}, {"$set": roster_fields(first)})
    # rooms from before "own program per murid": each murid starts from the previously shared program
    async for c in db.classes.find({"projects": {"$exists": False}}, {"_id": 0, "id": 1, "student_ids": 1, "project": 1}):
        base = c.get("project") or ClassProject().model_dump()
        await db.classes.update_one({"id": c["id"]}, {"$set": {"projects": {x: base for x in c.get("student_ids") or []}}})


class ClassCreate(BaseModel):
    title: str = Field(min_length=3, max_length=120)
    scheduled_at: str = Field(default="", max_length=40)
    student_id: Optional[str] = None  # guru / admin (single, legacy)
    student_ids: list[str] = Field(default_factory=list, max_length=MAX_STUDENTS)  # guru / admin
    teacher_id: Optional[str] = None  # siswa / admin
    note: str = Field(default="", max_length=500)
    meetings_total: int = Field(default=4, ge=1, le=100)
    duration_min: int = Field(default=60, ge=5, le=480)
    criteria: list[str] = Field(default_factory=list, max_length=10)
    meeting_criteria: list[list[str]] = Field(default_factory=list, max_length=100)


class ClassSettingsIn(BaseModel):
    meetings_total: int = Field(ge=1, le=100)
    duration_min: int = Field(ge=5, le=480)
    criteria: list[str] = Field(default_factory=list, max_length=10)
    meeting_criteria: list[list[str]] = Field(default_factory=list, max_length=100)


MAX_ONLINE = 3
DEFAULT_CRITERIA = ["Pemahaman", "Praktik"]


def plan_criteria(total: int, plan: list[list[str]], fallback: list[str]) -> list[list[str]]:
    """One list of >= 2 assessment indices per meeting (each meeting may differ)."""
    base = [c.strip()[:60] for c in fallback if c.strip()] or DEFAULT_CRITERIA
    out = []
    for i in range(total):
        row = [c.strip()[:60] for c in (plan[i] if i < len(plan) else base) if c.strip()]
        if len(row) < 2:
            raise HTTPException(status_code=400, detail=f"Pertemuan {i + 1}: minimal 2 indeks penilaian")
        out.append(row[:10])
    return out


def criteria_for(c: dict, no: int) -> list[str]:
    plan = c.get("meeting_criteria") or []
    return plan[no - 1] if 0 < no <= len(plan) else (c.get("criteria") or DEFAULT_CRITERIA)


def _parse(iso: str):
    try:
        d = datetime.fromisoformat(iso.replace("Z", "+00:00"))
        return d if d.tzinfo else d.replace(tzinfo=timezone.utc)
    except Exception:
        return None


async def busy_intervals(exclude: str = "") -> list[tuple]:
    out = []
    async for c in db.classes.find({"status": {"$in": ["scheduled", "active", "closing"]}, "id": {"$ne": exclude}},
                                   {"_id": 0, "status": 1, "scheduled_at": 1, "started_at": 1, "duration_min": 1}):
        start = _parse(c["started_at"] if c["status"] != "scheduled" else c.get("scheduled_at", ""))
        if start:
            out.append((start, start + timedelta(minutes=int(c.get("duration_min") or 60))))
    return out


async def ensure_slot(start_iso: str, duration: int, exclude: str = "") -> None:
    start = _parse(start_iso)
    if not start:
        raise HTTPException(status_code=400, detail="Format jadwal tidak valid")
    end = start + timedelta(minutes=duration)
    if sum(1 for a, b in await busy_intervals(exclude) if a < end and start < b) >= MAX_ONLINE:
        raise HTTPException(status_code=409, detail=f"Slot penuh: sudah ada {MAX_ONLINE} kelas online di waktu tersebut. Pilih slot lain.")


class Slot(BaseModel):
    start: str
    label: str
    used: int
    available: bool


class Classroom(BaseModel):
    id: str
    title: str
    note: str = ""
    teacher_id: str
    teacher_name: str
    student_id: str
    student_name: str
    students: list[ClassMember] = []
    student_ids: list[str] = []
    scheduled_at: str
    status: Status
    created_by: str
    created_at: str
    started_at: str = ""
    ended_at: str = ""
    meetings_total: int = 4
    meetings_done: int = 0
    duration_min: int = 60
    criteria: list[str] = []
    meeting_criteria: list[list[str]] = []
    locked: bool = False


class StudentGrade(BaseModel):
    scores: dict[str, int] = {}
    note: str = ""
    average: Optional[float] = None


class ClassSession(BaseModel):
    class_id: str
    no: int
    started_at: str
    ended_at: str
    grades: dict[str, StudentGrade] = {}  # murid user_id -> grade (a murid only sees their own)
    average: Optional[float] = None
    criteria: list[str] = []


class GradeIn(BaseModel):
    student_id: str = ""
    scores: dict[str, int] = Field(default_factory=dict)
    note: str = Field(default="", max_length=1000)


class StudentsIn(BaseModel):
    student_ids: list[str] = Field(min_length=1, max_length=MAX_STUDENTS)


class SaveProgramIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)


class StudentProgress(BaseModel):
    student_id: str
    student_name: str
    class_id: str
    class_title: str
    teacher_name: str
    meetings_done: int
    meetings_total: int
    status: str
    average: Optional[float] = None
    sessions: list[ClassSession] = []


class ClassProject(BaseModel):
    blocks_json: str = ""
    code: str = ""
    mode: str = "animation"
    board: str = "uno"
    editor: str = "block"


class ClassDetail(Classroom):
    project: ClassProject = ClassProject()  # the mentor's own program (shown to all murid in Tutorial)
    projects: dict[str, ClassProject] = {}  # murid user_id -> that murid's own program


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
    """Record ownership; a class product puts the murid into an open room of that product (max 4) or opens a new one."""
    res = await db.purchases.update_one(
        {"user_id": user_id, "product_id": product["id"]},
        {"$setOnInsert": {"user_id": user_id, "product_id": product["id"], "session_id": session_id, "created_at": now_iso()}},
        upsert=True,
    )
    if product["type"] != "class" or not res.upserted_id:
        return
    student = await db.users.find_one({"user_id": user_id}, {"_id": 0}) or {"user_id": user_id}
    student.setdefault("user_id", user_id)
    room = await db.classes.find_one({"product_id": product["id"], "status": {"$in": ["requested", "scheduled", "active"]},
                                      f"student_ids.{MAX_STUDENTS - 1}": {"$exists": False}, "student_ids": {"$ne": user_id}}, {"_id": 0})
    if room:
        await db.classes.update_one({"id": room["id"]}, {"$set": roster_fields((room.get("students") or []) + [student])})
        return
    await db.classes.insert_one({
        "id": str(uuid.uuid4()), "title": product["title"], "note": "", "scheduled_at": "",
        "teacher_id": product["owner_id"], "teacher_name": product.get("teacher_name", "Teacher"),
        **roster_fields([student]), "product_id": product["id"],
        "status": "scheduled", "created_by": "purchase", "created_at": now_iso(), "started_at": "", "ended_at": "",
        "project": ClassProject().model_dump(), "projects": {}, "meetings_total": int(product.get("meetings") or 4), "meetings_done": 0,
        "duration_min": int(product.get("duration_min") or 60), "criteria": product.get("criteria") or [], "locked": False,
        "meeting_criteria": plan_criteria(int(product.get("meetings") or 4), product.get("meeting_criteria") or [], product.get("criteria") or []),
    })


class ScheduleIn(BaseModel):
    scheduled_at: str = Field(min_length=10, max_length=40)


def _can_view(c: dict, m: dict) -> bool:
    return m["role"] == "admin" or m["user_id"] == c["teacher_id"] or m["user_id"] in sids(c)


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


async def _roster(ids: list[str]) -> list[dict]:
    ids = list(dict.fromkeys(i for i in ids if i))
    if not 1 <= len(ids) <= MAX_STUDENTS:
        raise HTTPException(status_code=400, detail=f"Pilih 1 sampai {MAX_STUDENTS} murid")
    return [await _person(i, "siswa") for i in ids]


@router.get("/directory", response_model=list[Person])
async def directory(role: Literal["guru", "siswa"], m: dict = Depends(current_member)):
    if m["role"] == role and m["role"] != "admin":
        raise HTTPException(status_code=403, detail="Akses ditolak")
    people = await db.users.find({"role": role}, {"_id": 0}).sort("name", 1).to_list(1000)
    show_email = m["role"] != "siswa"
    return [Person(user_id=p["user_id"], name=p.get("name") or "Pengguna", email=p.get("email", "") if show_email else "") for p in people]


@router.get("/classes", response_model=list[Classroom])
async def list_classes(m: dict = Depends(current_member)):
    uid = m["user_id"]
    q = {} if m["role"] == "admin" else {"$or": [{"teacher_id": uid}, {"student_ids": uid}, {"student_id": uid}]}
    return await db.classes.find(q, {"_id": 0, "project": 0}).sort("scheduled_at", -1).to_list(500)


@router.post("/classes", response_model=Classroom, status_code=201)
async def create_class(body: ClassCreate, m: dict = Depends(current_member)):
    if m["role"] == "siswa":
        teacher, students = await _person(body.teacher_id or "", "guru"), [m]
        status = "requested"
    else:
        teacher = m if m["role"] == "guru" else await _person(body.teacher_id or "", "guru")
        students = await _roster(body.student_ids or ([body.student_id] if body.student_id else []))
        status = "scheduled"
    plan = plan_criteria(body.meetings_total, body.meeting_criteria, body.criteria)
    if body.scheduled_at and status == "scheduled":
        await ensure_slot(body.scheduled_at, body.duration_min)
    doc = {
        "id": str(uuid.uuid4()), "title": body.title, "note": body.note, "scheduled_at": body.scheduled_at, "meeting_criteria": plan,
        "teacher_id": teacher["user_id"], "teacher_name": teacher.get("name") or "Teacher",
        **roster_fields(students),
        "status": status, "created_by": m["role"], "created_at": now_iso(), "started_at": "", "ended_at": "",
        "project": ClassProject().model_dump(), "projects": {}, "meetings_total": body.meetings_total, "meetings_done": 0,
        "duration_min": body.duration_min, "criteria": [x.strip() for x in body.criteria if x.strip()], "locked": False,
    }
    await db.classes.insert_one(doc)
    doc.pop("_id", None)
    return doc


@router.get("/classes/availability", response_model=list[Slot])
async def availability(date: str, tz: int = 0, duration: int = 60, exclude: str = "", _: dict = Depends(current_member)):
    """Slots 07:00-20:30 local (tz = JS getTimezoneOffset minutes) with how many classes are online."""
    try:
        day = datetime.fromisoformat(date).replace(tzinfo=timezone.utc)
    except Exception:
        raise HTTPException(status_code=400, detail="Tanggal tidak valid")
    busy = await busy_intervals(exclude)
    out = []
    for m in range(7 * 60, 21 * 60, 30):
        start = day + timedelta(minutes=m + tz)
        end = start + timedelta(minutes=max(5, min(480, duration)))
        used = sum(1 for a, b in busy if a < end and start < b)
        out.append(Slot(start=start.isoformat(), label=f"{m // 60:02d}:{m % 60:02d}", used=used,
                        available=used < MAX_ONLINE and start > datetime.now(timezone.utc)))
    return out


@router.put("/classes/{class_id}/students", response_model=Classroom)
async def set_students(class_id: str, body: StudentsIn, m: dict = Depends(current_member)):
    """Mentor / admin manages the room roster (1-4 murid)."""
    c = await _get(class_id, m)
    if c["teacher_id"] != m["user_id"] and m["role"] != "admin":
        raise HTTPException(status_code=403, detail="Akses ditolak")
    patch = roster_fields(await _roster(body.student_ids))
    await db.classes.update_one({"id": class_id}, {"$set": patch})
    c.update(patch)
    c.pop("project", None)
    await rooms.broadcast(class_id, {"type": "roster", "students": patch["students"]})
    return c


def own_projects(c: dict) -> dict:
    """Every murid has an own program (new murid start from an empty program)."""
    mine = c.get("projects") or {}
    return {s: mine.get(s) or ClassProject().model_dump() for s in sids(c)}


@router.get("/classes/{class_id}", response_model=ClassDetail)
async def get_class(class_id: str, m: dict = Depends(current_member)):
    c = await _get(class_id, m)
    return {**c, "projects": own_projects(c)}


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
    c = await _get(class_id, m)
    if c.get("meetings_done", 0) >= c.get("meetings_total", 4):
        raise HTTPException(status_code=409, detail="Semua pertemuan sudah selesai")
    if await db.classes.count_documents({"status": {"$in": ["active", "closing"]}}) >= MAX_ONLINE:
        raise HTTPException(status_code=409, detail=f"Maksimal {MAX_ONLINE} kelas {ROOM_NAME} online bersamaan. Coba lagi nanti.")
    return await _transition(class_id, m, {"scheduled"}, "active", {"teacher", "admin"})


@router.patch("/classes/{class_id}/schedule", response_model=Classroom)
async def schedule_class(class_id: str, body: ScheduleIn, m: dict = Depends(current_member)):
    c = await _get(class_id, m)
    if c["teacher_id"] != m["user_id"] and m["role"] != "admin":
        raise HTTPException(status_code=403, detail="Akses ditolak")
    await ensure_slot(body.scheduled_at, int(c.get("duration_min") or 60), exclude=class_id)
    await db.classes.update_one({"id": class_id}, {"$set": {"scheduled_at": body.scheduled_at}})
    c["scheduled_at"] = body.scheduled_at
    c.pop("project", None)
    return c


async def finish_meeting(class_id: str, reason: str) -> Optional[dict]:
    """Close the running meeting: snapshot the program, count the meeting, reopen for the next one."""
    c = await db.classes.find_one_and_update({"id": class_id, "status": "active"}, {"$set": {"status": "closing"}}, projection={"_id": 0})
    if not c:
        return None
    no = c.get("meetings_done", 0) + 1
    total = c.get("meetings_total", 4)
    await db.class_sessions.update_one(
        {"class_id": class_id, "no": no},
        {"$setOnInsert": {"class_id": class_id, "no": no, "started_at": c.get("started_at", ""), "ended_at": now_iso(),
                          "project": c.get("project") or {}, "projects": own_projects(c), "scores": {}, "note": "", "end_reason": reason}},
        upsert=True,
    )
    status = "ended" if no >= total else "scheduled"
    patch = {"status": status, "meetings_done": no, "ended_at": now_iso(), "scheduled_at": "" if status == "scheduled" else c["scheduled_at"], "locked": False}
    await db.classes.update_one({"id": class_id}, {"$set": patch})
    rooms.reset(class_id)
    await rooms.broadcast(class_id, {"type": "class_status", "status": status, "meetings_done": no, "reason": reason})
    c.update(patch)
    c.pop("project", None)
    return c


@router.post("/classes/{class_id}/end", response_model=Classroom)
async def end_class(class_id: str, m: dict = Depends(current_member)):
    c = await _get(class_id, m)
    if c["teacher_id"] != m["user_id"]:
        raise HTTPException(status_code=403, detail="Hanya Teacher yang dapat mengakhiri kelas")
    out = await finish_meeting(class_id, "teacher")
    if not out:
        raise HTTPException(status_code=409, detail="Kelas tidak sedang berlangsung")
    return out


async def auto_end_loop():
    """Ends meetings whose duration has elapsed (checked every 15 s)."""
    while True:
        try:
            now = datetime.now(timezone.utc)
            async for c in db.classes.find({"status": "active"}, {"_id": 0, "id": 1, "started_at": 1, "duration_min": 1}):
                try:
                    started = datetime.fromisoformat(c["started_at"])
                except Exception:
                    continue
                if now >= started + timedelta(minutes=int(c.get("duration_min") or 60)):
                    await finish_meeting(c["id"], "timeout")
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("auto end failed: %s", exc)
        await asyncio.sleep(15)


@router.patch("/classes/{class_id}/settings", response_model=Classroom)
async def class_settings(class_id: str, body: ClassSettingsIn, m: dict = Depends(current_member)):
    c = await _get(class_id, m)
    if c["teacher_id"] != m["user_id"] and m["role"] != "admin":
        raise HTTPException(status_code=403, detail="Akses ditolak")
    patch = {"meetings_total": max(body.meetings_total, c.get("meetings_done", 0)), "duration_min": body.duration_min,
             "criteria": [x.strip()[:60] for x in body.criteria if x.strip()]}
    patch["meeting_criteria"] = plan_criteria(patch["meetings_total"], body.meeting_criteria or c.get("meeting_criteria") or [], patch["criteria"])
    if c["status"] == "ended" and patch["meetings_total"] > c.get("meetings_done", 0):
        patch["status"] = "scheduled"
    await db.classes.update_one({"id": class_id}, {"$set": patch})
    c.update(patch)
    c.pop("project", None)
    return c


def _avg(scores: dict) -> Optional[float]:
    return round(sum(scores.values()) / len(scores), 1) if scores else None


def _grades(d: dict, c: dict) -> dict:
    g = dict(d.get("grades") or {})
    first = sids(c)[:1]
    if d.get("scores") and first and first[0] not in g:  # legacy 1:1 grade belongs to the first murid
        g[first[0]] = {"scores": d["scores"], "note": d.get("note", "")}
    return {k: {"scores": v.get("scores") or {}, "note": v.get("note", ""), "average": _avg(v.get("scores") or {})} for k, v in g.items()}


def _session_out(d: dict, c: dict, only: Optional[str] = None) -> dict:
    g = _grades(d, c)
    if only:
        g = {k: v for k, v in g.items() if k == only}
    avgs = [v["average"] for v in g.values() if v["average"] is not None]
    return {**d, "grades": g, "average": round(sum(avgs) / len(avgs), 1) if avgs else None, "criteria": criteria_for(c, d["no"])}


@router.get("/classes/{class_id}/sessions", response_model=list[ClassSession])
async def class_sessions(class_id: str, m: dict = Depends(current_member)):
    c = await _get(class_id, m)
    docs = await db.class_sessions.find({"class_id": class_id}, {"_id": 0, "project": 0}).sort("no", 1).to_list(200)
    only = m["user_id"] if m["user_id"] in sids(c) else None
    return [_session_out(d, c, only) for d in docs]


@router.put("/classes/{class_id}/sessions/{no}/grade", response_model=ClassSession)
async def grade_session(class_id: str, no: int, body: GradeIn, m: dict = Depends(current_member)):
    c = await _get(class_id, m)
    if c["teacher_id"] != m["user_id"] and m["role"] != "admin":
        raise HTTPException(status_code=403, detail="Hanya Teacher yang dapat memberi nilai")
    sid = body.student_id or (sids(c) or [""])[0]
    if sid not in sids(c):
        raise HTTPException(status_code=400, detail="Murid tidak ada di kelas ini")
    allowed = criteria_for(c, no)
    scores = {k[:60]: max(0, min(100, int(v))) for k, v in body.scores.items() if k in allowed}
    d = await db.class_sessions.find_one_and_update({"class_id": class_id, "no": no}, {"$set": {f"grades.{sid}": {"scores": scores, "note": body.note}}},
                                                    projection={"_id": 0, "project": 0}, return_document=True)
    if not d:
        raise HTTPException(status_code=404, detail="Pertemuan tidak ditemukan")
    return _session_out(d, c)


@router.post("/classes/{class_id}/save-program")
async def save_program(class_id: str, body: SaveProgramIn, m: dict = Depends(current_member)):
    """Mentor: saves the mentor's program to the mentor's Studio. Murid: saves own program to own + mentor's Studio."""
    c = await _get(class_id, m)
    uid = m["user_id"]
    if uid != c["teacher_id"] and uid not in sids(c):
        raise HTTPException(status_code=403, detail="Hanya peserta kelas")
    if uid == c["teacher_id"]:
        p, owners, name = ClassProject(**(c.get("project") or {})), [uid], body.name
    else:
        p, owners = ClassProject(**own_projects(c)[uid]), [uid, c["teacher_id"]]
        name = body.name
    mode = p.mode if p.mode in ("animation", "robot") else ("robot" if p.mode == "upload" else "animation")
    for owner in owners:
        nm = name if owner == uid else f"{m.get('name') or 'Murid'} - {name}"[:80]
        await db.coding_projects.update_one(
            {"owner_id": owner, "class_id": class_id, "name": nm},
            {"$set": {"board": p.board if p.board in ("uno", "nano", "nano_old", "mega") else "uno", "mode": mode,
                      "editor": p.editor if p.editor in ("block", "text") else "block", "blocks_json": p.blocks_json,
                      "code": p.code, "updated_at": now_iso()},
             "$setOnInsert": {"id": str(uuid.uuid4()), "owner_id": owner, "class_id": class_id, "name": nm, "created_at": now_iso()}},
            upsert=True,
        )
    return {"ok": True}


@router.get("/teacher/students", response_model=list[StudentProgress])
async def teacher_students(m: dict = Depends(current_member)):
    if m["role"] not in ("guru", "admin"):
        raise HTTPException(status_code=403, detail="Akses ditolak")
    q = {} if m["role"] == "admin" else {"teacher_id": m["user_id"]}
    out = []
    for c in await db.classes.find({**q, "status": {"$nin": ["declined", "requested"]}}, {"_id": 0, "project": 0}).to_list(2000):
        docs = await db.class_sessions.find({"class_id": c["id"]}, {"_id": 0, "project": 0}).sort("no", 1).to_list(200)
        for st in c.get("students") or roster_fields([{"user_id": c["student_id"], "name": c["student_name"]}])["students"]:
            sess = [_session_out(d, c, st["user_id"]) for d in docs]
            avgs = [s["average"] for s in sess if s["average"] is not None]
            out.append(StudentProgress(student_id=st["user_id"], student_name=st["name"], class_id=c["id"], class_title=c["title"],
                                       teacher_name=c["teacher_name"], meetings_done=c.get("meetings_done", 0), meetings_total=c.get("meetings_total", 4),
                                       status=c["status"], average=round(sum(avgs) / len(avgs), 1) if avgs else None, sessions=sess))
    return out


@router.get("/classes/{class_id}/messages", response_model=list[ClassMessage])
async def class_messages(class_id: str, m: dict = Depends(current_member)):
    await _get(class_id, m)
    return await db.class_messages.find({"class_id": class_id}, {"_id": 0}).sort("created_at", 1).to_list(1000)


# ---------------- live room ----------------
class Rooms:
    def __init__(self):
        self.rooms: dict[str, dict[str, dict]] = {}  # class_id -> peer_id -> {ws, user_id, name, role}
        self.screen: dict[str, bool] = {}  # class_id -> teacher is screen sharing
        self.locked: dict[str, bool] = {}
        self.hands: dict[str, list[dict]] = {}  # class_id -> raise-hand queue in order
        self.helping: dict[str, str] = {}  # class_id -> murid user_id the mentor is handling
        self.talk: dict[str, dict] = {}  # class_id -> {mode: open|broadcast|private, user_id, name}
        self.view: dict[str, dict] = {}  # class_id -> {tutorial, showcase, showcase_name, control, control_name}

    def view_state(self, class_id: str) -> dict:
        return self.view.get(class_id) or {"tutorial": False, "showcase": "", "showcase_name": "", "control": "", "control_name": ""}

    async def to_workspace(self, class_id: str, owner: str, teacher_id: str, msg: dict, exclude: str):
        """Studio traffic of one program goes to the mentor/admin, its owner and - during Tutorial / Tampilkan - every murid."""
        v = self.view_state(class_id)
        shown = (owner == teacher_id and v["tutorial"]) or v["showcase"] == owner
        for pid, p in list(self.rooms.get(class_id, {}).items()):
            if pid != exclude and (p["role"] != "student" or p["user_id"] == owner or shown):
                await self.send(p["ws"], msg)

    def talk_state(self, class_id: str) -> dict:
        return self.talk.get(class_id) or {"mode": "open", "user_id": "", "name": ""}

    def hands_msg(self, class_id: str) -> dict:
        return {"type": "hands", "queue": self.hands.get(class_id, []), "helping": self.helping.get(class_id, "")}

    def reset(self, class_id: str):
        for d in (self.hands, self.helping, self.talk, self.view):
            d.pop(class_id, None)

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
RELAY = {"media_state"}
STUDIO = {"blockly_event", "code", "settings", "console", "sync_state", "sync_request", "command", "stage", "run_state", "anim_event"}
EDITS = {"blockly_event", "code", "settings"}


def may_send(role: str, uid: str, owner: str, t: str, v: dict, teacher_id: str, locked: bool) -> bool:
    """Each murid edits only their own program; the mentor edits their own, or a murid's while holding Take Control."""
    if t == "sync_request":
        return True
    shown = (owner == teacher_id and v["tutorial"]) or v["showcase"] == owner
    if role == "student":
        if owner == uid:
            return t != "command" and not (t in EDITS and (locked or v["tutorial"] or v["showcase"]))
        return t == "anim_event" and shown  # keys / clicks on the program being shown
    if role != "teacher":
        return False
    return owner == uid or v["control"] == owner or (v["showcase"] == owner and t not in EDITS)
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
    role = "teacher" if uid == c["teacher_id"] else "student" if uid in sids(c) else "observer"
    name = member.get("name") or "Pengguna"
    peer_id = str(uuid.uuid4())[:8]
    rooms.locked.setdefault(class_id, bool(c.get("locked")))
    existing = rooms.peers(class_id)
    rooms.rooms.setdefault(class_id, {})[peer_id] = {"ws": ws, "user_id": uid, "name": member.get("name") or "Pengguna", "role": role}
    await rooms.send(ws, {"type": "welcome", "peer_id": peer_id, "role": role, "peers": existing, "status": c["status"],
                          "locked": bool(c.get("locked")), "screen": rooms.screen.get(class_id, False),
                          "talk": rooms.talk_state(class_id), "view": rooms.view_state(class_id), **{k: v for k, v in rooms.hands_msg(class_id).items() if k != "type"}})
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
                await rooms.broadcast(class_id, {**msg, "from": peer_id}, exclude=peer_id)
            elif t in STUDIO:
                owner = str(msg.get("ws") or (uid if role != "observer" else ""))
                if owner and may_send(role, uid, owner, t, rooms.view_state(class_id), c["teacher_id"], bool(rooms.locked.get(class_id))):
                    await rooms.to_workspace(class_id, owner, c["teacher_id"], {**msg, "ws": owner, "from": peer_id}, exclude=peer_id)
            elif t == "view" and role == "teacher":
                v = rooms.view_state(class_id)
                action, on, target = msg.get("action"), bool(msg.get("on")), str(msg.get("user_id") or "")
                if on and action in ("showcase", "control"):
                    cur = await db.classes.find_one({"id": class_id}, {"_id": 0, "students": 1}) or {}
                    st = next((x for x in (cur.get("students") or []) if x["user_id"] == target), None)
                    if not st:
                        await rooms.send(ws, {"type": "error", "detail": "Murid tidak ada di kelas ini"})
                        continue
                if action == "tutorial":
                    v = {**v, "tutorial": on, "showcase": "", "showcase_name": "", "control": "", "control_name": ""} if on else {**v, "tutorial": False}
                elif action == "showcase":
                    v = {**v, "tutorial": False, "showcase": target, "showcase_name": st["name"], "control": "", "control_name": ""} if on else {**v, "showcase": "", "showcase_name": ""}
                elif action == "control":
                    v = {**v, "tutorial": False, "showcase": "", "showcase_name": "", "control": target, "control_name": st["name"]} if on else {**v, "control": "", "control_name": ""}
                else:
                    continue
                rooms.view[class_id] = v
                await rooms.broadcast(class_id, {"type": "view", **v})
            elif t == "mute" and msg.get("to"):
                target = rooms.rooms.get(class_id, {}).get(msg["to"])
                if target and (role == "observer" or (role == "teacher" and target["role"] == "student")):
                    await rooms.send(target["ws"], {"type": "mute", "from": peer_id, "by": role})
            elif t == "lock" and role == "teacher":
                rooms.locked[class_id] = bool(msg.get("locked"))
                await db.classes.update_one({"id": class_id}, {"$set": {"locked": rooms.locked[class_id]}})
                await rooms.broadcast(class_id, {"type": "lock", "locked": rooms.locked[class_id]})
            elif t == "screen" and role == "teacher":
                rooms.screen[class_id] = bool(msg.get("on"))
                await rooms.broadcast(class_id, {"type": "screen", "on": rooms.screen[class_id], "from": peer_id}, exclude=peer_id)
            elif t in VOICE:
                await rooms.broadcast(class_id, {"type": t, "from": peer_id, "name": member.get("name") or "", "role": role}, exclude=peer_id)
            elif t == "hand" and role == "student":
                q = rooms.hands.setdefault(class_id, [])
                q[:] = [h for h in q if h["user_id"] != uid]
                if msg.get("up"):
                    q.append({"user_id": uid, "name": name, "at": now_iso()})
                elif rooms.helping.get(class_id) == uid:
                    rooms.helping[class_id] = ""
                await rooms.broadcast(class_id, rooms.hands_msg(class_id))
            elif t in ("hand_help", "hand_done") and role == "teacher":
                target = str(msg.get("user_id") or "")
                if t == "hand_help":
                    rooms.helping[class_id] = target
                else:
                    rooms.hands[class_id] = [h for h in rooms.hands.get(class_id, []) if h["user_id"] != target]
                    if rooms.helping.get(class_id) == target:
                        rooms.helping[class_id] = ""
                await rooms.broadcast(class_id, rooms.hands_msg(class_id))
            elif t == "talk" and role == "teacher":
                mode, target = msg.get("mode"), str(msg.get("user_id") or "")
                if mode == "private":
                    cur = await db.classes.find_one({"id": class_id}, {"_id": 0}) or {}
                    st = next((s for s in (cur.get("students") or []) if s["user_id"] == target), None)
                    if not st:
                        await rooms.send(ws, {"type": "error", "detail": "Murid tidak ada di kelas ini"})
                        continue
                    rooms.talk[class_id] = {"mode": "private", "user_id": target, "name": st["name"]}
                elif mode in ("open", "broadcast"):
                    rooms.talk[class_id] = {"mode": mode, "user_id": "", "name": ""}
                else:
                    continue
                await rooms.broadcast(class_id, {"type": "talk", **rooms.talk[class_id]})
            elif t == "sync_request":
                await rooms.broadcast(class_id, {"type": "sync_request", "from": peer_id}, exclude=peer_id)
            elif t == "save" and role != "observer":
                p = ClassProject(**(msg.get("project") or {}))
                owner = str(msg.get("ws") or uid)
                if role == "teacher" and owner == uid:
                    await db.classes.update_one({"id": class_id}, {"$set": {"project": p.model_dump()}})
                elif owner == uid or (role == "teacher" and rooms.view_state(class_id)["control"] == owner):
                    await db.classes.update_one({"id": class_id, "student_ids": owner}, {"$set": {f"projects.{owner}": p.model_dump()}})
            elif t == "chat" and role != "observer":
                cur = await db.classes.find_one({"id": class_id}, {"status": 1})
                text = str(msg.get("text", "")).strip()[:2000]
                if not text or not cur or cur["status"] != "active":
                    await rooms.send(ws, {"type": "error", "detail": "Chat hanya aktif saat kelas berlangsung"})
                    continue
                if has_phone(text):
                    await rooms.send(ws, {"type": "error", "detail": PHONE_REJECT})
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
        if role == "teacher":
            rooms.screen.pop(class_id, None)
            if rooms.talk.pop(class_id, None):
                await rooms.broadcast(class_id, {"type": "talk", **rooms.talk_state(class_id)})
            if rooms.view.pop(class_id, None):
                await rooms.broadcast(class_id, {"type": "view", **rooms.view_state(class_id)})
        if not rooms.rooms.get(class_id):
            rooms.rooms.pop(class_id, None)
            rooms.reset(class_id)
        await rooms.broadcast(class_id, {"type": "presence", "peers": rooms.peers(class_id), "left": peer_id})
