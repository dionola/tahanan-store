"""HTTP calls the eval makes: a CMS chat session, then trusted agent turns."""

import time
from typing import Any

import httpx

from app.config import settings


class EvalClient:
    def __init__(self, agent_url: str, cms_url: str, http: httpx.AsyncClient | None = None) -> None:
        self._agent = agent_url.rstrip("/")
        self._cms = cms_url.rstrip("/")
        self._http = http or httpx.AsyncClient(timeout=120)

    async def health(self) -> dict[str, Any]:
        response = await self._http.get(f"{self._agent}/health")
        response.raise_for_status()
        data: dict[str, Any] = response.json()
        return data

    async def new_session(self) -> str:
        """A fresh chat identity = a fresh memory thread."""
        response = await self._http.post(f"{self._cms}/api/store/chat/session", json={})
        response.raise_for_status()
        return str(response.json()["token"])

    async def turn(self, identity: str, message: str) -> dict[str, Any]:
        token = settings.agent_service_token.get_secret_value()
        started = time.perf_counter()
        response = await self._http.post(
            f"{self._agent}/chat/sync",
            json={"message": message, "identity": identity},
            headers={"authorization": f"Bearer {token}"},
        )
        response.raise_for_status()
        data: dict[str, Any] = response.json()
        data["latencyMs"] = round((time.perf_counter() - started) * 1000, 1)
        return data

    async def aclose(self) -> None:
        await self._http.aclose()
