"""Access control for the Management dashboard (Revisi v8).

GET /api/management/dashboard must 403 for accounts that are neither a management
account (investor/eksekutor) nor the real admin. /api/admin/management/* must 403 for
any non-admin caller.
"""


def test_dashboard_403_for_siswa(client, siswa_headers):
    r = client.get("/management/dashboard", headers=siswa_headers)
    assert r.status_code == 403, r.text


def test_dashboard_403_for_guru(client, guru_headers):
    r = client.get("/management/dashboard", headers=guru_headers)
    assert r.status_code == 403, r.text


def test_dashboard_200_for_admin(client, admin_headers):
    r = client.get("/management/dashboard", headers=admin_headers)
    assert r.status_code == 200, r.text
    assert "shares" in r.json()


def test_admin_management_accounts_403_for_non_admin(client, guru_headers, siswa_headers):
    r1 = client.get("/admin/management/accounts", headers=guru_headers)
    assert r1.status_code == 403, r1.text
    r2 = client.get("/admin/management/accounts", headers=siswa_headers)
    assert r2.status_code == 403, r2.text


def test_admin_management_expenses_scheme_403_for_non_admin(client, guru_headers):
    r1 = client.get("/admin/management/expenses", headers=guru_headers)
    assert r1.status_code == 403, r1.text
    r2 = client.get("/admin/management/scheme", headers=guru_headers)
    assert r2.status_code == 403, r2.text


def test_admin_management_accounts_200_for_admin(client, admin_headers):
    r = client.get("/admin/management/accounts", headers=admin_headers)
    assert r.status_code == 200, r.text
    assert isinstance(r.json(), list)
