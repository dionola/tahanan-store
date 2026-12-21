"""HTTP client for the CMS: public store API + internal /api/agent/* (service token)."""

from typing import Any

import httpx

from app.config import settings


class ToolError(Exception):
    """A tool failed in a way the model should hear about (e.g. not enough stock)."""


class CmsClient:
    def __init__(
        self, identity_token: str, http: httpx.AsyncClient | None = None, trace_id: str = ""
    ) -> None:
        self._identity = identity_token
        self._trace_id = trace_id
        # Confirmation tokens minted during this turn; destructive tools refuse them (see tools.py).
        self.issued_confirmations: set[str] = set()
        self._http = http or httpx.AsyncClient(
            base_url=settings.cms_url, timeout=settings.request_timeout_seconds
        )

    def _headers(self) -> dict[str, str]:
        token = settings.agent_service_token.get_secret_value()
        headers = {"authorization": f"Bearer {token}", "x-chat-identity": self._identity}
        if self._trace_id:
            headers["x-trace-id"] = self._trace_id  # lets CMS logs quote the same id
        return headers

    async def request(
        self, method: str, path: str, *, params: dict[str, Any] | None = None, json: Any = None
    ) -> dict[str, Any]:
        try:
            response = await self._http.request(
                method, path, params=params, json=json, headers=self._headers()
            )
        except httpx.HTTPError as error:
            raise ToolError(f"store service unreachable ({type(error).__name__})") from error
        body: dict[str, Any] = response.json() if response.content else {}
        if response.status_code >= 400:
            raise ToolError(str(body.get("error") or f"store error {response.status_code}"))
        return body

    async def aclose(self) -> None:
        await self._http.aclose()
