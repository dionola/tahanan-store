"""The assistant's tools. Arguments are Pydantic models with extra="forbid"; identity is
never an argument: it travels in the CMS client's headers (see cms.py)."""

import json
import re
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import quote, urlparse

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.agent.cms import CmsClient, ToolError
from app.config import settings
from app.llm import ToolCall, ToolSpec


class Args(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SearchArgs(Args):
    query: str = Field(
        min_length=1,
        max_length=200,
        description=(
            "The product the shopper wants, in their own words, with the color if they named one "
            "('green lamp', 'ilaw'). Leave out prices and filler words."
        ),
    )
    max_results: int = Field(default=5, ge=1, le=8)
    max_price_php: int | None = Field(
        default=None, ge=1, le=1_000_000, description="Upper price limit in pesos, if given"
    )
    min_price_php: int | None = Field(default=None, ge=0, le=1_000_000)


class SlugArgs(Args):
    slug: str = Field(min_length=1, max_length=200, description="Product slug from search results")


class StockArgs(SlugArgs):
    variant_id: str | None = Field(default=None, max_length=64)


class AddToCartArgs(StockArgs):
    quantity: int = Field(default=1, ge=1, le=20)


class NoArgs(Args):
    pass


class OrderArgs(Args):
    order_number: str | None = Field(
        default=None,
        pattern=r"^(?i:TDH-\d{8}-[A-Z0-9]{1,4}|V1-\d+)$",
        description="e.g. TDH-20261204-AB12 (or V1-123 for older orders)",
    )


ORDER_NUMBER = r"^(?i:TDH-\d{8}-[A-Z0-9]{1,4}|V1-\d+)$"


class OrderRefArgs(Args):
    order_number: str = Field(pattern=ORDER_NUMBER, description="e.g. TDH-20261204-AB12")
    email: str | None = Field(
        default=None,
        max_length=254,
        description="Email used at checkout. Needed for guests; signed-in shoppers can omit it.",
    )
    access_token: str | None = Field(
        default=None,
        max_length=2000,
        description="Order access token from the order email, if given",
    )


class CancelOrderArgs(OrderRefArgs):
    confirmation_token: str | None = Field(
        default=None,
        max_length=2000,
        description=(
            "Omit on the first call (returns a preview and a token). Pass the token ONLY after "
            "the shopper has explicitly confirmed in a NEW message."
        ),
    )


class ChangeAddressArgs(CancelOrderArgs):
    recipient: str = Field(min_length=2, max_length=80)
    phone: str = Field(
        min_length=10, max_length=20, description="PH mobile, 11 digits, e.g. 09171234567"
    )
    region: str = Field(min_length=2, max_length=80, description="e.g. NCR or Region VII")
    province: str | None = Field(default=None, max_length=80)
    city: str = Field(min_length=2, max_length=80)
    barangay: str = Field(min_length=2, max_length=80)
    street: str = Field(min_length=4, max_length=160)
    postal_code: str | None = Field(default=None, max_length=4)
    landmark: str | None = Field(default=None, max_length=120)


class FaqArgs(Args):
    question: str = Field(min_length=1, max_length=500)


class HandoffArgs(Args):
    reason: str = Field(min_length=1, max_length=200)


@dataclass
class ToolOutcome:
    data: dict[str, Any]
    citations: list[dict[str, str]] = field(default_factory=list)
    cart_changed: bool = False
    handoff: bool = False
    cards: list[dict[str, Any]] = field(default_factory=list)  # product cards for the widget


Handler = Callable[[Any, CmsClient], Awaitable[ToolOutcome]]


@dataclass(frozen=True)
class Tool:
    name: str
    description: str
    args: type[Args]
    handler: Handler

    @property
    def spec(self) -> ToolSpec:
        return ToolSpec(self.name, self.description, self.args.model_json_schema())


def peso(centavos: int) -> str:
    return f"₱{centavos / 100:,.2f}"


def _external_image(images: list[Any], base: str) -> str | None:
    external = [i for i in images if isinstance(i, dict) and i.get("url")]
    if not external:
        return None
    main = next((i for i in external if i.get("isMain")), external[0])
    url = str(main["url"])
    if url.startswith(f"{base}/api/store/image"):
        return url
    if url.startswith(("http://", "https://")):
        parsed = urlparse(url)
        if parsed.hostname == "image.hm.com":  # mirrored in our own storage
            return f"{base}/mirror{parsed.path}"
        return f"{base}/api/store/image?url={quote(url, safe='')}"
    return f"{base}{url}"


def _media_image(images: list[Any], base: str) -> str | None:
    urls = [str(m["url"]) for m in images if isinstance(m, dict) and m.get("url")]
    if not urls:
        return None
    return urls[0] if urls[0].startswith("http") else f"{base}{urls[0]}"


def _asked_variant(doc: dict[str, Any], query: str) -> dict[str, Any] | None:
    """The variant whose color the shopper named, in stock if possible."""
    words = set(re.findall(r"[a-z]{3,}", query.lower().replace("grey", "gray")))
    best: dict[str, Any] | None = None
    best_score = (0, False)
    for variant in doc.get("variants") or []:
        named = f"{variant.get('color') or ''} {variant.get('colorFamily') or ''}".lower()
        hits = len(words & set(re.findall(r"[a-z]{3,}", named)))
        score = (hits, int(variant.get("stock") or 0) > 0)
        if hits and score > best_score:
            best, best_score = variant, score
    return best


def _image_url(doc: dict[str, Any], sku: str | None = None) -> str | None:
    """Absolute card image URL, same preference order as the storefront (legacy external
    images through the CMS proxy first, then the first uploaded media file)."""
    base = settings.cms_url.rstrip("/")
    direct = doc.get("image")
    if isinstance(direct, str) and direct:
        return direct
    external = doc.get("externalImages") or []
    own = [i for i in external if sku and isinstance(i, dict) and i.get("variantSku") == sku]
    return _external_image(own or external, base) or _media_image(doc.get("images") or [], base)


def _product_card(doc: dict[str, Any], query: str = "") -> dict[str, Any]:
    slug = str(doc.get("slug", ""))
    variant = _asked_variant(doc, query)
    cents = int((variant or doc).get("priceCentavos") or 0)
    colors = [v["color"] for v in doc.get("variants") or [] if v.get("color")]
    card: dict[str, Any] = {
        "id": doc.get("id"),
        "title": doc.get("title"),
        "slug": slug,
        "url": f"{settings.client_url}/product/{slug}",
        "price": peso(cents),
        "priceCentavos": cents,
        "inStock": bool(doc.get("inStock")),
        "image": _image_url(doc, str(variant["sku"]) if variant and variant.get("sku") else None),
    }
    if len(colors) > 1:
        card["colors"] = colors[:12]
    if variant:
        color = str(variant["color"])
        card["color"] = color
        card["variantId"] = str(variant.get("id") or "")
        card["inStock"] = int(variant.get("stock") or 0) > 0
        card["url"] += "?color=" + re.sub(r"[^a-z0-9]+", "-", color.lower()).strip("-")
    compare = int(doc.get("compareAtCentavos") or 0)
    if compare > cents:
        card["compareAtPrice"] = peso(compare)
    return card


def _cite(items: list[dict[str, Any]], limit: int = 3) -> list[dict[str, str]]:
    return [{"title": str(i.get("title", "")), "url": str(i.get("url", ""))} for i in items[:limit]]


def _dedupe_variants(cards: list[dict[str, Any]], limit: int) -> list[dict[str, Any]]:
    """Different products can share a title and price: keep one of each so results stay varied."""
    seen: set[tuple[str, int]] = set()
    out: list[dict[str, Any]] = []
    for card in cards:
        key = (str(card["title"]).strip().lower(), int(card["priceCentavos"]))
        if key not in seen:
            seen.add(key)
            out.append(card)
    return out[:limit]


def _same_kind(cards: list[dict[str, Any]], query: str) -> list[dict[str, Any]]:
    """Asked for a "table lamp", drop the side tables: English puts the product word last.
    When no title has that word ("cozy blanket", "ilaw"), every result stays."""
    phrase = re.split(r"\b(?:for|with|in|on|under|below|to|of|that)\b", query.lower())[0]
    words = re.findall(r"[a-z]{3,}", phrase)
    if not words:
        return cards
    noun = words[-1].removesuffix("s")
    return [card for card in cards if noun in str(card["title"]).lower()] or cards


async def search_products(args: SearchArgs, cms: CmsClient) -> ToolOutcome:
    params: dict[str, Any] = {"q": args.query, "limit": args.max_results * 4}
    for key, php in (
        ("maxPriceCentavos", args.max_price_php),
        ("minPriceCentavos", args.min_price_php),
    ):
        if php is not None:
            params[key] = php * 100
    body = await cms.request("GET", "/api/store/search", params=params)
    cards = [_product_card(doc, args.query) for doc in body.get("docs", [])]
    products = _dedupe_variants(_same_kind(cards, args.query), args.max_results)
    return ToolOutcome(
        {"products": products, "count": len(products)}, _cite(products), cards=products
    )


async def get_product(args: SlugArgs, cms: CmsClient) -> ToolOutcome:
    product = await cms.request("GET", f"/api/agent/products/{args.slug}")
    return ToolOutcome(product, _cite([product]), cards=[_product_card(product)])


async def check_stock(args: StockArgs, cms: CmsClient) -> ToolOutcome:
    product = await cms.request("GET", f"/api/agent/products/{args.slug}")
    variants = [
        {k: v[k] for k in ("variantId", "name", "price", "available", "inStock")}
        for v in product.get("variants", [])
        if args.variant_id in (None, v.get("variantId"))
    ]
    return ToolOutcome({"title": product.get("title"), "slug": args.slug, "variants": variants})


async def add_to_cart(args: AddToCartArgs, cms: CmsClient) -> ToolOutcome:
    payload = {"slug": args.slug, "variantId": args.variant_id, "quantity": args.quantity}
    result = await cms.request("POST", "/api/agent/cart/items", json=payload)
    return ToolOutcome(result, cart_changed=True)


async def get_cart(args: NoArgs, cms: CmsClient) -> ToolOutcome:
    return ToolOutcome(await cms.request("GET", "/api/agent/cart"))


async def create_checkout_link(args: NoArgs, cms: CmsClient) -> ToolOutcome:
    result = await cms.request("POST", "/api/agent/checkout-link")
    return ToolOutcome(result, [{"title": "Checkout", "url": str(result.get("url", ""))}])


async def get_delivery_quote(args: NoArgs, cms: CmsClient) -> ToolOutcome:
    return ToolOutcome(await cms.request("POST", "/api/agent/delivery-quote"))


async def get_order_status(args: OrderArgs, cms: CmsClient) -> ToolOutcome:
    params = {"orderNumber": args.order_number.upper()} if args.order_number else None
    return ToolOutcome(await cms.request("GET", "/api/agent/orders", params=params))


def _order_ref(args: OrderRefArgs) -> dict[str, Any]:
    ref: dict[str, Any] = {"orderNumber": args.order_number.upper()}
    if args.email:
        ref["email"] = args.email.strip()
    if args.access_token:
        ref["accessToken"] = args.access_token
    return ref


def _gate_confirmation(args: CancelOrderArgs, cms: CmsClient) -> ToolOutcome | None:
    """A confirmation token minted earlier in THIS turn cannot be used in it: the shopper must
    have seen the preview and answered in a later message."""
    if args.confirmation_token and args.confirmation_token in cms.issued_confirmations:
        return _error(
            "Not confirmed yet. Show the shopper what will change and wait for their reply "
            "in a new message before calling this again with the token."
        )
    return None


def _remember(result: dict[str, Any], cms: CmsClient) -> None:
    if result.get("requiresConfirmation") and result.get("confirmationToken"):
        cms.issued_confirmations.add(str(result["confirmationToken"]))


async def lookup_order(args: OrderRefArgs, cms: CmsClient) -> ToolOutcome:
    params = {k: v for k, v in _order_ref(args).items()}
    return ToolOutcome(await cms.request("GET", "/api/agent/orders/lookup", params=params))


async def change_shipping_address(args: ChangeAddressArgs, cms: CmsClient) -> ToolOutcome:
    if blocked := _gate_confirmation(args, cms):
        return blocked
    address = {
        "recipient": args.recipient,
        "phone": args.phone,
        "region": args.region,
        "province": args.province,
        "city": args.city,
        "barangay": args.barangay,
        "street": args.street,
        "postalCode": args.postal_code,
        "landmark": args.landmark,
    }
    payload = {**_order_ref(args), "address": address}
    if args.confirmation_token:
        payload["confirmationToken"] = args.confirmation_token
    result = await cms.request("POST", "/api/agent/orders/address", json=payload)
    _remember(result, cms)
    return ToolOutcome(result)


async def cancel_order(args: CancelOrderArgs, cms: CmsClient) -> ToolOutcome:
    if blocked := _gate_confirmation(args, cms):
        return blocked
    payload = _order_ref(args)
    if args.confirmation_token:
        payload["confirmationToken"] = args.confirmation_token
    result = await cms.request("POST", "/api/agent/orders/cancel", json=payload)
    _remember(result, cms)
    return ToolOutcome(result)


async def reorder(args: OrderRefArgs, cms: CmsClient) -> ToolOutcome:
    result = await cms.request("POST", "/api/agent/orders/reorder", json=_order_ref(args))
    return ToolOutcome(result, cart_changed=bool(result.get("reordered")))


async def answer_faq(args: FaqArgs, cms: CmsClient) -> ToolOutcome:
    body = await cms.request("POST", "/api/store/rag", json={"query": args.question, "topK": 4})
    confidence = float(body.get("confidence") or 0)
    if confidence < settings.rag_min_confidence:
        return ToolOutcome({"confident": False, "confidence": confidence, "passages": []})
    passages = [
        {"title": h.get("title"), "url": h.get("url"), "text": str(h.get("text", ""))[:700]}
        for h in body.get("hits", [])
    ]
    data = {"confident": True, "confidence": confidence, "passages": passages}
    return ToolOutcome(data, _cite(passages, 2))


async def handoff_to_human(args: HandoffArgs, cms: CmsClient) -> ToolOutcome:
    result = await cms.request("POST", "/api/agent/handoff", json={"reason": args.reason})
    return ToolOutcome(result, handoff=True)


TOOLS: dict[str, Tool] = {
    tool.name: tool
    for tool in [
        Tool(
            "search_products",
            "Search products (English/Tagalog/Taglish); returns titles, slugs, prices, stock.",
            SearchArgs,
            search_products,
        ),
        Tool(
            "get_product",
            "Full details of one product by slug, including variants and prices.",
            SlugArgs,
            get_product,
        ),
        Tool("check_stock", "Live stock per variant for a product slug.", StockArgs, check_stock),
        Tool(
            "add_to_cart",
            "Add a product (optionally a specific variant) to the shopper's cart. Respects stock.",
            AddToCartArgs,
            add_to_cart,
        ),
        Tool("get_cart", "Show what is in the shopper's cart and the subtotal.", NoArgs, get_cart),
        Tool(
            "create_checkout_link",
            "Make a checkout link for the shopper's current cart.",
            NoArgs,
            create_checkout_link,
        ),
        Tool(
            "get_delivery_quote",
            "Delivery fee and ETA for the shopper's current cart.",
            NoArgs,
            get_delivery_quote,
        ),
        Tool(
            "get_order_status",
            "Status of the signed-in shopper's own orders (optionally one order number).",
            OrderArgs,
            get_order_status,
        ),
        Tool(
            "lookup_order",
            "Status card for ONE order by order number (guests also need the checkout email). "
            "Shows items, total, status, ETA/tracking and whether it can be cancelled or edited.",
            OrderRefArgs,
            lookup_order,
        ),
        Tool(
            "change_shipping_address",
            "Change an order's delivery address (only before it is packed). TWO-STEP: the first "
            "call returns a preview and a confirmation_token and changes nothing; call again "
            "with the token only after the shopper clearly confirms in a new message.",
            ChangeAddressArgs,
            change_shipping_address,
        ),
        Tool(
            "cancel_order",
            "Cancel an order (only before it is packed; paid orders are refunded in full). "
            "TWO-STEP: the first call returns a preview and a confirmation_token and cancels "
            "nothing; call again with the token only after the shopper clearly confirms in a "
            "new message.",
            CancelOrderArgs,
            cancel_order,
        ),
        Tool(
            "reorder",
            "Add the items of a past order to the shopper's cart (skips anything unavailable).",
            OrderRefArgs,
            reorder,
        ),
        Tool(
            "answer_faq",
            "Look up shop policies (shipping, returns, payment, privacy); returns cited passages.",
            FaqArgs,
            answer_faq,
        ),
        Tool(
            "handoff_to_human",
            "Hand the conversation to a person from the shop team.",
            HandoffArgs,
            handoff_to_human,
        ),
    ]
}
TOOL_SPECS = tuple(tool.spec for tool in TOOLS.values())


def _error(message: str) -> ToolOutcome:
    return ToolOutcome({"error": message})


def _validation_message(error: ValidationError) -> str:
    """Too-long text gets a plain instruction the model can pass on; the rest stays technical."""
    details = error.errors(include_url=False)
    long = [d for d in details if d["type"] == "string_too_long"]
    if not long:
        return f"invalid arguments: {details}"
    return "; ".join(
        f"the {d['loc'][-1]} is too long (at most {d['ctx']['max_length']} characters): "
        "ask the shopper to shorten it, and do not cut it yourself"
        for d in long
    )


async def run_tool(call: ToolCall, cms: CmsClient) -> ToolOutcome:
    """Validate the model's arguments, run the tool, and turn failures into tool errors the
    model can read (never exceptions that end the turn)."""
    tool = TOOLS.get(call.name)
    if tool is None:
        return _error(f"unknown tool {call.name}")
    try:
        args = tool.args.model_validate(call.arguments)
    except ValidationError as error:
        return _error(_validation_message(error))
    try:
        return await tool.handler(args, cms)
    except ToolError as error:
        return _error(str(error))


_MODEL_HIDDEN = ("image", "images", "externalImages")  # image URLs are for the widget only


def _for_model(value: Any) -> Any:
    if isinstance(value, dict):
        return {k: _for_model(v) for k, v in value.items() if k not in _MODEL_HIDDEN}
    if isinstance(value, list):
        return [_for_model(v) for v in value]
    return value


def outcome_json(outcome: ToolOutcome) -> str:
    return json.dumps(_for_model(outcome.data), ensure_ascii=False, default=str)
