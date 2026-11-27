import logging
import os

import certifi
import stripe
from emergentintegrations.payments.stripe.checkout import CheckoutSessionRequest, StripeCheckout
from fastapi import APIRouter, Depends, HTTPException, Request

from lib.auth import current_member
from lib.db import db
from models.schemas import CheckoutIn, CheckoutOut, PaymentStatus, Product, now_iso
from routers.classes import grant_product

# The Stripe SDK's bundled CA list misses the integration proxy's issuer; certifi has it.
stripe.ca_bundle_path = certifi.where()

router = APIRouter()
logger = logging.getLogger(__name__)


def _checkout(request: Request) -> StripeCheckout:
    return StripeCheckout(api_key=os.environ["STRIPE_API_KEY"], webhook_url=f"{str(request.base_url)}api/webhook/stripe")


async def _fulfil(session_id: str) -> None:
    """Idempotent: mark paid once, then grant every product in the order."""
    tx = await db.payment_transactions.find_one_and_update(
        {"session_id": session_id, "payment_status": {"$ne": "paid"}},
        {"$set": {"status": "complete", "payment_status": "paid", "updated_at": now_iso()}},
    )
    if not tx:
        return
    ids = tx.get("product_ids") or [tx["product_id"]]
    for p in await db.products.find({"id": {"$in": ids}}, {"_id": 0}).to_list(100):
        await grant_product(tx["user_id"], p, session_id)
    await db.carts.update_one({"user_id": tx["user_id"]}, {"$pull": {"product_ids": {"$in": ids}}})


# ---------- cart (students) ----------
async def _cart_ids(uid: str) -> list[str]:
    doc = await db.carts.find_one({"user_id": uid}, {"_id": 0})
    return (doc or {}).get("product_ids", [])


@router.get("/cart", response_model=list[Product])
async def get_cart(member: dict = Depends(current_member)):
    ids = await _cart_ids(member["user_id"])
    return await db.products.find({"id": {"$in": ids}, "published": True}, {"_id": 0, "content_url": 0}).to_list(100)


@router.post("/cart/{product_id}", response_model=list[Product])
async def add_to_cart(product_id: str, member: dict = Depends(current_member)):
    p = await db.products.find_one({"id": product_id, "published": True}, {"_id": 0})
    if not p or p["price"] <= 0:
        raise HTTPException(status_code=400, detail="Materi tidak bisa ditambahkan ke keranjang")
    if await db.purchases.find_one({"user_id": member["user_id"], "product_id": product_id}):
        raise HTTPException(status_code=400, detail="Anda sudah memiliki materi ini")
    await db.carts.update_one({"user_id": member["user_id"]}, {"$addToSet": {"product_ids": product_id}}, upsert=True)
    return await get_cart(member)


@router.delete("/cart/{product_id}", response_model=list[Product])
async def remove_from_cart(product_id: str, member: dict = Depends(current_member)):
    await db.carts.update_one({"user_id": member["user_id"]}, {"$pull": {"product_ids": product_id}})
    return await get_cart(member)


@router.post("/payments/checkout", response_model=CheckoutOut)
async def create_checkout(body: CheckoutIn, request: Request, member: dict = Depends(current_member)):
    ids = body.product_ids or ([body.product_id] if body.product_id else [])
    owned = set(await db.purchases.distinct("product_id", {"user_id": member["user_id"]}))
    products = [p for p in await db.products.find({"id": {"$in": ids}, "published": True}, {"_id": 0}).to_list(100)
                if p["price"] > 0 and p["id"] not in owned]
    if not products:
        raise HTTPException(status_code=400, detail="Tidak ada materi berbayar yang bisa dibeli")
    total = float(sum(p["price"] for p in products))
    origin = body.origin_url.rstrip("/")
    first = products[0]
    req = CheckoutSessionRequest(
        amount=total, currency="idr",
        success_url=f"{origin}/pembayaran/sukses?session_id={{CHECKOUT_SESSION_ID}}",
        cancel_url=f"{origin}/keranjang?batal=1" if len(products) > 1 else f"{origin}/produk/{first['id']}?batal=1",
        metadata={"user_id": member["user_id"], "product_ids": ",".join(p["id"] for p in products)[:450]},
    )
    try:
        session = await _checkout(request).create_checkout_session(req)
    except Exception as exc:
        logger.error("checkout failed: %s", exc)
        raise HTTPException(status_code=502, detail="Gagal membuat sesi pembayaran")
    title = first["title"] + (f" + {len(products) - 1} lainnya" if len(products) > 1 else "")
    await db.payment_transactions.insert_one({
        "session_id": session.session_id, "user_id": member["user_id"], "user_email": member.get("email", ""),
        "product_id": first["id"], "product_ids": [p["id"] for p in products], "product_title": title,
        "amount": total, "currency": "idr", "status": "initiated", "payment_status": "pending",
        "created_at": now_iso(), "updated_at": now_iso(),
    })
    return CheckoutOut(url=session.url, session_id=session.session_id)


@router.get("/payments/status/{session_id}", response_model=PaymentStatus)
async def payment_status(session_id: str, request: Request):
    tx = await db.payment_transactions.find_one({"session_id": session_id}, {"_id": 0})
    if not tx:
        raise HTTPException(status_code=404, detail="Transaksi tidak ditemukan")
    if tx["payment_status"] != "paid":
        try:
            st = await _checkout(request).get_checkout_status(session_id)
            if st.payment_status == "paid":
                await _fulfil(session_id)
            elif st.status == "expired":
                await db.payment_transactions.update_one(
                    {"session_id": session_id, "payment_status": {"$ne": "paid"}},
                    {"$set": {"status": "expired", "payment_status": "expired", "updated_at": now_iso()}},
                )
        except Exception as exc:
            logger.warning("status check failed: %s", exc)
        tx = await db.payment_transactions.find_one({"session_id": session_id}, {"_id": 0})
    return PaymentStatus(session_id=session_id, status=tx["status"], payment_status=tx["payment_status"], product_id=tx["product_id"])


@router.post("/webhook/stripe")
async def stripe_webhook(request: Request):
    try:
        evt = await _checkout(request).handle_webhook(await request.body(), request.headers.get("Stripe-Signature"))
    except Exception as exc:
        logger.warning("webhook rejected: %s", exc)
        raise HTTPException(status_code=400, detail="Invalid webhook")
    if evt.payment_status == "paid" and evt.session_id:
        await _fulfil(evt.session_id)
    return {"received": True}
