"""Criterion: Max 3 online classes — the slot picker's backing API (GET /classes/availability
and POST /classes) rejects a 4th class overlapping a slot already holding 3 (409), and
POST /classes/{id}/start rejects starting a new class once 3 are already active (409).

The active-class cap is a global count (not scoped to one teacher/student pair), so the second
test seeds its own 3 synthetic "active" rows directly in Mongo (arrange step, not mocking the
API under test) to keep the window where the global cap is saturated to a single HTTP call -
avoiding cross-talk with other test modules that run concurrently under pytest-xdist.
"""
import sys
import uuid
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from lib.db import db  # noqa: E402
from models.schemas import now_iso  # noqa: E402

FAR_FUTURE = "2031-06-15T03:00:00+00:00"  # unused slot, won't collide with real scheduling


def _create(client, guru_headers, siswa_id, title, scheduled_at="", **extra):
    payload = {
        "title": title,
        "student_id": siswa_id,
        "meetings_total": 1,
        "duration_min": 30,
        "scheduled_at": scheduled_at,
    }
    payload.update(extra)
    return client.post("/classes", headers=guru_headers, json=payload)


@pytest.fixture
def made_classes(client, guru_headers):
    created = []
    yield created
    for cid in created:
        client.post(f"/classes/{cid}/end", headers=guru_headers)
        client.post(f"/classes/{cid}/decline", headers=guru_headers)


def test_fourth_overlapping_class_rejected(client, guru_headers, siswa_id, made_classes):
    for i in range(3):
        r = _create(client, guru_headers, siswa_id, f"tscheck-slot-{i}", scheduled_at=FAR_FUTURE)
        assert r.status_code == 201, r.text
        made_classes.append(r.json()["id"])

    r = _create(client, guru_headers, siswa_id, "tscheck-slot-4th", scheduled_at=FAR_FUTURE)
    assert r.status_code == 409, r.text
    assert "Slot penuh" in r.json()["detail"]


@pytest.mark.asyncio
async def test_start_rejected_once_three_active(client, guru_headers, guru_id, siswa_id):
    synthetic_ids = [f"tscheck-online-synth-{uuid.uuid4().hex[:8]}" for _ in range(3)]
    docs = [
        {
            "id": cid, "title": "tscheck-online-synthetic", "note": "", "scheduled_at": "",
            "teacher_id": guru_id, "teacher_name": "Teacher", "student_id": siswa_id, "student_name": "Student",
            "status": "active", "created_by": "guru", "created_at": now_iso(), "started_at": now_iso(), "ended_at": "",
            "project": {"blocks_json": {}, "code": "", "mode": "animation", "board": "uno", "editor": "blocks"},
            "meetings_total": 1, "meetings_done": 0, "duration_min": 30,
            "criteria": ["Pemahaman", "Praktik"], "meeting_criteria": [["Pemahaman", "Praktik"]], "locked": False,
        }
        for cid in synthetic_ids
    ]
    await db.classes.insert_many(docs)
    try:
        # Global cap is now at >= 3; a brand new class must fail to start.
        r = _create(client, guru_headers, siswa_id, "tscheck-online-extra")
        assert r.status_code == 201, r.text
        extra_id = r.json()["id"]
        try:
            r = client.post(f"/classes/{extra_id}/start", headers=guru_headers)
            assert r.status_code == 409, r.text
            assert "Maksimal" in r.json()["detail"]
        finally:
            client.post(f"/classes/{extra_id}/decline", headers=guru_headers)
    finally:
        await db.classes.delete_many({"id": {"$in": synthetic_ids}})
