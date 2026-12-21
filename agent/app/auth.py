"""Service-to-service auth: the CMS (Meta worker) and evals present AGENT_SERVICE_TOKEN."""

import hmac

from app.config import settings


def valid_service_token(header: str | None) -> bool:
    expected = settings.agent_service_token.get_secret_value()
    given = (header or "").removeprefix("Bearer ").strip()
    return len(expected) >= 32 and hmac.compare_digest(given.encode(), expected.encode())
