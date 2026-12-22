import os
from datetime import UTC, date, datetime

import pytest

from app.abuse.guard import Caller, Guard, usage_cost
from app.abuse.store import MemoryStore, PostgresStore, UsageRow
from app.config import settings
from app.db import open_pool
from app.llm.messages import Usage


class Clock:
    def __init__(self, now: float) -> None:
        self.now = now

    def __call__(self) -> float:
        return self.now


def test_usage_cost(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "llm_price_input_per_mtok", 0.10)
    monkeypatch.setattr(settings, "llm_price_output_per_mtok", 0.50)
    assert usage_cost(Usage(11000, 450)) == pytest.approx(0.001325)


def test_budget_day_is_manila_time() -> None:
    # 2026-12-06 17:00 UTC is already 7 Dec in Manila (UTC+8)
    guard = Guard(MemoryStore(), Clock(datetime(2026, 12, 6, 17, tzinfo=UTC).timestamp()))
    assert guard.today() == date(2026, 12, 7)


async def test_windows_reset_and_old_rows_are_pruned(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "rate_limit_session_per_minute", 1)
    monkeypatch.setattr("app.abuse.guard.PRUNE_EVERY", 3)
    clock = Clock(1_800_000_000)
    store = MemoryStore()
    guard = Guard(store, clock)
    caller = Caller("ip", "web:session:x", trusted=False)
    assert await guard.admit(caller) is None
    assert (await guard.admit(caller)).reason == "rate_limit"  # type: ignore[union-attr]
    clock.now += 3 * 86400  # next window; the 2-day prune clears old counters
    assert await guard.admit(caller) is None
    assert all(start.timestamp() >= clock.now - 86400 for _, start in store.hits)


async def test_kill_switch_env_and_flag_cache(monkeypatch: pytest.MonkeyPatch) -> None:
    clock = Clock(1_800_000_000)
    guard = Guard(MemoryStore(), clock)
    await guard.store.set_flag("chat_disabled", True)
    assert await guard.chat_disabled()
    await guard.store.set_flag("chat_disabled", False)
    assert await guard.chat_disabled()  # cached for 30 s
    clock.now += 31
    assert not await guard.chat_disabled()
    monkeypatch.setattr(settings, "agent_kill_switch", True)
    assert await guard.chat_disabled()


async def test_monthly_budget_counts_the_whole_month_and_the_guardrail(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "llm_price_input_per_mtok", 1.0)
    monkeypatch.setattr(settings, "guardrail_price_per_unit", 0.25)
    monkeypatch.setattr(settings, "daily_budget_usd", 100.0)
    monkeypatch.setattr(settings, "ai_monthly_budget_usd", 3.0)
    clock = Clock(datetime(2026, 12, 5, 3, tzinfo=UTC).timestamp())
    store = MemoryStore()
    guard = Guard(store, clock)
    caller = Caller("ip", "web:session:m", trusted=False)
    await guard.record("chat", Usage(1_000_000, 251))  # $1 + 3 guardrail units
    assert await store.month_spend(date(2026, 12, 1)) == pytest.approx(1.75)
    clock.now += 10 * 86400
    await guard.record("chat", Usage(1_000_000, 0))  # $1 + 1 unit: exactly $3.00
    refusal = await guard.admit(caller)
    assert refusal and refusal.reason == "monthly_budget" and "next month" in refusal.message
    store.limit = 5.0  # the owner's saved limit wins over the default
    assert await guard.admit(caller) is None
    store.limit = 0.0
    assert await guard.over_month()
    store.limit = None
    clock.now += 20 * 86400  # January
    assert await guard.admit(caller) is None


async def test_spend_accumulates(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "llm_price_output_per_mtok", 1_000_000.0)
    guard = Guard(MemoryStore())
    await guard.record("chat", Usage(0, 1))
    await guard.record("embeddings", Usage(0, 1))
    assert await guard.store.spend(guard.today()) == 2.0
    monkeypatch.setattr(settings, "daily_budget_usd", 2.0)
    assert await guard.over_budget()


@pytest.mark.skipif(not os.environ.get("TEST_DATABASE_URL"), reason="needs Postgres")
async def test_postgres_store() -> None:
    async with open_pool(os.environ["TEST_DATABASE_URL"]) as pool:
        assert pool is not None
        store = PostgresStore(pool)
        await store.setup()
        async with pool.connection() as conn:
            await conn.execute("TRUNCATE rate_limits, ai_usage_daily, flags, ai_budget.settings")
            await conn.execute("DELETE FROM ai_budget.usage_monthly WHERE feature = 'test'")
        window = datetime(2026, 12, 6, 1, 0, tzinfo=UTC)
        assert [await store.hit("k", window) for _ in range(3)] == [1, 2, 3]
        await store.prune(datetime(2026, 12, 7, tzinfo=UTC))
        assert await store.hit("k", window) == 1
        guard = Guard(store)
        await guard.record("chat", Usage(1000, 100))
        await guard.record("chat", Usage(1000, 100))
        assert await store.spend(guard.today()) == pytest.approx(0.0)
        month = guard.today().replace(day=1)
        before = await store.month_spend(month)
        await store.add_usage(guard.today(), UsageRow("test", 1, 1, 0.25))
        await store.add_usage(guard.today(), UsageRow("test", 1, 1, 0.5))
        assert await store.month_spend(month) - before == pytest.approx(0.75)
        assert await store.monthly_limit() is None
        async with pool.connection() as conn:
            await conn.execute("INSERT INTO ai_budget.settings (monthly_limit_usd) VALUES (2.5)")
        assert await store.monthly_limit() == 2.5
        await store.setup()  # an existing ledger is left alone
        assert await store.flag("chat_disabled") is None
        try:
            await store.set_flag("chat_disabled", True)
            await store.set_flag("chat_disabled", True)
            assert await store.flag("chat_disabled") is True
        finally:  # the test database may be a developer's local app database
            async with pool.connection() as conn:
                await conn.execute(
                    "TRUNCATE rate_limits, ai_usage_daily, flags, ai_budget.settings"
                )
                await conn.execute("DELETE FROM ai_budget.usage_monthly WHERE feature = 'test'")
