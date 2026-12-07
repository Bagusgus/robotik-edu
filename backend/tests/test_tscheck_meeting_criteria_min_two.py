"""Criterion: Per-meeting assessment indices — POST /classes rejects a plan where any
meeting has fewer than 2 assessment indices (400), and accepts a valid per-meeting plan
where each meeting's own indices are stored (not just the shared fallback)."""


def test_create_class_rejects_meeting_with_one_index(client, guru_headers, siswa_id):
    r = client.post(
        "/classes",
        headers=guru_headers,
        json={
            "title": "tscheck-criteria-reject",
            "student_id": siswa_id,
            "meetings_total": 2,
            "duration_min": 5,
            "meeting_criteria": [["Logika", "Kreativitas"], ["HanyaSatu"]],
        },
    )
    assert r.status_code == 400, r.text
    assert "Pertemuan 2" in r.json()["detail"]


def test_create_class_accepts_distinct_per_meeting_indices(client, guru_headers, siswa_id):
    r = client.post(
        "/classes",
        headers=guru_headers,
        json={
            "title": "tscheck-criteria-ok",
            "student_id": siswa_id,
            "meetings_total": 2,
            "duration_min": 5,
            "meeting_criteria": [["Logika", "Kreativitas"], ["Presentasi", "Kerjasama"]],
        },
    )
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["meeting_criteria"] == [["Logika", "Kreativitas"], ["Presentasi", "Kerjasama"]]

    class_id = body["id"]
    r = client.post(f"/classes/{class_id}/start", headers=guru_headers)
    assert r.status_code == 200, r.text
    r = client.post(f"/classes/{class_id}/end", headers=guru_headers)
    assert r.status_code == 200, r.text

    r = client.get(f"/classes/{class_id}/sessions", headers=guru_headers)
    assert r.status_code == 200, r.text
    session1 = next(s for s in r.json() if s["no"] == 1)
    # Meeting 1's own indices (not meeting 2's) are attached to the finished session.
    assert session1["criteria"] == ["Logika", "Kreativitas"]
