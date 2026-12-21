from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

from app import aws_oidc


class FakeSts:
    def __init__(self) -> None:
        self.calls: list[dict[str, Any]] = []

    def assume_role_with_web_identity(self, **kwargs: Any) -> dict[str, Any]:
        self.calls.append(kwargs)
        return {
            "Credentials": {
                "AccessKeyId": "AKIAEXAMPLE",
                "SecretAccessKey": "secret-example",
                "SessionToken": "session-example",
                "Expiration": datetime.now(UTC) + timedelta(minutes=15),
            }
        }


@pytest.fixture(autouse=True)
def _reset(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(aws_oidc, "_latest_token", "")
    monkeypatch.delenv("VERCEL_OIDC_TOKEN", raising=False)


def test_needs_a_token() -> None:
    with pytest.raises(RuntimeError, match="OIDC token"):
        aws_oidc.fetch_credentials(FakeSts(), "arn:aws:iam::1:role/r")


def test_header_token_wins_over_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("VERCEL_OIDC_TOKEN", "from-env")
    assert aws_oidc.current_token() == "from-env"
    aws_oidc.remember_token(None)
    aws_oidc.remember_token("from-header")
    assert aws_oidc.current_token() == "from-header"


def test_session_assumes_the_role_lazily_with_the_latest_token() -> None:
    sts = FakeSts()
    session = aws_oidc.web_identity_session("arn:aws:iam::1:role/r", "ap-southeast-1", sts)
    assert sts.calls == []  # nothing until credentials are needed
    aws_oidc.remember_token("tok-1")
    creds = session.get_credentials().get_frozen_credentials()
    assert creds.access_key == "AKIAEXAMPLE" and creds.token == "session-example"
    assert sts.calls[0]["WebIdentityToken"] == "tok-1"
    assert sts.calls[0]["RoleArn"] == "arn:aws:iam::1:role/r"
    assert session.region_name == "ap-southeast-1"
