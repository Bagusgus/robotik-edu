import logging
import os
from datetime import datetime, timezone

import certifi
import stripe
from emergentintegrations.payments.stripe.checkout import CheckoutSessionRequest, StripeCheckout
from fastapi import APIRouter, Depends, HTTPException, Request

from lib.auth import current_member
from lib.db import db
from models.schemas import CheckoutIn, CheckoutOut, PaymentStatus, now_iso

# The Stripe SDK's bundled CA list misses the integration proxy's issuer; certifi has it.
stripe.ca_bundle_path = certifi.where()

router = APIRouter()
logger = logging.getLogger(__name__)


def _checkout(request: Request) -> StripeCheckout:
    webhook_url = f"{str(request.base_url)}api/webhook/stripe"
    return StripeCheckout(api_key=os.environ["STRIPE_API_KEY"], webhook_url=webhook_url)


async def _fulfil(session_id: str) -> None:
    """Idempotent: mark paid once, then grant the purchase."""
    tx = await db.payment_transactions.find_one_and_update(
        {"session_id": session_id, "payment_status": {"$ne": "paid"}},
        {"$set": {"status": "complete", "payment_status": "paid", "updated_at": now_iso()}},
    )
    if tx:
        await db.purchases.update_one(
            {"user_id": tx["user_id"], "product_id": tx["product_id"]},
            {"$setOnInsert": {"user_id": tx["user_id"], "product_id": tx["product_id"],
                              "session_id": session_id, "created_at": now_iso()}},
            upsert=True,
        )


@router.post("/payments/checkout", response_model=CheckoutOut)
async def create_checkout(body: CheckoutIn, request: Request, member: dict = Depends(current_member)):
    product = await db.products.find_one({"id": body.product_id, "published": True}, {"_id": 0})
    if not product:
        raise HTTPException(status_code=404, detail="Materi tidak ditemukan")
    if product["price"] <= 0:
        raise HTTPException(status_code=400, detail="Materi ini gratis, tidak perlu pembayaran")
    if await db.purchases.find_one({"user_id": member["user_id"], "product_id": body.product_id}):
        raise HTTPException(status_code=400, detail="Anda sudah memiliki materi ini")

    origin = body.origin_url.rstrip("/")
    req = CheckoutSessionRequest(
        amount=float(product["price"]),
        currency="idr",
        success_url=f"{origin}/pembayaran/sukses?session_id={{CHECKOUT_SESSION_ID}}",
        cancel_url=f"{origin}/produk/{product['id']}?batal=1",
        metadata={"user_id": member["user_id"], "product_id": product["id"]},
    )
    try:
        session = await _checkout(request).create_checkout_session(req)
    except Exception as exc:
        logger.error("checkout failed: %s", exc)
        raise HTTPException(status_code=502, detail="Gagal membuat sesi pembayaran")
    await db.payment_transactions.insert_one({
        "session_id": session.session_id,
        "user_id": member["user_id"],
        "user_email": member.get("email", ""),
        "product_id": product["id"],
        "product_title": product["title"],
        "amount": float(product["price"]),
        "currency": "idr",
        "status": "initiated",
        "payment_status": "pending",
        "created_at": now_iso(),
        "updated_at": now_iso(),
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
    return PaymentStatus(session_id=session_id, status=tx["status"], payment_status=tx["payment_status"],
                         product_id=tx["product_id"])


@router.post("/webhook/stripe")
async def stripe_webhook(request: Request):
    body = await request.body()
    try:
        evt = await _checkout(request).handle_webhook(body, request.headers.get("Stripe-Signature"))
    except Exception as exc:
        logger.warning("webhook rejected: %s", exc)
        raise HTTPException(status_code=400, detail="Invalid webhook")
    if evt.payment_status == "paid" and evt.session_id:
        await _fulfil(evt.session_id)
    return {"received": True, "at": datetime.now(timezone.utc).isoformat()}
