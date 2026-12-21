import os

import pytest
from langgraph.checkpoint.memory import InMemorySaver

from app.agent.checkpoint import make_checkpointer
from app.agent.state import from_dict, history, to_dict
from app.db import open_pool
from app.llm import Message, ToolCall


def test_history_starts_at_a_user_message() -> None:
    msgs = [
        to_dict(Message("user", "a")),
        to_dict(
            Message(
                "assistant",
                "",
                tool_calls=(ToolCall("t", "get_cart", {}, {"thought_signature": b"x"}),),
            )
        ),
        to_dict(Message("tool", "{}", tool_call_id="t", tool_name="get_cart")),
        to_dict(Message("assistant", "done")),
        to_dict(Message("user", "b")),
    ]
    assert [m.role for m in history(msgs, 3)] == ["user"]
    full = history(msgs, 10)
    assert full[1].tool_calls[0].provider_meta == {"thought_signature": b"x"}
    assert from_dict(msgs[2]).tool_name == "get_cart"


async def test_no_database_url_means_in_memory() -> None:
    async with open_pool("") as pool:
        assert pool is None
        assert isinstance(await make_checkpointer(pool), InMemorySaver)


@pytest.mark.skipif(not os.environ.get("TEST_DATABASE_URL"), reason="needs Postgres")
async def test_postgres_memory_survives_a_new_process() -> None:
    from app.agent.graph import build_graph

    url = os.environ["TEST_DATABASE_URL"]
    config = {"configurable": {"thread_id": "test:restart"}}
    async with open_pool(url) as pool:
        graph = build_graph(await make_checkpointer(pool))
        await graph.aupdate_state(config, {"messages": [to_dict(Message("user", "remember me"))]})
    async with open_pool(url) as pool:  # a fresh pool = a restarted process
        state = await build_graph(await make_checkpointer(pool)).aget_state(config)
        assert state.values["messages"][-1]["content"] == "remember me"
