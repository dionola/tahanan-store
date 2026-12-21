import secrets

import jwt
import pytest
from pydantic import SecretStr

from app.config import settings

# Generated per test run so no secret-like value is committed.
SECRET = secrets.token_hex(32)
SERVICE = secrets.token_hex(32)
CMS = "http://cms.test"


@pytest.fixture(autouse=True)
def _settings(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "chat_identity_secret", SecretStr(SECRET))
    monkeypatch.setattr(settings, "agent_service_token", SecretStr(SERVICE))
    monkeypatch.setattr(settings, "cms_url", CMS)
    monkeypatch.setattr(settings, "client_url", "http://shop.test")
    monkeypatch.setattr(settings, "database_url", "")


def make_token(**claims: object) -> str:
    body = {"typ": "chat", "sid": "s1", "ch": "web", **claims}
    return jwt.encode(body, SECRET, algorithm="HS256")
