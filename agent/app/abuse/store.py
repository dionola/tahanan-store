"""Storage for rate-limit counters, daily AI usage and flags.

PostgresStore is used whenever DATABASE_URL is set; MemoryStore is for unit tests only.
"""

from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime
from typing import Protocol

from psycopg_pool import AsyncConnectionPool

SETUP_SQL = (
    """CREATE TABLE IF NOT EXISTS rate_limits (
        key text NOT NULL, window_start timestamptz NOT NULL, hits integer NOT NULL,
        PRIMARY KEY (key, window_start))""",
    """CREATE TABLE IF NOT EXISTS ai_usage_daily (
        day date NOT NULL, feature text NOT NULL,
        calls integer NOT NULL DEFAULT 0,
        input_tokens bigint NOT NULL DEFAULT 0, output_tokens bigint NOT NULL DEFAULT 0,
        cost_usd numeric(12, 6) NOT NULL DEFAULT 0,
        PRIMARY KEY (day, feature))""",
    """CREATE TABLE IF NOT EXISTS flags (
        name text PRIMARY KEY, enabled boolean NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now())""",
)

# The monthly AI budget is one ledger for the whole store, shared with search. The CMS owns it and
# creates it (cms/src/search/aiLedger.ts); this copy only serves an agent running without the CMS.
LEDGER_EXISTS_SQL = "SELECT to_regclass('ai_budget.usage_monthly') IS NOT NULL AS ready"
LEDGER_SQL = (
    "CREATE SCHEMA IF NOT EXISTS ai_budget",
    """CREATE TABLE IF NOT EXISTS ai_budget.usage_monthly (
        month date NOT NULL, feature text NOT NULL,
        calls integer NOT NULL DEFAULT 0, cost_usd numeric(12, 6) NOT NULL DEFAULT 0,
        PRIMARY KEY (month, feature))""",
    """CREATE TABLE IF NOT EXISTS ai_budget.settings (
        id boolean PRIMARY KEY DEFAULT true CHECK (id),
        monthly_limit_usd numeric(8, 2) NOT NULL CHECK (monthly_limit_usd >= 0),
        updated_at timestamptz NOT NULL DEFAULT now())""",
)


@dataclass(frozen=True)
class UsageRow:
    feature: str
    input_tokens: int
    output_tokens: int
    cost_usd: float


class AbuseStore(Protocol):
    async def setup(self) -> None: ...
    async def hit(self, key: str, window_start: datetime) -> int: ...
    async def prune(self, before: datetime) -> None: ...
    async def add_usage(self, day: date, row: UsageRow) -> None: ...
    async def spend(self, day: date) -> float: ...
    async def month_spend(self, month: date) -> float: ...
    async def monthly_limit(self) -> float | None: ...
    async def flag(self, name: str) -> bool | None: ...
    async def set_flag(self, name: str, enabled: bool) -> None: ...


class MemoryStore:
    def __init__(self) -> None:
        self.hits: dict[tuple[str, datetime], int] = defaultdict(int)
        self.usage: dict[tuple[date, str], list[float]] = {}
        self.flags: dict[str, bool] = {}
        self.limit: float | None = None

    async def setup(self) -> None:
        return None

    async def hit(self, key: str, window_start: datetime) -> int:
        self.hits[(key, window_start)] += 1
        return self.hits[(key, window_start)]

    async def prune(self, before: datetime) -> None:
        for stale in [k for k in self.hits if k[1] < before]:
            del self.hits[stale]

    async def add_usage(self, day: date, row: UsageRow) -> None:
        total = self.usage.setdefault((day, row.feature), [0, 0, 0, 0.0])
        total[0] += 1
        total[1] += row.input_tokens
        total[2] += row.output_tokens
        total[3] += row.cost_usd

    async def spend(self, day: date) -> float:
        return sum(v[3] for (d, _), v in self.usage.items() if d == day)

    async def month_spend(self, month: date) -> float:
        return sum(v[3] for (d, _), v in self.usage.items() if d.replace(day=1) == month)

    async def monthly_limit(self) -> float | None:
        return self.limit

    async def flag(self, name: str) -> bool | None:
        return self.flags.get(name)

    async def set_flag(self, name: str, enabled: bool) -> None:
        self.flags[name] = enabled


class PostgresStore:
    def __init__(self, pool: AsyncConnectionPool) -> None:
        self._pool = pool

    async def setup(self) -> None:
        async with self._pool.connection() as conn:
            for statement in SETUP_SQL:
                await conn.execute(statement)
            row = await (await conn.execute(LEDGER_EXISTS_SQL)).fetchone()
            if not (row and row["ready"]):  # type: ignore[call-overload]
                for statement in LEDGER_SQL:
                    await conn.execute(statement)

    async def hit(self, key: str, window_start: datetime) -> int:
        async with self._pool.connection() as conn:
            cur = await conn.execute(
                """INSERT INTO rate_limits (key, window_start, hits) VALUES (%s, %s, 1)
                   ON CONFLICT (key, window_start) DO UPDATE SET hits = rate_limits.hits + 1
                   RETURNING hits""",
                (key, window_start),
            )
            row = await cur.fetchone()
        return int(row["hits"]) if row else 1  # type: ignore[call-overload]

    async def prune(self, before: datetime) -> None:
        async with self._pool.connection() as conn:
            await conn.execute("DELETE FROM rate_limits WHERE window_start < %s", (before,))

    async def add_usage(self, day: date, row: UsageRow) -> None:
        async with self._pool.connection() as conn:
            await conn.execute(
                """INSERT INTO ai_usage_daily
                     (day, feature, calls, input_tokens, output_tokens, cost_usd)
                   VALUES (%s, %s, 1, %s, %s, %s)
                   ON CONFLICT (day, feature) DO UPDATE SET
                     calls = ai_usage_daily.calls + 1,
                     input_tokens = ai_usage_daily.input_tokens + EXCLUDED.input_tokens,
                     output_tokens = ai_usage_daily.output_tokens + EXCLUDED.output_tokens,
                     cost_usd = ai_usage_daily.cost_usd + EXCLUDED.cost_usd""",
                (day, row.feature, row.input_tokens, row.output_tokens, row.cost_usd),
            )
            await conn.execute(
                """INSERT INTO ai_budget.usage_monthly AS u (month, feature, calls, cost_usd)
                   VALUES (%s, %s, 1, %s)
                   ON CONFLICT (month, feature) DO UPDATE SET
                     calls = u.calls + 1, cost_usd = u.cost_usd + EXCLUDED.cost_usd""",
                (day.replace(day=1), row.feature, row.cost_usd),
            )

    async def month_spend(self, month: date) -> float:
        async with self._pool.connection() as conn:
            cur = await conn.execute(
                """SELECT COALESCE(SUM(cost_usd), 0) AS total
                   FROM ai_budget.usage_monthly WHERE month = %s""",
                (month,),
            )
            row = await cur.fetchone()
        return float(row["total"]) if row else 0.0  # type: ignore[call-overload]

    async def monthly_limit(self) -> float | None:
        async with self._pool.connection() as conn:
            cur = await conn.execute("SELECT monthly_limit_usd FROM ai_budget.settings")
            row = await cur.fetchone()
        return float(row["monthly_limit_usd"]) if row else None  # type: ignore[call-overload]

    async def spend(self, day: date) -> float:
        async with self._pool.connection() as conn:
            cur = await conn.execute(
                "SELECT COALESCE(SUM(cost_usd), 0) AS total FROM ai_usage_daily WHERE day = %s",
                (day,),
            )
            row = await cur.fetchone()
        return float(row["total"]) if row else 0.0  # type: ignore[call-overload]

    async def flag(self, name: str) -> bool | None:
        async with self._pool.connection() as conn:
            cur = await conn.execute("SELECT enabled FROM flags WHERE name = %s", (name,))
            row = await cur.fetchone()
        return bool(row["enabled"]) if row else None  # type: ignore[call-overload]

    async def set_flag(self, name: str, enabled: bool) -> None:
        async with self._pool.connection() as conn:
            await conn.execute(
                """INSERT INTO flags (name, enabled) VALUES (%s, %s)
                   ON CONFLICT (name) DO UPDATE
                   SET enabled = EXCLUDED.enabled, updated_at = now()""",
                (name, enabled),
            )


def make_store(pool: AsyncConnectionPool | None) -> AbuseStore:
    return MemoryStore() if pool is None else PostgresStore(pool)
