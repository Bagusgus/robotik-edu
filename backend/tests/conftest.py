"""Pre-scaffolded pytest fixtures for the FastAPI backend.

Tests hit the live uvicorn process managed by supervisor (not an in-process ASGI app), so
the app under test is the same one the frontend and Playwright see. Do NOT re-create this
file — add app-specific fixtures below the marker at the bottom.
"""

import os

import httpx
import pytest
import pytest_asyncio

BACKEND_URL = os.environ.get("BACKEND_URL", "http://localhost:8001")
API_URL = f"{BACKEND_URL}/api"


def api_url(path: str = "") -> str:
    """Absolute URL for an /api route: api_url("/status") -> http://localhost:8001/api/status."""
    return f"{API_URL}{path}"


@pytest.fixture(scope="session")
def backend_url() -> str:
    return BACKEND_URL


@pytest.fixture
def client():
    """Sync httpx client rooted at /api — the default for endpoint tests.

    Example:
        def test_status(client):
            assert client.get("/status").status_code == 200
    """
    with httpx.Client(base_url=API_URL, timeout=30.0) as c:
        yield c


@pytest_asyncio.fixture
async def aclient():
    """Async variant, for tests that also await motor/backend helpers directly."""
    async with httpx.AsyncClient(base_url=API_URL, timeout=30.0) as c:
        yield c


# --- app-specific fixtures below this line ---

import json
import subprocess
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent


@pytest.fixture(scope="session")
def clerk_tokens() -> dict:
    """Fresh bearer tokens for admin/guru/siswa test users (regenerated each run; ~1h TTL)."""
    subprocess.run(["python", "scripts/clerk_test_users.py"], cwd=str(BACKEND_DIR), check=True, capture_output=True)
    return json.loads(Path("/tmp/clerk_tokens.json").read_text())


@pytest.fixture
def admin_headers(clerk_tokens):
    return {"Authorization": f"Bearer {clerk_tokens['admin']['token']}"}


@pytest.fixture
def guru_headers(clerk_tokens):
    return {"Authorization": f"Bearer {clerk_tokens['guru']['token']}"}


@pytest.fixture
def siswa_headers(clerk_tokens):
    return {"Authorization": f"Bearer {clerk_tokens['siswa']['token']}"}


@pytest.fixture
def guru_id(clerk_tokens):
    return clerk_tokens["guru"]["user_id"]


@pytest.fixture
def siswa_id(clerk_tokens):
    return clerk_tokens["siswa"]["user_id"]


@pytest.fixture
def investor_headers(clerk_tokens):
    return {"Authorization": f"Bearer {clerk_tokens['investor']['token']}"}


@pytest.fixture
def eksekutor_headers(clerk_tokens):
    return {"Authorization": f"Bearer {clerk_tokens['eksekutor']['token']}"}
