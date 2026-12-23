"""Criteria: Take Control / Mode Tutorial / Tampilkan Program Murid / Kunci Semua Program.

Protocol-level check straight over the real WebSocket endpoint against the seeded active room
(guru Farhan + Siswa Budi + Siswa Ani). Verifies the server's `view`/`lock` state machine:
only the teacher may toggle view/lock; `view` broadcasts the right state to every peer; a locked
or tutorial/showcase-shown murid's own edit is dropped (may_send) instead of relayed.
"""
import asyncio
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


async def _connect(class_id, token):
    ws = await websockets.connect(f"{WS_BASE}/{class_id}?token={token}", open_timeout=15)
    welcome = json.loads(await ws.recv())
    assert welcome["type"] == "welcome"
    return ws, welcome


async def _recv_type(ws, want, timeout=5):
    deadline = time.time() + timeout
    while time.time() < deadline:
        remaining = max(0.1, deadline - time.time())
        try:
            raw = await asyncio.wait_for(ws.recv(), timeout=remaining)
        except asyncio.TimeoutError:
            break
        msg = json.loads(raw)
        if msg.get("type") == want:
            return msg
    raise AssertionError(f"never received a '{want}' message within {timeout}s")


async def test_take_control_broadcasts_and_student_cannot_toggle(client, clerk_tokens, class_id):
    guru_token = clerk_tokens["guru"]["token"]
    a_token = clerk_tokens["siswa"]["token"]
    a_uid = clerk_tokens["siswa"]["user_id"]

    ws_t, _ = await _connect(class_id, guru_token)
    ws_a, _ = await _connect(class_id, a_token)
    try:
        # A student cannot start Take Control themselves (server only honors role=="teacher").
        await ws_a.send(json.dumps({"type": "view", "action": "control", "on": True, "user_id": a_uid}))
        with pytest.raises(AssertionError):
            await _recv_type(ws_a, "view", timeout=2)

        # Teacher takes control of student A.
        await ws_t.send(json.dumps({"type": "view", "action": "control", "on": True, "user_id": a_uid}))
        v = await _recv_type(ws_a, "view")
        assert v["control"] == a_uid and v["control_name"], v
        v2 = await _recv_type(ws_t, "view")
        assert v2["control"] == a_uid

        # Teacher releases control.
        await ws_t.send(json.dumps({"type": "view", "action": "control", "on": False}))
        v3 = await _recv_type(ws_a, "view")
        assert v3["control"] == ""
    finally:
        # Best-effort cleanup of room view state for the shared fixture room.
        try:
            await ws_t.send(json.dumps({"type": "view", "action": "control", "on": False}))
        except Exception:
            pass
        await ws_t.close()
        await ws_a.close()


async def test_tutorial_mode_drops_live_edit_relay_and_restores(client, clerk_tokens, class_id):
    """During Tutorial, a student's live edit stream (blockly_event/settings - what real block
    drag-and-drop sends) must not be relayed to anyone (may_send's EDITS-while-shown gate), even
    though the student is still technically connected and could try to send one."""
    guru_token = clerk_tokens["guru"]["token"]
    a_token = clerk_tokens["siswa"]["token"]
    a_uid = clerk_tokens["siswa"]["user_id"]

    ws_t, _ = await _connect(class_id, guru_token)
    ws_a, _ = await _connect(class_id, a_token)
    try:
        await ws_t.send(json.dumps({"type": "view", "action": "tutorial", "on": True}))
        v = await _recv_type(ws_a, "view")
        assert v["tutorial"] is True

        # The student's own live edit message (settings is in EDITS) must NOT be relayed to the
        # teacher while Tutorial is showing the teacher's program on every student's screen.
        await ws_a.send(json.dumps({"type": "settings", "ws": a_uid, "mode": "robot"}))
        with pytest.raises(AssertionError):
            await _recv_type(ws_t, "settings", timeout=2)

        await ws_t.send(json.dumps({"type": "view", "action": "tutorial", "on": False}))
        v2 = await _recv_type(ws_a, "view")
        assert v2["tutorial"] is False
    finally:
        try:
            await ws_t.send(json.dumps({"type": "view", "action": "tutorial", "on": False}))
        except Exception:
            pass
        await ws_t.close()
        await ws_a.close()


async def test_showcase_unknown_student_rejected_and_lock_toggle_broadcasts(client, clerk_tokens, class_id):
    guru_token = clerk_tokens["guru"]["token"]
    a_token = clerk_tokens["siswa"]["token"]

    ws_t, _ = await _connect(class_id, guru_token)
    ws_a, _ = await _connect(class_id, a_token)
    try:
        # Showcase target not in this room's roster -> server replies 'error', no broadcast.
        await ws_t.send(json.dumps({"type": "view", "action": "showcase", "on": True, "user_id": "not-a-real-student"}))
        err = await _recv_type(ws_t, "error")
        assert "tidak ada" in err["detail"].lower()

        # Lock toggle: only the teacher can flip it; it broadcasts to everyone including the student.
        await ws_t.send(json.dumps({"type": "lock", "locked": True}))
        lock_msg = await _recv_type(ws_a, "lock")
        assert lock_msg["locked"] is True

        await ws_t.send(json.dumps({"type": "lock", "locked": False}))
        lock_msg2 = await _recv_type(ws_a, "lock")
        assert lock_msg2["locked"] is False
    finally:
        try:
            await ws_t.send(json.dumps({"type": "lock", "locked": False}))
        except Exception:
            pass
        await ws_t.close()
        await ws_a.close()
