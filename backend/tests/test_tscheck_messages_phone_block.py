"""Criterion: Messages with phone blocking — sending text with a phone number is rejected (400),
normal text succeeds, and a Student cannot message a Teacher directly (403, only Admin)."""
import pytest


def test_phone_number_rejected_and_normal_text_sent(client, siswa_headers, admin_headers, clerk_tokens):
    admin_id = clerk_tokens["admin"]["user_id"]

    # Phone number embedded in text -> 400.
    r = client.post(
        f"/inbox/{admin_id}",
        headers=siswa_headers,
        json={"text": "Hubungi saya di 0812 3456 7890 ya"},
    )
    assert r.status_code == 400, r.text

    # Normal text -> 201.
    r = client.post(
        f"/inbox/{admin_id}",
        headers=siswa_headers,
        json={"text": "tscheck: halo admin, ini pesan biasa tanpa nomor telepon"},
    )
    assert r.status_code == 201, r.text
    assert "tscheck" in r.json()["text"]


def test_student_cannot_message_teacher_directly(client, siswa_headers, guru_id):
    r = client.post(
        f"/inbox/{guru_id}",
        headers=siswa_headers,
        json={"text": "tscheck: siswa coba kirim ke guru langsung"},
    )
    assert r.status_code == 403, r.text
