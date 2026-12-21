"""respx routes that imitate the CMS store + agent API."""

import httpx
import respx

from tests.conftest import CMS

PRODUCT = {
    "title": "Abaca Basket",
    "slug": "abaca-basket",
    "url": "http://shop.test/product/abaca-basket",
    "priceCentavos": 125000,
    "price": "₱1,250.00",
    "inStock": True,
    "variants": [
        {
            "variantId": "v1",
            "name": "Small",
            "price": "₱1,250.00",
            "available": 3,
            "inStock": True,
            "priceCentavos": 125000,
        },
        {
            "variantId": "v2",
            "name": "Large",
            "price": "₱1,650.00",
            "available": 0,
            "inStock": False,
            "priceCentavos": 165000,
        },
    ],
}
CART = {"lines": [], "count": 1, "subtotalCentavos": 125000, "subtotal": "₱1,250.00"}


def install(router: respx.MockRouter, rag_confidence: float = 0.6) -> None:
    router.get(f"{CMS}/api/store/search").respond(
        json={
            "docs": [
                {
                    "title": "Abaca Basket",
                    "slug": "abaca-basket",
                    "priceCentavos": 125000,
                    "inStock": True,
                    "compareAtCentavos": 150000,
                    "externalImages": [{"url": "https://image.hm.com/a.jpg", "isMain": True}],
                }
            ]
        }
    )
    router.post(f"{CMS}/api/store/rag").respond(
        json={
            "confidence": rag_confidence,
            "hits": [
                {
                    "title": "Shipping",
                    "url": "/shipping",
                    "text": "Metro Manila 1-3 days, provinces 3-7 days.",
                }
            ],
        }
    )
    router.get(f"{CMS}/api/agent/products/abaca-basket").respond(json=PRODUCT)
    router.get(f"{CMS}/api/agent/products/missing").respond(
        404, json={"error": 'No product with slug "missing"'}
    )
    router.get(f"{CMS}/api/agent/cart").respond(json=CART)
    router.post(f"{CMS}/api/agent/cart/items").respond(
        json={"added": {"slug": "abaca-basket"}, "cart": CART}
    )
    router.post(f"{CMS}/api/agent/checkout-link").respond(
        json={"url": "http://shop.test/checkout", "cart": CART}
    )
    router.post(f"{CMS}/api/agent/delivery-quote").respond(
        json={"provider": "flat-rate", "fee": "₱150.00"}
    )
    router.get(f"{CMS}/api/agent/orders").respond(
        json={"signedIn": True, "orders": [{"orderNumber": "TDH-20261204-ABCD", "status": "paid"}]}
    )
    router.post(f"{CMS}/api/agent/handoff").respond(json={"handedOff": True})


def client() -> httpx.AsyncClient:
    return httpx.AsyncClient(base_url=CMS)
