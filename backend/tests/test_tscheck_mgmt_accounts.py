"""Admin manages Investor/Eksekutor accounts (Revisi v8).

Happy path: create -> edit -> soft-delete a tscheck- eksekutor account as admin.
Failure cases: duplicate email -> 409; investor share that pushes the active total
over 100% -> 400. Non-admin creation is covered by test_tscheck_mgmt_access_control.py.
"""
import time

BASE = {
    "name": "tscheck-mgmt-acc",
    "kind": "eksekutor",
    "bank_name": "TSCHECK BANK",
    "account_holder": "TSCHECK HOLDER",
    "permissions": ["hardware", "expenses"],
    "share_percent": 0,
    "capital_slots": [],
    "active": True,
}


def _email(tag: str) -> str:
    return f"tscheck-mgmt-{tag}-{int(time.time() * 1000)}@example.com"


def test_create_edit_delete_account(client, admin_headers):
    email = _email("crud")
    body = {**BASE, "email": email}
    r = client.post("/admin/management/accounts", json=body, headers=admin_headers)
    assert r.status_code == 201, r.text
    acc = r.json()
    assert acc["email"] == email.lower()
    acc_id = acc["id"]

    r = client.put(f"/admin/management/accounts/{acc_id}", json={**body, "name": "tscheck-mgmt-acc-edited"}, headers=admin_headers)
    assert r.status_code == 200, r.text
    assert r.json()["name"] == "tscheck-mgmt-acc-edited"

    r = client.delete(f"/admin/management/accounts/{acc_id}", headers=admin_headers)
    assert r.status_code == 204, r.text

    listing = client.get("/admin/management/accounts", headers=admin_headers).json()
    assert acc_id not in {a["id"] for a in listing}


def test_duplicate_email_rejected(client, admin_headers):
    email = _email("dup")
    body = {**BASE, "email": email}
    r1 = client.post("/admin/management/accounts", json=body, headers=admin_headers)
    assert r1.status_code == 201, r1.text
    acc_id = r1.json()["id"]

    r2 = client.post("/admin/management/accounts", json={**body, "name": "tscheck-mgmt-dup-2"}, headers=admin_headers)
    assert r2.status_code == 409, r2.text

    client.delete(f"/admin/management/accounts/{acc_id}", headers=admin_headers)


def test_investor_share_over_100_rejected(client, admin_headers):
    others = client.get("/admin/management/accounts", headers=admin_headers).json()
    active_investor_total = sum(a.get("share_percent", 0) for a in others if a["kind"] == "investor" and a["active"])

    body = {
        **BASE, "email": _email("share"), "kind": "investor",
        "share_percent": max(0.01, 100.0001 - active_investor_total + 1),
    }
    r = client.post("/admin/management/accounts", json=body, headers=admin_headers)
    assert r.status_code == 400, r.text
