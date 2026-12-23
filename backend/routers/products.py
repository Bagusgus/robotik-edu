import io
import uuid
from typing import Optional

import httpx
from fastapi.responses import Response
from pypdf import PdfReader, PdfWriter

from fastapi import APIRouter, Depends, HTTPException

from lib.auth import current_member, require_role
from lib.db import db
from lib.moderation import clean_html
from models.schemas import Product, ProductAccess, ProductFull, ProductIn, now_iso

router = APIRouter()


async def has_purchase(user_id: str, product_id: str) -> bool:
    return await db.purchases.find_one({"user_id": user_id, "product_id": product_id}) is not None


@router.get("/products", response_model=list[Product])
async def list_products(type: Optional[str] = None, age: Optional[str] = None, q: Optional[str] = None):
    query: dict = {"published": True}
    if type in ("ebook", "video", "class"):
        query["type"] = type
    if age in ("5-8", "9-13", "14-18"):
        query["age_group"] = age
    if q:
        query["title"] = {"$regex": q, "$options": "i"}
    docs = await db.products.find(query, {"_id": 0, "content_url": 0, "body_html": 0}).sort("created_at", -1).to_list(500)
    return docs


@router.get("/products/mine", response_model=list[ProductFull])
async def my_products(member: dict = Depends(require_role("guru", "admin"))):
    scope = {} if member["role"] == "admin" else {"owner_id": member["user_id"]}
    return await db.products.find(scope, {"_id": 0}).sort("created_at", -1).to_list(1000)


@router.get("/products/{product_id}", response_model=Product)
async def get_product(product_id: str):
    doc = await db.products.find_one({"id": product_id, "published": True}, {"_id": 0, "content_url": 0, "body_html": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Materi tidak ditemukan")
    return doc


@router.get("/products/{product_id}/access", response_model=ProductAccess)
async def product_access(product_id: str, member: dict = Depends(current_member)):
    doc = await db.products.find_one({"id": product_id}, {"_id": 0})
    if not doc or (not doc.get("published") and member["role"] != "admin" and doc["owner_id"] != member["user_id"]):
        raise HTTPException(status_code=404, detail="Materi tidak ditemukan")
    if doc["type"] == "class":
        owned = await has_purchase(member["user_id"], product_id)
        return ProductAccess(has_access=owned, reason="purchased" if owned else "none")
    if doc["owner_id"] == member["user_id"]:
        reason = "owner"
    elif member["role"] in ("admin", "guru"):
        reason = "staff"
    elif doc["price"] == 0 and doc["type"] != "class":
        reason = "free"
    elif await has_purchase(member["user_id"], product_id):
        reason = "purchased"
    else:
        return ProductAccess(has_access=False, reason="none")
    return ProductAccess(has_access=True, reason=reason, content_url=doc.get("content_url", ""), body_html=doc.get("body_html", ""))


_preview_cache: dict[str, bytes] = {}


@router.get("/products/{product_id}/preview.pdf")
async def ebook_preview(product_id: str):
    """Only the teacher-chosen pages (max 10) — the full file never leaves the server."""
    doc = await db.products.find_one({"id": product_id, "published": True, "type": "ebook"}, {"_id": 0})
    pages = sorted({p for p in (doc or {}).get("preview_pages", []) if p >= 1})[:10]
    if not doc or not pages:
        raise HTTPException(status_code=404, detail="Pratinjau tidak tersedia")
    key = f"{product_id}:{doc['content_url']}:{pages}"
    if key not in _preview_cache:
        try:
            async with httpx.AsyncClient(timeout=30, follow_redirects=True) as c:
                r = await c.get(doc["content_url"])
                r.raise_for_status()
            reader, writer = PdfReader(io.BytesIO(r.content)), PdfWriter()
            for p in pages:
                if p <= len(reader.pages):
                    writer.add_page(reader.pages[p - 1])
            buf = io.BytesIO()
            writer.write(buf)
            _preview_cache[key] = buf.getvalue()
        except Exception:
            raise HTTPException(status_code=502, detail="File ebook tidak dapat dibaca")
    return Response(_preview_cache[key], media_type="application/pdf", headers={"Content-Disposition": "inline"})


@router.post("/products/{product_id}/enroll")
async def enroll_free(product_id: str, member: dict = Depends(current_member)):
    from routers.classes import grant_product
    doc = await db.products.find_one({"id": product_id, "published": True}, {"_id": 0})
    if not doc or doc["price"] > 0:
        raise HTTPException(status_code=400, detail="Hanya untuk materi/kelas gratis")
    await grant_product(member["user_id"], doc, "free")
    return {"ok": True}


def _prepare(body: ProductIn) -> dict:
    d = body.model_dump()
    d["body_html"] = clean_html(d["body_html"])
    d["criteria"] = [c.strip()[:60] for c in d["criteria"] if c.strip()]
    if d["facility"] == "class" or d["type"] == "class":
        from routers.classes import plan_criteria
        d["type"], d["facility"] = "class", "class"
        d["meeting_criteria"] = plan_criteria(d["meetings"], d["meeting_criteria"], d["criteria"])
    if d["type"] == "hardware":
        d["facility"] = "animation"
    if d["type"] == "ebook" and not d["body_html"] and not d["content_url"]:
        raise HTTPException(status_code=400, detail="Tulis isi ebook terlebih dahulu")
    if d["type"] == "video" and not d["content_url"]:
        raise HTTPException(status_code=400, detail="Isi link video (YouTube/MP4)")
    return d


@router.post("/products", response_model=ProductFull, status_code=201)
async def create_product(body: ProductIn, member: dict = Depends(require_role("guru", "admin"))):
    doc = {
        **_prepare(body),
        "id": str(uuid.uuid4()),
        "owner_id": member["user_id"],
        "teacher_name": member.get("name") or "Guru RoboEdu",
        "created_at": now_iso(),
    }
    await db.products.insert_one(doc)
    doc.pop("_id", None)
    return doc


@router.put("/products/{product_id}", response_model=ProductFull)
async def update_product(product_id: str, body: ProductIn, member: dict = Depends(require_role("guru", "admin"))):
    scope = {} if member["role"] == "admin" else {"owner_id": member["user_id"]}
    doc = await db.products.find_one_and_update(
        {"id": product_id, **scope}, {"$set": _prepare(body)}, projection={"_id": 0}, return_document=True
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Materi tidak ditemukan")
    return doc


@router.delete("/products/{product_id}", status_code=204)
async def delete_product(product_id: str, member: dict = Depends(require_role("guru", "admin"))):
    scope = {} if member["role"] == "admin" else {"owner_id": member["user_id"]}
    if (await db.products.delete_one({"id": product_id, **scope})).deleted_count == 0:
        raise HTTPException(status_code=404, detail="Materi tidak ditemukan")


@router.get("/me/library", response_model=list[ProductFull])
async def my_library(member: dict = Depends(current_member)):
    if member["role"] in ("admin", "guru"):
        return await db.products.find({"published": True, "type": {"$ne": "class"}}, {"_id": 0}).sort("created_at", -1).to_list(1000)
    owned = await db.purchases.distinct("product_id", {"user_id": member["user_id"]})
    query = {"published": True, "type": {"$ne": "class"}, "$or": [{"id": {"$in": owned}}, {"price": 0}]}
    return await db.products.find(query, {"_id": 0}).sort("created_at", -1).to_list(1000)
