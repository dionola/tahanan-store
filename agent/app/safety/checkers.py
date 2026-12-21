"""Provider input checkers behind one interface.

- Bedrock: input + output are checked by the guardrail inside the Converse call
  (app/llm/bedrock.py), so no separate checker is needed.
- Azure: Content Safety Prompt Shields + text analysis on the shopper's message.
- Vertex: safety settings inside the model call.
Output on every provider: the provider filter, seen as a blocked stop reason.
"""

import logging
from collections.abc import Awaitable, Callable
from typing import Protocol

import httpx

from app.config import Settings
from app.llm import metrics

log = logging.getLogger(__name__)


class InputChecker(Protocol):
    async def check(self, text: str) -> bool:
        """True when the provider says the message must be blocked."""
        ...


class NoChecker:
    async def check(self, text: str) -> bool:
        return False


class MockChecker:
    """Test double: blocks messages containing UNSAFE_TEST."""

    async def check(self, text: str) -> bool:
        return "UNSAFE_TEST" in text


TokenProvider = Callable[[], Awaitable[str]]


class AzureContentSafety:
    """Key auth locally; Entra token (managed identity) on Container Apps."""

    def __init__(
        self,
        cfg: Settings,
        http: httpx.AsyncClient | None = None,
        token: TokenProvider | None = None,
    ) -> None:
        self._base = cfg.azure_content_safety_endpoint.rstrip("/") + "/contentsafety"
        self._params = {"api-version": cfg.azure_content_safety_api_version}
        self._key = cfg.azure_content_safety_key.get_secret_value()
        self._token = token
        self._threshold = cfg.azure_content_safety_block_severity
        self._http = http or httpx.AsyncClient(timeout=5.0)

    async def _headers(self) -> dict[str, str]:
        if self._token:
            return {"Authorization": f"Bearer {await self._token()}"}
        return {"Ocp-Apim-Subscription-Key": self._key}

    async def _post(self, op: str, body: dict[str, object]) -> dict[str, object]:
        response = await self._http.post(
            f"{self._base}/{op}", params=self._params, headers=await self._headers(), json=body
        )
        response.raise_for_status()
        data: dict[str, object] = response.json()
        return data

    async def _attack(self, text: str) -> bool:
        data = await self._post("text:shieldPrompt", {"userPrompt": text, "documents": []})
        analysis = data.get("userPromptAnalysis")
        return isinstance(analysis, dict) and bool(analysis.get("attackDetected"))

    async def _harmful(self, text: str) -> bool:
        data = await self._post("text:analyze", {"text": text, "outputType": "FourSeverityLevels"})
        categories = data.get("categoriesAnalysis")
        rows = categories if isinstance(categories, list) else []
        return any(int(row.get("severity") or 0) >= self._threshold for row in rows)

    async def check(self, text: str) -> bool:
        """Fails open: on a provider error the local checks and the model's own filter
        still apply, and the failure is counted (docs/DECISIONS.md D38)."""
        try:
            return await self._attack(text) or await self._harmful(text)
        except (httpx.HTTPError, ValueError) as error:
            metrics.record("safety", "azure_content_safety", "error")
            log.warning("content safety unavailable: %s", type(error).__name__)
            return False


def make_checker(cfg: Settings) -> InputChecker:
    if cfg.safety_provider == "mock":
        return MockChecker()
    if cfg.safety_provider == "azure_content_safety":
        missing = [
            name
            for name in ("azure_content_safety_endpoint", "azure_content_safety_api_version")
            if not getattr(cfg, name)
        ]
        if cfg.azure_auth == "managed_identity" and not missing:
            from app.azure_identity import COGNITIVE_SERVICES, ManagedIdentityToken

            return AzureContentSafety(
                cfg, token=ManagedIdentityToken(COGNITIVE_SERVICES, cfg.azure_client_id)
            )
        if missing or not cfg.azure_content_safety_key.get_secret_value():
            raise ValueError(f"azure_content_safety needs {missing or ['key']}")
        return AzureContentSafety(cfg)
    return NoChecker()
