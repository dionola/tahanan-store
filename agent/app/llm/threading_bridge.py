"""Run a blocking iterator (e.g. boto3's EventStream) on a thread and consume it async."""

import asyncio
import threading
from collections.abc import AsyncIterator, Callable, Iterable
from typing import Any

_END = object()


def _pump(factory: Callable[[], Iterable[Any]], put: Callable[[Any], None]) -> None:
    try:
        for item in factory():
            put(item)
    except BaseException as error:  # noqa: BLE001 - forwarded to the consumer
        put(error)
    put(_END)


async def iterate_in_thread(factory: Callable[[], Iterable[Any]]) -> AsyncIterator[Any]:
    loop = asyncio.get_running_loop()
    queue: asyncio.Queue[Any] = asyncio.Queue()

    def put(item: Any) -> None:
        loop.call_soon_threadsafe(queue.put_nowait, item)

    threading.Thread(target=_pump, args=(factory, put), daemon=True).start()
    while (item := await queue.get()) is not _END:
        if isinstance(item, BaseException):
            raise item
        yield item
