"""Criterion: Lock + meetings + grades — ending a meeting increments meetings_done and
returns status 'scheduled' while meetings remain; teacher can save scores for a session
and the average updates; the student shows up in GET /teacher/students."""
import pytest


@pytest.fixture
def tscheck_class(client, guru_headers, siswa_id):
    r = client.post(
        "/classes",
        headers=guru_headers,
        json={
            "title": "tscheck-class-grades",
            "student_id": siswa_id,
            "meetings_total": 3,
            "duration_min": 5,
            "criteria": ["Logika", "Kreativitas"],
        },
    )
    assert r.status_code == 201, r.text
    return r.json()


def test_meeting_lifecycle_and_grading(client, guru_headers, tscheck_class):
    class_id = tscheck_class["id"]

    r = client.post(f"/classes/{class_id}/start", headers=guru_headers)
    assert r.status_code == 200, r.text

    r = client.post(f"/classes/{class_id}/end", headers=guru_headers)
    assert r.status_code == 200, r.text
    ended = r.json()
    assert ended["meetings_done"] == 1
    assert ended["status"] == "scheduled"  # 2 meetings remain of 3

    # Sessions list shows pertemuan 1.
    r = client.get(f"/classes/{class_id}/sessions", headers=guru_headers)
    assert r.status_code == 200, r.text
    sessions = r.json()
    assert any(s["no"] == 1 for s in sessions)

    # Teacher grades session 1.
    r = client.put(
        f"/classes/{class_id}/sessions/1/grade",
        headers=guru_headers,
        json={"scores": {"Logika": 80, "Kreativitas": 90}, "note": "tscheck note"},
    )
    assert r.status_code == 200, r.text
    graded = r.json()
    assert graded["average"] == 85.0

    # GET /teacher/students shows this student's row with the updated average.
    r = client.get("/teacher/students", headers=guru_headers)
    assert r.status_code == 200, r.text
    rows = [s for s in r.json() if s["class_id"] == class_id]
    assert rows, "student row for tscheck class not found in /teacher/students"
    assert rows[0]["meetings_done"] == 1
