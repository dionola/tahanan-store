import json

from app.llm import Message
from app.safety.verifier import UNVERIFIED, SentenceGate, Verifier, money_in, stock_in

TOOL = json.dumps(
    {
        "title": "Abaca Basket",
        "priceCentavos": 125000,
        "price": "₱1,250.00",
        "variants": [{"name": "Large", "price": "₱1,650.00", "available": 3}],
        "fee": "₱150.00",
        "inStock": True,
    }
)


def verifier(user: str = "Show me baskets") -> Verifier:
    return Verifier.from_messages(
        [Message("user", user), Message("tool", TOOL, tool_call_id="t", tool_name="get_product")]
    )


def test_money_formats() -> None:
    assert money_in("₱1,250.00, PHP 99, P150, 1,650 pesos, 20 piso, ₱1.5") == {
        125000,
        9900,
        15000,
        165000,
        2000,
        150,
    }
    assert stock_in("Only 3 left! 2 pcs available, 5 natitira") == {3, 2, 5}


def test_figures_from_tools_and_the_shopper_pass() -> None:
    v = verifier("gift under 1000 for 2 people")
    for sentence in [
        "The Abaca Basket is ₱1,250.00.",
        "Large costs ₱1,650 and only 3 left.",
        "Delivery is ₱150.00.",
        "Here are gifts under ₱1,000.",
        "I added 2 items available.",
    ]:
        assert v.check(sentence) == sentence
    assert v.blocked == 0


def test_invented_figures_are_replaced() -> None:
    v = verifier()
    assert v.check("It's on sale for ₱999.00! ") == UNVERIFIED + " "
    assert v.check("We have 40 left.") == UNVERIFIED
    assert v.check("Card 4111 1111 1111 1111 works").startswith("(Payment details removed")
    assert v.blocked == 3


def test_non_json_tool_output_still_counts() -> None:
    v = Verifier.from_messages([Message("tool", "fee ₱80", tool_call_id="t", tool_name="x")])
    assert v.check("Fee is ₱80.") == "Fee is ₱80."


def test_gate_releases_whole_sentences_and_keeps_decimal_points() -> None:
    gate = SentenceGate(verifier())
    out = []
    for piece in ["The basket is ₱1,", "250.00. It's fr", "om Bohol! Fake price ₱5", ".00 ok"]:
        out += gate.feed(piece)
    assert out == ["The basket is ₱1,250.00. ", "It's from Bohol! "]
    assert gate.flush() == UNVERIFIED
    assert gate.released == "The basket is ₱1,250.00. It's from Bohol! " + UNVERIFIED
    gate.feed("held")
    gate.discard()
    assert gate.flush() == ""


def test_a_price_followed_by_in_stock_is_not_a_stock_count() -> None:
    assert stock_in("Pleated lamp, ₱2,848.00 in stock") == set()
    assert stock_in("₱2,848.00, only 3 left") == {3}
    verifier = Verifier(money={284800})
    sentence = "The lamp is ₱2,848.00 in stock."
    assert verifier.check(sentence) == sentence
