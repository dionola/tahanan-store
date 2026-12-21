"""One small async Postgres pool shared by memory, rate limits, budget and kill switch.

min_size=0 and a short idle time let a scale-to-zero database (Aurora Serverless v2, Neon)
pause between chats. Everything the agent owns lives in schema "agent".
"""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from psycopg import sql
from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool

from app.config import settings

SCHEMA = "agent"
CREATE_SCHEMA = sql.SQL("CREATE SCHEMA IF NOT EXISTS {}").format(sql.Identifier(SCHEMA))


@asynccontextmanager
async def open_pool(url: str | None = None) -> AsyncIterator[AsyncConnectionPool | None]:
    """Yields None when no DATABASE_URL is set (unit tests use in-process stores)."""
    url = settings.database_url if url is None else url
    if not url:
        yield None
        return
    kwargs = {
        "autocommit": True,
        "prepare_threshold": 0,
        "row_factory": dict_row,
        "options": f"-c search_path={SCHEMA}",
    }
    pool: AsyncConnectionPool = AsyncConnectionPool(
        url, kwargs=kwargs, min_size=0, max_size=settings.db_pool_max, max_idle=30, open=False
    )
    await pool.open()
    try:
        async with pool.connection() as conn:
            # Composed psycopg SQL with a constant identifier, not string SQL (DECISIONS D27).
            await conn.execute(CREATE_SCHEMA)  # nosemgrep
        yield pool
    finally:
        await pool.close()
