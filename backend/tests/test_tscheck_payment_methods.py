"""Criterion: Payment methods — GoPay/OVO/DANA (ewallet via Midtrans) is disabled while
MIDTRANS_SERVER_KEY is unset; card (Stripe test) checkout still works for a paid product."""
import os

import pytest


def test_payment_methods_ewallet_disabled_card_enabled(client):
    r = client.get("/payments/methods")
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["card"] is True
    # Per spec_deviations: ewallet stays disabled until MIDTRANS_SERVER_KEY is configured.
    midtrans_key_set = bool(os.environ.get("MIDTRANS_SERVER_KEY"))
    assert data["ewallet"] == midtrans_key_set


def test_card_checkout_works_for_paid_product(client, siswa_headers):
    # seed-3 is a paid product (Rp75.000) per seed_facts.
    r = client.post(
        "/payments/checkout",
        headers=siswa_headers,
        json={"product_id": "seed-3", "method": "card", "origin_url": "http://localhost:3000"},
    )
    if r.status_code == 400 and "sudah memiliki" in r.json().get("detail", ""):
        pytest.skip("siswa test user already owns seed-3 from earlier smoke tests")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["url"], "checkout should return a Stripe Checkout URL"
    assert body["session_id"]
