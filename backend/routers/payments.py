"""Payments: Stripe (card, test) and Midtrans Snap (GoPay / OVO / DANA / QRIS)."""
import base64
import hashlib
import hmac
import logging
import os
import uuid

import certifi
import httpx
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


# ---------- Midtrans ----------
def _mid_key() -> str:
    return os.environ.get("MIDTRANS_SERVER_KEY", "")


def _mid_prod() -> bool:
    return os.environ.get("MIDTRANS_IS_PRODUCTION", "false").lower() == "true"


def _mid_headers() -> dict:
    auth = base64.b64encode(f"{_mid_key()}:".encode()).decode()
    return {"Accept": "application/json", "Content-Type": "application/json", "Authorization": f"Basic {auth}"}


async def _midtrans_create(order_id: str, amount: int, title: str, user: dict, finish_url: str) -> str:
    if not _mid_key():
        raise HTTPException(status_code=503, detail="Pembayaran GoPay/OVO/DANA belum diaktifkan (kunci Midtrans belum diisi)")
    snap = "https://app.midtrans.com" if _mid_prod() else "https://app.sandbox.midtrans.com"
    payload = {
        "transaction_details": {"order_id": order_id, "gross_amount": amount},
        "item_details": [{"id": order_id[:50], "price": amount, "quantity": 1, "name": title[:50]}],
        "customer_details": {"first_name": (user.get("name") or "Pelanggan")[:50], "email": user.get("email") or ""},
        "enabled_payments": ["gopay", "ovo", "dana", "shopeepay", "other_qris"],
        "callbacks": {"finish": finish_url},
    }
    async with httpx.AsyncClient(timeout=20) as c:
        r = await c.post(f"{snap}/snap/v1/transactions", headers=_mid_headers(), json=payload)
    if r.status_code not in (200, 201):
        logger.error("midtrans create failed: %s", r.status_code)
        raise HTTPException(status_code=502, detail="Gagal membuat pembayaran Midtrans")
    return r.json()["redirect_url"]


async def _midtrans_status(order_id: str) -> dict:
    api = "https://api.midtrans.com" if _mid_prod() else "https://api.sandbox.midtrans.com"
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.get(f"{api}/v2/{order_id}/status", headers=_mid_headers())
    return r.json() if r.status_code < 400 else {}


def _mid_paid(st: dict) -> bool:
    s = st.get("transaction_status")
    return s == "settlement" or (s == "capture" and st.get("fraud_status") in (None, "accept"))


async def start_payment(request: Request, method: str, *, amount: float, title: str, user: dict, origin: str,
                        cancel_path: str, tx_extra: dict) -> tuple[str, str]:
    """Creates a Stripe or Midtrans session + payment_transactions row. Returns (redirect_url, session_id)."""
    if method == "ewallet":
        sid = f"RE-{uuid.uuid4().hex[:20]}"
        url = await _midtrans_create(sid, int(round(amount)), title, user, f"{origin}/pembayaran/sukses?session_id={sid}")
        provider = "midtrans"
    else:
        req = CheckoutSessionRequest(
            amount=amount, currency="idr",
            success_url=f"{origin}/pembayaran/sukses?session_id={{CHECKOUT_SESSION_ID}}",
            cancel_url=f"{origin}{cancel_path}",
            metadata={"user_id": user.get("user_id", ""), "kind": tx_extra.get("kind", "product")},
        )
        try:
            session = await _checkout(request).create_checkout_session(req)
        except Exception as exc:
            logger.error("checkout failed: %s", exc)
            raise HTTPException(status_code=502, detail="Gagal membuat sesi pembayaran")
        url, sid, provider = session.url, session.session_id, "stripe"
    await db.payment_transactions.insert_one({
        "session_id": sid, "provider": provider, "user_id": user.get("user_id", ""), "user_email": user.get("email", ""),
        "product_title": title, "amount": amount, "currency": "idr", "status": "initiated", "payment_status": "pending",
        "kind": "product", **tx_extra, "created_at": now_iso(), "updated_at": now_iso(),
    })
    return url, sid


async def _fulfil(session_id: str) -> None:
    """Idempotent: mark paid once, then grant every product (or confirm the event seat)."""
    tx = await db.payment_transactions.find_one_and_update(
        {"session_id": session_id, "payment_status": {"$ne": "paid"}},
        {"$set": {"status": "complete", "payment_status": "paid", "updated_at": now_iso()}},
    )
    if not tx:
        return
    if tx.get("kind") == "event":
        await db.event_registrations.update_one({"id": tx["registration_id"]}, {"$set": {"payment_status": "paid"}})
        return
    ids = tx.get("product_ids") or [tx["product_id"]]
    for p in await db.products.find({"id": {"$in": ids}}, {"_id": 0}).to_list(100):
        if p["type"] == "hardware":
            await db.hardware_sales.update_one({"session_id": session_id, "product_id": p["id"]}, {"$setOnInsert": {
                "session_id": session_id, "product_id": p["id"], "user_id": tx["user_id"], "qty": 1, "price": p["price"], "created_at": now_iso()}}, upsert=True)
            await db.products.update_one({"id": p["id"], "stock": {"$gt": 0}}, {"$inc": {"stock": -1}})
            continue
        await grant_product(tx["user_id"], p, session_id)
    await db.carts.update_one({"user_id": tx["user_id"]}, {"$pull": {"product_ids": {"$in": ids}}})


# ---------- cart (students) ----------
async def _cart_ids(uid: str) -> list[str]:
    doc = await db.carts.find_one({"user_id": uid}, {"_id": 0})
    return (doc or {}).get("product_ids", [])


@router.get("/cart", response_model=list[Product])
async def get_cart(member: dict = Depends(current_member)):
    ids = await _cart_ids(member["user_id"])
    return await db.products.find({"id": {"$in": ids}, "published": True}, {"_id": 0, "content_url": 0, "body_html": 0}).to_list(100)


@router.post("/cart/{product_id}", response_model=list[Product])
async def add_to_cart(product_id: str, member: dict = Depends(current_member)):
    p = await db.products.find_one({"id": product_id, "published": True}, {"_id": 0})
    if not p or p["price"] <= 0:
        raise HTTPException(status_code=400, detail="Materi tidak bisa ditambahkan ke keranjang")
    if p["type"] == "hardware" and p.get("stock", 0) < 1:
        raise HTTPException(status_code=400, detail="Stok hardware habis")
    if p["type"] != "hardware" and await db.purchases.find_one({"user_id": member["user_id"], "product_id": product_id}):
        raise HTTPException(status_code=400, detail="Anda sudah memiliki materi ini")
    await db.carts.update_one({"user_id": member["user_id"]}, {"$addToSet": {"product_ids": product_id}}, upsert=True)
    return await get_cart(member)


@router.delete("/cart/{product_id}", response_model=list[Product])
async def remove_from_cart(product_id: str, member: dict = Depends(current_member)):
    await db.carts.update_one({"user_id": member["user_id"]}, {"$pull": {"product_ids": product_id}})
    return await get_cart(member)


@router.get("/payments/methods")
async def payment_methods():
    return {"card": True, "ewallet": bool(_mid_key())}


@router.post("/payments/checkout", response_model=CheckoutOut)
async def create_checkout(body: CheckoutIn, request: Request, member: dict = Depends(current_member)):
    ids = body.product_ids or ([body.product_id] if body.product_id else [])
    owned = set(await db.purchases.distinct("product_id", {"user_id": member["user_id"]}))
    products = [p for p in await db.products.find({"id": {"$in": ids}, "published": True}, {"_id": 0}).to_list(100)
                if p["price"] > 0 and (p["type"] == "hardware" and p.get("stock", 0) > 0 or p["type"] != "hardware" and p["id"] not in owned)]
    if not products:
        raise HTTPException(status_code=400, detail="Tidak ada materi berbayar yang bisa dibeli")
    total = float(sum(p["price"] for p in products))
    first = products[0]
    title = first["title"] + (f" + {len(products) - 1} lainnya" if len(products) > 1 else "")
    url, sid = await start_payment(
        request, body.method, amount=total, title=title, user=member, origin=body.origin_url.rstrip("/"),
        cancel_path="/keranjang?batal=1" if len(products) > 1 else f"/produk/{first['id']}?batal=1",
        tx_extra={"kind": "product", "product_id": first["id"], "product_ids": [p["id"] for p in products]},
    )
    return CheckoutOut(url=url, session_id=sid)


@router.get("/payments/status/{session_id}", response_model=PaymentStatus)
async def payment_status(session_id: str, request: Request):
    tx = await db.payment_transactions.find_one({"session_id": session_id}, {"_id": 0})
    if not tx:
        raise HTTPException(status_code=404, detail="Transaksi tidak ditemukan")
    if tx["payment_status"] != "paid":
        try:
            if tx.get("provider") == "midtrans":
                st = await _midtrans_status(session_id)
                if _mid_paid(st):
                    await _fulfil(session_id)
                elif st.get("transaction_status") in ("expire", "cancel", "deny", "failure"):
                    await db.payment_transactions.update_one(
                        {"session_id": session_id, "payment_status": {"$ne": "paid"}},
                        {"$set": {"status": st["transaction_status"], "payment_status": "expired", "updated_at": now_iso()}})
            else:
                st = await _checkout(request).get_checkout_status(session_id)
                if st.payment_status == "paid":
                    await _fulfil(session_id)
                elif st.status == "expired":
                    await db.payment_transactions.update_one(
                        {"session_id": session_id, "payment_status": {"$ne": "paid"}},
                        {"$set": {"status": "expired", "payment_status": "expired", "updated_at": now_iso()}})
        except Exception as exc:
            logger.warning("status check failed: %s", exc)
        tx = await db.payment_transactions.find_one({"session_id": session_id}, {"_id": 0})
    return PaymentStatus(session_id=session_id, status=tx["status"], payment_status=tx["payment_status"],
                         product_id=tx.get("product_id", ""), kind=tx.get("kind", "product"))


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


@router.post("/payments/midtrans/notification")
async def midtrans_notification(request: Request):
    n = await request.json()
    if any(not n.get(k) for k in ("order_id", "status_code", "gross_amount", "signature_key")):
        raise HTTPException(status_code=400, detail="Invalid notification")
    secret = os.environ.get("MIDTRANS_SIGNATURE_SECRET_KEY") or _mid_key()
    expected = hashlib.sha512(f"{n['order_id']}{n['status_code']}{n['gross_amount']}{secret}".encode()).hexdigest()
    if not secret or not hmac.compare_digest(expected, n["signature_key"]):
        raise HTTPException(status_code=403, detail="Invalid signature")
    if _mid_paid(n):
        await _fulfil(n["order_id"])
    return {"ok": True}
