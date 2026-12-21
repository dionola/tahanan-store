"""Chat identity issued by the CMS. The agent verifies it to pick the memory thread and
forwards it unchanged to the CMS. The model never sees or chooses it."""

from dataclasses import dataclass

import jwt

from app.config import settings


class IdentityError(Exception):
    pass


@dataclass(frozen=True)
class ChatIdentity:
    token: str
    sid: str
    channel: str
    customer_id: int | None = None
    external_id: str | None = None

    @property
    def thread_id(self) -> str:
        """Memory key = channel + user: a signed-in customer keeps one thread per channel."""
        if self.external_id:
            return f"{self.channel}:{self.external_id}"
        if self.customer_id is not None:
            return f"{self.channel}:customer:{self.customer_id}"
        return f"{self.channel}:session:{self.sid}"


def verify_identity(token: str, secret: str | None = None) -> ChatIdentity:
    key = secret if secret is not None else settings.chat_identity_secret.get_secret_value()
    if len(key) < 32:
        raise IdentityError("CHAT_IDENTITY_SECRET is not configured")
    try:
        claims = jwt.decode(token, key, algorithms=["HS256"])
    except jwt.PyJWTError as error:
        raise IdentityError("invalid chat identity") from error
    if claims.get("typ") != "chat" or not isinstance(claims.get("sid"), str):
        raise IdentityError("invalid chat identity")
    return ChatIdentity(
        token=token,
        sid=claims["sid"],
        channel=str(claims.get("ch", "web")),
        customer_id=claims.get("cid"),
        external_id=claims.get("ext"),
    )
