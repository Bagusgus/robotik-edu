import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException

from lib.auth import current_member, require_role
from lib.db import db
from models.schemas import Product, ProductAccess, ProductFull, ProductIn, now_iso

router = APIRouter()


async def has_purchase(user_id: str, product_id: str) -> bool:
    return await db.purchases.find_one({"user_id": user_id, "product_id": product_id}) is not None


@router.get("/products", response_model=list[Product])
async def list_products(type: Optional[str] = None, age: Optional[str] = None, q: Optional[str] = None):
    query: dict = {"published": True}
    if type in ("ebook", "video"):
        query["type"] = type
    if age in ("5-8", "9-13", "14-18"):
        query["age_group"] = age
    if q:
        query["title"] = {"$regex": q, "$options": "i"}
    docs = await db.products.find(query, {"_id": 0, "content_url": 0}).sort("created_at", -1).to_list(500)
    return docs


@router.get("/products/mine", response_model=list[ProductFull])
async def my_products(member: dict = Depends(require_role("guru", "admin"))):
    scope = {} if member["role"] == "admin" else {"owner_id": member["user_id"]}
    return await db.products.find(scope, {"_id": 0}).sort("created_at", -1).to_list(1000)


@router.get("/products/{product_id}", response_model=Product)
async def get_product(product_id: str):
    doc = await db.products.find_one({"id": product_id, "published": True}, {"_id": 0, "content_url": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Materi tidak ditemukan")
    return doc


@router.get("/products/{product_id}/access", response_model=ProductAccess)
async def product_access(product_id: str, member: dict = Depends(current_member)):
    doc = await db.products.find_one({"id": product_id}, {"_id": 0})
    if not doc or (not doc.get("published") and member["role"] != "admin" and doc["owner_id"] != member["user_id"]):
        raise HTTPException(status_code=404, detail="Materi tidak ditemukan")
    if doc["owner_id"] == member["user_id"]:
        reason = "owner"
    elif member["role"] in ("admin", "guru"):
        reason = "staff"
    elif doc["price"] == 0:
        reason = "free"
    elif await has_purchase(member["user_id"], product_id):
        reason = "purchased"
    else:
        return ProductAccess(has_access=False, reason="none")
    return ProductAccess(has_access=True, reason=reason, content_url=doc["content_url"])


@router.post("/products", response_model=ProductFull, status_code=201)
async def create_product(body: ProductIn, member: dict = Depends(require_role("guru", "admin"))):
    doc = {
        **body.model_dump(),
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
        {"id": product_id, **scope}, {"$set": body.model_dump()}, projection={"_id": 0}, return_document=True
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
        return await db.products.find({"published": True}, {"_id": 0}).sort("created_at", -1).to_list(1000)
    owned = await db.purchases.distinct("product_id", {"user_id": member["user_id"]})
    query = {"published": True, "$or": [{"id": {"$in": owned}}, {"price": 0}]}
    return await db.products.find(query, {"_id": 0}).sort("created_at", -1).to_list(1000)
