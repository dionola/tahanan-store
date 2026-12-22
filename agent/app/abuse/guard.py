"""Per-turn admission (kill switch → monthly and daily budget → rate limits) and usage metering."""

import math
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

from app.abuse.store import AbuseStore, UsageRow
from app.config import settings
from app.llm.messages import Usage

KILL_FLAG = "chat_disabled"
FLAG_CACHE_SECONDS = 30
PRUNE_EVERY = 500

OFFLINE_MESSAGE = "The assistant is offline right now. You can still browse and check out as usual."
RESTING_MESSAGE = "The assistant is resting for today. You can still browse and check out as usual."
MONTH_MESSAGE = (
    "The assistant is resting until next month. You can still browse and check out as usual."
)
RATE_MESSAGE = "Too many messages. Try again in a minute."


@dataclass(frozen=True)
class Refusal:
    reason: str  # "kill_switch" | "monthly_budget" | "budget" | "rate_limit"
    message: str


@dataclass(frozen=True)
class Caller:
    ip: str
    thread_id: str
    trusted: bool  # server-to-server call with the service token (Meta worker, evals)


def usage_cost(usage: Usage) -> float:
    cost = (
        usage.input_tokens * settings.llm_price_input_per_mtok
        + usage.output_tokens * settings.llm_price_output_per_mtok
    )
    return float(cost) / 1_000_000


def guardrail_cost(usage: Usage) -> float:
    """The guardrail reads the shopper's message (one unit) and the reply (4 chars a token)."""
    units = 1 + math.ceil(usage.output_tokens * 4 / 1000)
    return units * settings.guardrail_price_per_unit


class Guard:
    def __init__(self, store: AbuseStore, clock: Callable[[], float] = time.time) -> None:
        self.store = store
        self._clock = clock
        self._flag_cache: tuple[float, bool] | None = None
        self._hits = 0

    def _now(self) -> datetime:
        return datetime.fromtimestamp(self._clock(), UTC)

    def today(self) -> date:
        return self._now().astimezone(ZoneInfo(settings.budget_timezone)).date()

    async def chat_disabled(self) -> bool:
        if settings.agent_kill_switch:
            return True
        now = self._clock()
        if self._flag_cache and now - self._flag_cache[0] < FLAG_CACHE_SECONDS:
            return self._flag_cache[1]
        disabled = bool(await self.store.flag(KILL_FLAG))
        self._flag_cache = (now, disabled)
        return disabled

    async def over_budget(self) -> bool:
        return await self.store.spend(self.today()) >= settings.daily_budget_usd

    async def over_month(self) -> bool:
        limit = await self.store.monthly_limit()
        limit = settings.ai_monthly_budget_usd if limit is None else limit
        return await self.store.month_spend(self.today().replace(day=1)) >= limit

    async def _over(self, key: str, seconds: int, limit: int) -> bool:
        now = self._now()
        start = datetime.fromtimestamp(int(now.timestamp()) // seconds * seconds, UTC)
        return await self.store.hit(f"{key}:{seconds}", start) > limit

    async def _rate_limited(self, caller: Caller) -> bool:
        self._hits += 1
        if self._hits % PRUNE_EVERY == 0:
            await self.store.prune(self._now() - timedelta(days=2))
        checks = [
            (f"thread:{caller.thread_id}", 60, settings.rate_limit_session_per_minute),
            (f"thread:{caller.thread_id}", 86400, settings.rate_limit_session_per_day),
        ]
        if not caller.trusted:
            checks.append((f"ip:{caller.ip}", 60, settings.rate_limit_ip_per_minute))
        results = [await self._over(key, seconds, limit) for key, seconds, limit in checks]
        return any(results)

    async def admit(self, caller: Caller) -> Refusal | None:
        if await self.chat_disabled():
            return Refusal("kill_switch", OFFLINE_MESSAGE)
        if await self.over_month():
            return Refusal("monthly_budget", MONTH_MESSAGE)
        if await self.over_budget():
            return Refusal("budget", RESTING_MESSAGE)
        if await self._rate_limited(caller):
            return Refusal("rate_limit", RATE_MESSAGE)
        return None

    async def record(self, feature: str, usage: Usage) -> None:
        cost = usage_cost(usage) + guardrail_cost(usage)
        row = UsageRow(feature, usage.input_tokens, usage.output_tokens, cost)
        await self.store.add_usage(self.today(), row)
