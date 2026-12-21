import json

import httpx
import pytest
import respx

from app.agent.cms import CmsClient
from app.agent.tools import TOOL_SPECS, TOOLS, outcome_json, run_tool
from app.llm import ToolCall
from tests.agent import fake_cms
from tests.conftest import SERVICE


@pytest.fixture
def cms() -> CmsClient:
    return CmsClient("identity-token", fake_cms.client())


def call(name: str, **args: object) -> ToolCall:
    return ToolCall("c1", name, dict(args))


def test_there_are_fourteen_tools_and_schemas_forbid_extra_fields() -> None:
    assert len(TOOLS) == 14
    assert all(spec.parameters.get("additionalProperties") is False for spec in TOOL_SPECS)


@respx.mock
async def test_every_tool_runs_against_the_cms(cms: CmsClient) -> None:
    fake_cms.install(respx.mock)
    cases = {
        "search_products": {"query": "basket"},
        "get_product": {"slug": "abaca-basket"},
        "check_stock": {"slug": "abaca-basket", "variant_id": "v2"},
        "add_to_cart": {"slug": "abaca-basket", "quantity": 2},
        "get_cart": {},
        "create_checkout_link": {},
        "get_delivery_quote": {},
        "get_order_status": {"order_number": "tdh-20261204-abcd"},
        "answer_faq": {"question": "shipping to Cebu?"},
        "handoff_to_human": {"reason": "asked for a person"},
    }
    results = {name: await run_tool(call(name, **args), cms) for name, args in cases.items()}
    assert not any("error" in r.data for r in results.values())
    assert results["search_products"].data["products"][0]["price"] == "₱1,250.00"
    assert results["check_stock"].data["variants"] == [
        {"variantId": "v2", "name": "Large", "price": "₱1,650.00", "available": 0, "inStock": False}
    ]
    assert results["add_to_cart"].cart_changed and results["handoff_to_human"].handoff
    assert results["answer_faq"].citations == [{"title": "Shipping", "url": "/shipping"}]
    orders = respx.mock.routes[8].calls.last.request
    assert orders.url.params["orderNumber"] == "TDH-20261204-ABCD"
    assert orders.headers["authorization"] == f"Bearer {SERVICE}"
    assert orders.headers["x-chat-identity"] == "identity-token"


@respx.mock
async def test_low_confidence_faq_returns_no_passages(cms: CmsClient) -> None:
    fake_cms.install(respx.mock, rag_confidence=0.05)
    outcome = await run_tool(call("answer_faq", question="what is love"), cms)
    assert outcome.data == {"confident": False, "confidence": 0.05, "passages": []}
    assert outcome.citations == []


@pytest.mark.parametrize(
    ("name", "args"),
    [
        ("get_cart", {"customer_id": 99}),  # identity can't be passed by the model
        ("get_order_status", {"order_number": "anything"}),
        ("add_to_cart", {"slug": "x", "quantity": 500}),
        ("nope", {}),
    ],
)
async def test_bad_calls_become_tool_errors(
    cms: CmsClient, name: str, args: dict[str, object]
) -> None:
    outcome = await run_tool(call(name, **args), cms)
    assert "error" in outcome.data
    assert json.loads(outcome_json(outcome))["error"]


@respx.mock
async def test_cms_errors_and_outages_reach_the_model_as_text(cms: CmsClient) -> None:
    fake_cms.install(respx.mock)
    missing = await run_tool(call("get_product", slug="missing"), cms)
    assert missing.data == {"error": 'No product with slug "missing"'}
    respx.mock.get("http://cms.test/api/agent/cart").mock(side_effect=httpx.ConnectError("down"))
    down = await run_tool(call("get_cart"), cms)
    assert "unreachable" in down.data["error"]
    await cms.aclose()


@pytest.mark.parametrize("number", ["TDH-20261204-AB12", "tdh-20261204-a1", "V1-42"])
def test_order_numbers_from_both_generations_are_accepted(number: str) -> None:
    from app.agent.tools import OrderArgs

    assert OrderArgs(order_number=number).order_number == number


def test_search_variants_are_collapsed_to_one_card_per_title_and_price() -> None:
    from app.agent.tools import _dedupe_variants

    cards = [
        {"title": "Metal Table Lamp", "priceCentavos": 341800, "slug": "a"},
        {"title": "metal table lamp ", "priceCentavos": 341800, "slug": "b"},
        {"title": "Metal Table Lamp", "priceCentavos": 99900, "slug": "c"},
    ]
    assert [c["slug"] for c in _dedupe_variants(cards, 5)] == ["a", "c"]


async def test_too_long_street_gets_a_plain_instruction() -> None:
    call = ToolCall(
        "c1",
        "change_shipping_address",
        {
            "order_number": "TDH-20261204-ABCD",
            "recipient": "Juan Cruz",
            "phone": "09171234567",
            "region": "NCR",
            "city": "Pasig",
            "barangay": "Kapitolyo",
            "street": "x" * 161,
        },
    )
    outcome = await run_tool(call, CmsClient("token"))
    assert "too long (at most 160 characters)" in str(outcome.data["error"])


LAMP = {
    "id": 5,
    "title": "Metal Table Lamp",
    "slug": "metal-table-lamp",
    "priceCentavos": 284800,
    "inStock": True,
    "externalImages": [
        {"url": "https://image.hm.com/red.jpg", "isMain": True, "variantSku": "R"},
        {"url": "https://image.hm.com/sage.jpg", "variantSku": "S"},
        {"url": "https://image.hm.com/dark.jpg", "variantSku": "D"},
    ],
    "variants": [
        {"id": "r", "sku": "R", "color": "Red", "colorFamily": "Red", "stock": 2},
        {"id": "s", "sku": "S", "color": "Sage green", "colorFamily": "Green", "stock": 0},
        {"id": "d", "sku": "D", "color": "Dark green", "colorFamily": "Green", "stock": 4},
    ],
}


@pytest.mark.parametrize(
    ("query", "color", "image", "in_stock"),
    [
        ("green lamp", "Dark green", "dark.jpg", True),
        ("sage green lamp", "Sage green", "sage.jpg", False),
        ("table lamp", None, "red.jpg", True),
        ("blue lamp", None, "red.jpg", True),
    ],
)
@respx.mock
async def test_cards_show_the_color_the_shopper_asked_for(
    cms: CmsClient, query: str, color: str | None, image: str, in_stock: bool
) -> None:
    respx.get(url__regex=r".*/api/store/search.*").mock(
        return_value=httpx.Response(200, json={"docs": [LAMP]})
    )
    outcome = await run_tool(call("search_products", query=query), cms)
    card = outcome.cards[0]
    assert card.get("color") == color
    assert card["image"].endswith(image)
    assert card["inStock"] is in_stock
    assert card["colors"] == ["Red", "Sage green", "Dark green"]
    if color:
        assert card["url"].endswith("?color=" + color.lower().replace(" ", "-"))


@pytest.mark.parametrize(
    ("query", "titles"),
    [
        ("table lamps", ["Metal Table Lamp"]),
        ("lamp for the bedroom", ["Metal Table Lamp"]),
        ("ilaw", ["Metal Table Lamp", "Small Side Table"]),
        ("??", ["Metal Table Lamp", "Small Side Table"]),
    ],
)
@respx.mock
async def test_results_of_another_kind_are_dropped(
    cms: CmsClient, query: str, titles: list[str]
) -> None:
    docs = [LAMP, {**LAMP, "title": "Small Side Table", "slug": "side-table"}]
    respx.get(url__regex=r".*/api/store/search.*").mock(
        return_value=httpx.Response(200, json={"docs": docs})
    )
    outcome = await run_tool(call("search_products", query=query), cms)
    assert [card["title"] for card in outcome.cards] == titles
