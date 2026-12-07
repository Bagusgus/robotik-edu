"""Criterion: Private class controls — a Student cannot end a class; only the Teacher can."""
import pytest


@pytest.fixture
def tscheck_class(client, guru_headers, siswa_id):
    r = client.post(
        "/classes",
        headers=guru_headers,
        json={
            "title": "tscheck-class-controls",
            "student_id": siswa_id,
            "meetings_total": 2,
            "duration_min": 5,
        },
    )
    assert r.status_code == 201, r.text
    doc = r.json()
    assert doc["status"] == "scheduled"
    yield doc


def test_student_cannot_end_class(client, guru_headers, siswa_headers, tscheck_class):
    class_id = tscheck_class["id"]

    # Teacher starts the meeting.
    r = client.post(f"/classes/{class_id}/start", headers=guru_headers)
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "active"

    # Student attempts to end it -> must be rejected.
    r = client.post(f"/classes/{class_id}/end", headers=siswa_headers)
    assert r.status_code == 403, r.text
    assert "Teacher" in r.json()["detail"]

    # Class remains active (student's rejected call made no state change).
    r = client.get(f"/classes/{class_id}", headers=guru_headers)
    assert r.status_code == 200
    assert r.json()["status"] == "active"

    # Teacher ends it successfully -> meetings_done increments, status back to scheduled (1 meeting remains).
    r = client.post(f"/classes/{class_id}/end", headers=guru_headers)
    assert r.status_code == 200, r.text
    ended = r.json()
    assert ended["meetings_done"] == 1
    assert ended["status"] == "scheduled"
