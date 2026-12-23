"""Criterion: Each murid has their own program in a '1 Mentor 4 Murid' room.

Uses the seeded active room (guru Farhan + Siswa Budi + Siswa Ani, class id in /tmp/cid2) over
the real WebSocket endpoint: a murid's own `save` updates only their `projects.<uid>` doc, and a
murid's `save` impersonating another murid's `ws` id is silently ignored (server-side ownership
check, not a 4xx - the WS protocol just drops it).
"""
import json
import time
from pathlib import Path

import pytest
import websockets

CID_FILE = Path("/tmp/cid2")
WS_BASE = "ws://localhost:8001/api/ws/classes"


@pytest.fixture
def class_id():
    assert CID_FILE.exists(), "seeded class id file /tmp/cid2 missing"
    return CID_FILE.read_text().strip()


@pytest.fixture
def student_ids(clerk_tokens):
    return {
        "a": clerk_tokens["siswa"]["user_id"],
        "b": clerk_tokens["siswa2"]["user_id"],
    }


async def _connect(class_id, token):
    ws = await websockets.connect(f"{WS_BASE}/{class_id}?token={token}", open_timeout=15)
    welcome = json.loads(await ws.recv())
    assert welcome["type"] == "welcome"
    return ws


async def test_own_save_isolated_other_save_ignored(client, clerk_tokens, class_id, student_ids):
    a_token = clerk_tokens["siswa"]["token"]
    b_token = clerk_tokens["siswa2"]["token"]
    a_uid, b_uid = student_ids["a"], student_ids["b"]

    # Baseline snapshot via the REST API (what the mentor's "projects{student_id: ...}" view reads).
    r = client.get(f"/classes/{class_id}", headers={"Authorization": f"Bearer {a_token}"})
    assert r.status_code == 200, r.text
    before = r.json()["projects"]
    assert a_uid in before and b_uid in before
    b_before_code = before[b_uid]["code"]

    ws_a = await _connect(class_id, a_token)
    try:
        marker = f"tscheck-isolation-{int(time.time())}"
        # 1) Murid A saves their own program (no ws field -> defaults to A's own uid).
        await ws_a.send(json.dumps({"type": "save", "project": {"code": marker, "mode": "animation", "board": "uno", "editor": "block", "blocks_json": ""}}))

        # 2) Murid A attempts to save impersonating murid B's ws id -> must be ignored server-side.
        await ws_a.send(json.dumps({"type": "save", "ws": b_uid, "project": {"code": "tscheck-should-be-ignored", "mode": "robot", "board": "uno", "editor": "block", "blocks_json": ""}}))

        # Studio traffic is async / fire-and-forget on the server; give Mongo a moment to persist.
        deadline = time.time() + 5
        after = before
        while time.time() < deadline:
            r = client.get(f"/classes/{class_id}", headers={"Authorization": f"Bearer {a_token}"})
            after = r.json()["projects"]
            if after[a_uid]["code"] == marker:
                break
        assert after[a_uid]["code"] == marker, "murid A's own save was not persisted to projects.<A>"
        assert after[b_uid]["code"] == b_before_code, "murid B's project changed via an impersonated save (ws=B) sent by murid A - should have been ignored"
    finally:
        # Restore A's project to its pre-test value so the shared fixture room is left as found.
        await ws_a.send(json.dumps({"type": "save", "project": before[a_uid]}))
        await ws_a.close()
        deadline = time.time() + 5
        while time.time() < deadline:
            r = client.get(f"/classes/{class_id}", headers={"Authorization": f"Bearer {a_token}"})
            if r.json()["projects"][a_uid]["code"] == before[a_uid]["code"]:
                break
            time.sleep(0.2)
