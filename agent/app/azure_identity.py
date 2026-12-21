"""Entra ID tokens from the Azure Container Apps managed identity.

No Azure SDK: the platform exposes a local token endpoint (IDENTITY_ENDPOINT, with the
rotating IDENTITY_HEADER). A user-assigned identity is picked with its client id.
Tokens are cached until five minutes before they expire.
https://learn.microsoft.com/azure/container-apps/managed-identity
"""

from __future__ import annotations

import os
import time

import httpx

COGNITIVE_SERVICES = "https://cognitiveservices.azure.com"
API_VERSION = "2019-08-01"
REFRESH_EARLY_SECONDS = 300


class ManagedIdentityToken:
    """Async callable returning a bearer token for one resource (audience)."""

    def __init__(
        self,
        resource: str,
        client_id: str = "",
        http: httpx.AsyncClient | None = None,
        env: dict[str, str] | None = None,
    ) -> None:
        source = os.environ if env is None else env
        self._endpoint = source.get("IDENTITY_ENDPOINT", "")
        self._header = source.get("IDENTITY_HEADER", "")
        if not self._endpoint or not self._header:
            raise ValueError("managed identity endpoint not available (not on Azure?)")
        self._params = {"resource": resource, "api-version": API_VERSION}
        if client_id:
            self._params["client_id"] = client_id
        self._http = http or httpx.AsyncClient(timeout=5.0)
        self._token = ""
        self._expires_at = 0.0

    async def __call__(self) -> str:
        if self._token and time.time() < self._expires_at - REFRESH_EARLY_SECONDS:
            return self._token
        response = await self._http.get(
            self._endpoint, params=self._params, headers={"X-IDENTITY-HEADER": self._header}
        )
        response.raise_for_status()
        body = response.json()
        self._token = str(body["access_token"])
        self._expires_at = float(body["expires_on"])
        return self._token
