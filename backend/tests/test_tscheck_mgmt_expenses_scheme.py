"""Expenses CRUD and profit-sharing scheme (Revisi v8), admin-only.

Happy path: add -> edit -> delete a tscheck- expense row, Ringkasan total reflects it.
Failure case: scheme phases with out-of-order end dates -> 400.
"""
import time


def test_add_edit_delete_expense_updates_total(client, admin_headers):
    before = client.get("/management/dashboard", headers=admin_headers).json()["expenses_total"]

    body = {"date": "2026-01-15", "category": f"tscheck-cat-{int(time.time())}", "amount": 12345, "note": "tscheck"}
    r = client.post("/admin/management/expenses", json=body, headers=admin_headers)
    assert r.status_code == 201, r.text
    exp = r.json()

    after_add = client.get("/management/dashboard", headers=admin_headers).json()["expenses_total"]
    assert after_add == before + 12345

    r = client.put(f"/admin/management/expenses/{exp['id']}", json={**body, "amount": 54321}, headers=admin_headers)
    assert r.status_code == 200, r.text
    assert r.json()["amount"] == 54321

    after_edit = client.get("/management/dashboard", headers=admin_headers).json()["expenses_total"]
    assert after_edit == before + 54321

    r = client.delete(f"/admin/management/expenses/{exp['id']}", headers=admin_headers)
    assert r.status_code == 204, r.text

    after_delete = client.get("/management/dashboard", headers=admin_headers).json()["expenses_total"]
    assert after_delete == before


def test_scheme_out_of_order_end_dates_rejected(client, admin_headers):
    original = client.get("/admin/management/scheme", headers=admin_headers).json()

    bad = {"phases": [
        {"name": "Tahap 1", "percent": 100, "end_date": ""},
        {"name": "Tahap 2", "percent": 30, "end_date": "2027-12-31"},
        {"name": "Tahap 3", "percent": 10, "end_date": "2020-01-01"},  # before Tahap 2's end date
    ]}
    r = client.put("/admin/management/scheme", json=bad, headers=admin_headers)
    assert r.status_code == 400, r.text

    # scheme must be unchanged after the rejected write
    still = client.get("/admin/management/scheme", headers=admin_headers).json()
    assert still == original


def test_scheme_valid_order_accepted_and_restored(client, admin_headers):
    original = client.get("/admin/management/scheme", headers=admin_headers).json()

    good = {"phases": original["phases"] + [{"name": "tscheck-tahap-tmp", "percent": 5, "end_date": "2029-01-01"}]}
    r = client.put("/admin/management/scheme", json=good, headers=admin_headers)
    assert r.status_code == 200, r.text
    assert len(r.json()["phases"]) == len(original["phases"]) + 1

    restore = client.put("/admin/management/scheme", json=original, headers=admin_headers)
    assert restore.status_code == 200, restore.text
    assert restore.json() == original
