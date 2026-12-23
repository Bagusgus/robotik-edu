"""Payback math (Revisi v8): Stage 1 returns 100% of cumulative net profit to investors
until total capital C is repaid (payback_percent = returned/C); once C is fully repaid,
the next stage's % of further net profit forms investor_pool, split by share_percent.

Verified by inserting a TEST_ paid payment_transactions row (big enough to cross the
capital threshold, dated inside the active Tahap 2 window) directly in Mongo, reading
GET /management/dashboard before/after through the real HTTP API, then deleting the
fixture row again.
"""
import asyncio
import os
import uuid
from pathlib import Path

import pytest
from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient

load_dotenv(Path(__file__).resolve().parent.parent / ".env")
_mongo = AsyncIOMotorClient(os.environ["MONGO_URL"])
_db = _mongo[os.environ["DB_NAME"]]

FIXTURE_DATE = "2027-11-01"  # inside Tahap 2 (ends 2027-12-31), after all seeded cashflow months


def _run(coro):
    return asyncio.get_event_loop().run_until_complete(coro)


@pytest.fixture
def paid_tx_factory():
    ids = []

    def make(amount: float, date: str = FIXTURE_DATE):
        tx_id = f"TEST_tscheck_payback_{uuid.uuid4().hex[:10]}"
        doc = {
            "session_id": tx_id, "provider": "stripe", "user_id": "tscheck", "user_email": "tscheck@example.com",
            "product_title": "tscheck-payback-fixture", "amount": amount, "currency": "idr",
            "status": "complete", "payment_status": "paid", "kind": "product",
            "created_at": f"{date}T00:00:00+00:00", "updated_at": f"{date}T00:00:00+00:00",
        }
        _run(_db.payment_transactions.insert_one(dict(doc)))
        ids.append(tx_id)
        return doc

    yield make
    for tx_id in ids:
        _run(_db.payment_transactions.delete_one({"session_id": tx_id}))


def test_payback_crosses_capital_and_splits_profit_pool(client, admin_headers, paid_tx_factory):
    before = client.get("/management/dashboard", headers=admin_headers).json()
    capital_total = before["capital_total"]
    assert capital_total > 0, "fixture requires at least one active investor with capital (TEST Investor Satu/Dua)"
    net_before = before["net_total"]
    phases = before["phases"]
    assert len(phases) >= 2 and phases[0]["percent"] == 100, "Tahap 1 must be 100% until capital is returned"
    stage2_percent = phases[1]["percent"]

    # Big enough that cumulative net (whatever it already is) clears the full capital with headroom to spare.
    amount = capital_total - net_before + 2_000_000
    paid_tx_factory(amount)

    after = client.get("/management/dashboard", headers=admin_headers).json()
    assert after["payback_percent"] == 100.0, after
    assert after["payback_reached_at"] != ""

    expected_profit_after_payback = round((net_before + amount - capital_total) * stage2_percent / 100, 2)
    assert after["investor_pool"] == pytest.approx(expected_profit_after_payback, abs=0.5), after

    # Admin view carries a per-investor share breakdown; pro-rata payback + share-weighted profit.
    shares = {s["name"]: s for s in after["shares"]}
    assert "TEST Investor Satu" in shares and "TEST Investor Dua" in shares
    satu, dua = shares["TEST Investor Satu"], shares["TEST Investor Dua"]
    assert satu["payback_percent"] == 100.0
    assert dua["payback_percent"] == 100.0
    assert satu["profit_after_payback"] == pytest.approx(after["investor_pool"] * satu["share_percent"] / 100, abs=0.5)
    assert dua["profit_after_payback"] == pytest.approx(after["investor_pool"] * dua["share_percent"] / 100, abs=0.5)


def test_before_capital_crossed_payback_under_100(client, admin_headers):
    """Sanity check on the un-fixtured state: with Rp 0 real revenue the scheme sits at Tahap 1, 0%."""
    d = client.get("/management/dashboard", headers=admin_headers).json()
    if d["revenue_total"] == 0:
        assert d["payback_percent"] < 100.0
        assert d["current_phase"] == d["phases"][0]["name"]
