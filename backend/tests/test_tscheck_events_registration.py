"""Criterion: Events — admin creates an event, it appears on the public /events list (Beranda),
a visitor can register with name/address/whatsapp/email, and admin sees the registrant in
the pendaftar (registrations) list."""
import pytest


@pytest.fixture
def tscheck_event(client, admin_headers):
    r = client.post(
        "/events",
        headers=admin_headers,
        json={
            "title": "TEST_tscheck Event Lomba",
            "description": "tscheck event for automated testing",
            "poster_url": "https://picsum.photos/seed/tscheck/400/300",
            "date": "2026-12-15",
            "time": "09:00",
            "location": "Online",
            "price": 0,
            "published": True,
        },
    )
    assert r.status_code == 201, r.text
    doc = r.json()
    yield doc
    client.delete(f"/events/{doc['id']}", headers=admin_headers)


def test_event_public_listing_and_registration(client, admin_headers, tscheck_event):
    event_id = tscheck_event["id"]

    # Appears on the public listing (what Beranda renders).
    r = client.get("/events")
    assert r.status_code == 200
    assert any(e["id"] == event_id for e in r.json())

    # Public detail page.
    r = client.get(f"/events/{event_id}")
    assert r.status_code == 200
    assert r.json()["title"] == "TEST_tscheck Event Lomba"

    # Visitor registers (no auth required).
    r = client.post(
        f"/events/{event_id}/register",
        json={
            "name": "TEST_ tscheck Pendaftar",
            "address": "Jl. Test No. 1",
            "whatsapp": "081234567899",
            "email": "tscheck.pendaftar@example.com",
            "method": "card",
        },
    )
    assert r.status_code == 201, r.text
    reg = r.json()["registration"]
    assert reg["payment_status"] == "free"  # price 0

    # Admin sees the registrant in the pendaftar list.
    r = client.get(f"/admin/events/{event_id}/registrations", headers=admin_headers)
    assert r.status_code == 200, r.text
    assert any(x["id"] == reg["id"] for x in r.json())
