"""Conversation memory: LangGraph's Postgres checkpointer, keyed by thread = channel + user."""

from typing import Any

from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.checkpoint.memory import InMemorySaver
from psycopg_pool import AsyncConnectionPool


async def make_checkpointer(pool: AsyncConnectionPool | None) -> BaseCheckpointSaver[Any]:
    if pool is None:
        return InMemorySaver()
    from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver

    saver = AsyncPostgresSaver(pool)  # type: ignore[arg-type]
    await saver.setup()
    return saver
