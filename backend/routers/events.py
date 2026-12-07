"""Admin-run events shown on the home page, with a public registration form (+ payment when paid)."""
import uuid
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, EmailStr, Field

from lib.db import db
from models.schemas import now_iso
from routers.users import require_real_admin

router = APIRouter()


class EventIn(BaseModel):
    title: str = Field(min_length=3, max_length=150)
    description: str = Field(default="", max_length=3000)
    poster_url: str = Field(min_length=5, max_length=1000)
    date: str = Field(min_length=10, max_length=10)  # YYYY-MM-DD
    time: str = Field(min_length=4, max_length=5)  # HH:MM
    location: str = Field(default="", max_length=200)
    price: float = Field(default=0, ge=0, le=100_000_000)
    published: bool = True


class Event(EventIn):
    id: str
    created_at: str
    registrants: int = 0


class RegistrationIn(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    address: str = Field(min_length=3, max_length=300)
    whatsapp: str = Field(min_length=8, max_length=20, pattern=r"^\+?[0-9 \-]{8,20}$")
    email: EmailStr
    method: Literal["card", "ewallet"] = "ewallet"
    origin_url: str = ""


class Registration(BaseModel):
    id: str
    event_id: str
    event_title: str
    name: str
    address: str
    whatsapp: str
    email: str
    amount: float
    payment_status: str  # free | pending | paid
    created_at: str


class RegisterOut(BaseModel):
    registration: Registration
    payment_url: str = ""


async def _with_count(e: dict) -> dict:
    e["registrants"] = await db.event_registrations.count_documents({"event_id": e["id"], "payment_status": {"$in": ["free", "paid"]}})
    return e


@router.get("/events", response_model=list[Event])
async def list_events():
    docs = await db.events.find({"published": True, "deleted": {"$ne": True}}, {"_id": 0}).sort("date", 1).to_list(200)
    return [await _with_count(d) for d in docs]


@router.get("/admin/events", response_model=list[Event])
async def admin_events(_: dict = Depends(require_real_admin)):
    docs = await db.events.find({"deleted": {"$ne": True}}, {"_id": 0}).sort("date", -1).to_list(500)
    return [await _with_count(d) for d in docs]


@router.get("/events/{event_id}", response_model=Event)
async def get_event(event_id: str):
    e = await db.events.find_one({"id": event_id, "published": True, "deleted": {"$ne": True}}, {"_id": 0})
    if not e:
        raise HTTPException(status_code=404, detail="Event tidak ditemukan")
    return await _with_count(e)


@router.post("/events", response_model=Event, status_code=201)
async def create_event(body: EventIn, _: dict = Depends(require_real_admin)):
    doc = {**body.model_dump(), "id": str(uuid.uuid4()), "created_at": now_iso()}
    await db.events.insert_one(dict(doc))
    return {**doc, "registrants": 0}


@router.put("/events/{event_id}", response_model=Event)
async def update_event(event_id: str, body: EventIn, _: dict = Depends(require_real_admin)):
    doc = await db.events.find_one_and_update({"id": event_id, "deleted": {"$ne": True}}, {"$set": body.model_dump()},
                                              projection={"_id": 0}, return_document=True)
    if not doc:
        raise HTTPException(status_code=404, detail="Event tidak ditemukan")
    return await _with_count(doc)


@router.delete("/events/{event_id}", status_code=204)
async def delete_event(event_id: str, _: dict = Depends(require_real_admin)):
    """Soft delete: registrations stay for the records."""
    res = await db.events.update_one({"id": event_id}, {"$set": {"deleted": True, "published": False}})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Event tidak ditemukan")


@router.get("/admin/events/{event_id}/registrations", response_model=list[Registration])
async def registrations(event_id: str, _: dict = Depends(require_real_admin)):
    return await db.event_registrations.find({"event_id": event_id}, {"_id": 0}).sort("created_at", -1).to_list(5000)


@router.post("/events/{event_id}/register", response_model=RegisterOut, status_code=201)
async def register(event_id: str, body: RegistrationIn, request: Request):
    from routers.payments import start_payment
    e = await db.events.find_one({"id": event_id, "published": True, "deleted": {"$ne": True}}, {"_id": 0})
    if not e:
        raise HTTPException(status_code=404, detail="Event tidak ditemukan")
    paid = e["price"] > 0
    reg = {"id": str(uuid.uuid4()), "event_id": event_id, "event_title": e["title"], "name": body.name.strip(),
           "address": body.address.strip(), "whatsapp": body.whatsapp.strip(), "email": str(body.email),
           "amount": float(e["price"]), "payment_status": "pending" if paid else "free", "created_at": now_iso()}
    url = ""
    if paid:
        origin = (body.origin_url or str(request.base_url)).rstrip("/")
        url, _sid = await start_payment(
            request, body.method, amount=float(e["price"]), title=f"Event: {e['title']}",
            user={"user_id": "", "email": reg["email"], "name": reg["name"]}, origin=origin,
            cancel_path=f"/event/{event_id}?batal=1", tx_extra={"kind": "event", "registration_id": reg["id"], "product_id": "", "product_ids": []},
        )
    await db.event_registrations.insert_one(dict(reg))
    return RegisterOut(registration=Registration(**reg), payment_url=url)
