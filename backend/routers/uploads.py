"""Image uploads (max 2 MB) stored in Mongo, served from /api/uploads/{id}."""
import base64
import re
import uuid

from bson import Binary
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field

from lib.auth import require_role
from lib.db import db
from models.schemas import now_iso

router = APIRouter()
MAX = 2 * 1024 * 1024
_DATA = re.compile(r"^data:(image/(png|jpeg|jpg|gif|webp));base64,(.+)$", re.S)


class UploadIn(BaseModel):
    data_url: str = Field(min_length=20, max_length=3_000_000)


class UploadOut(BaseModel):
    id: str
    url: str


@router.post("/uploads", response_model=UploadOut, status_code=201)
async def upload(body: UploadIn, member: dict = Depends(require_role("guru", "admin"))):
    m = _DATA.match(body.data_url)
    if not m:
        raise HTTPException(status_code=400, detail="Format gambar harus PNG, JPG, GIF, atau WEBP")
    try:
        raw = base64.b64decode(m.group(3), validate=False)
    except Exception:
        raise HTTPException(status_code=400, detail="Gambar rusak")
    if len(raw) > MAX:
        raise HTTPException(status_code=413, detail="Ukuran gambar maksimal 2 MB")
    uid = str(uuid.uuid4())
    await db.uploads.insert_one({"id": uid, "content_type": m.group(1), "data": Binary(raw),
                                 "owner_id": member["user_id"], "created_at": now_iso()})
    return UploadOut(id=uid, url=f"/api/uploads/{uid}")


@router.get("/uploads/{upload_id}")
async def get_upload(upload_id: str):
    doc = await db.uploads.find_one({"id": upload_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Gambar tidak ditemukan")
    return Response(bytes(doc["data"]), media_type=doc["content_type"], headers={"Cache-Control": "public, max-age=604800"})
