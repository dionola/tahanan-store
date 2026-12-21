import secrets

import jwt
import pytest

from app.agent.identity import IdentityError, verify_identity
from tests.conftest import SECRET, make_token


def test_thread_ids_are_channel_plus_user() -> None:
    assert verify_identity(make_token()).thread_id == "web:session:s1"
    assert verify_identity(make_token(cid=7)).thread_id == "web:customer:7"
    assert verify_identity(make_token(ch="messenger", ext="psid")).thread_id == "messenger:psid"


@pytest.mark.parametrize(
    "token",
    [
        jwt.encode({"typ": "chat", "sid": "s"}, secrets.token_hex(32), algorithm="HS256"),
        jwt.encode({"typ": "cart-claim", "sid": "s"}, SECRET, algorithm="HS256"),
        jwt.encode({"typ": "chat"}, SECRET, algorithm="HS256"),
        "not-a-jwt",
    ],
)
def test_bad_tokens_are_rejected(token: str) -> None:
    with pytest.raises(IdentityError):
        verify_identity(token)


def test_secret_must_be_configured() -> None:
    with pytest.raises(IdentityError):
        verify_identity(make_token(), secret="short")
