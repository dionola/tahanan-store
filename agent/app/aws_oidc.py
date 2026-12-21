"""Bedrock from Vercel without long-lived AWS keys.

Vercel issues each request an OIDC token. STS `AssumeRoleWithWebIdentity` swaps it for
15-minute credentials of a role that trusts only this Vercel project. botocore refreshes them
before they expire, using the most recent token seen.

To verify on the first deploy: Vercel documents a JS helper only. Here the token comes from the
`x-vercel-oidc-token` request header and falls back to the `VERCEL_OIDC_TOKEN` env var.
"""

import os
from typing import Any

_latest_token = ""


def remember_token(token: str | None) -> None:
    global _latest_token
    if token:
        _latest_token = token


def current_token() -> str:
    return _latest_token or os.environ.get("VERCEL_OIDC_TOKEN", "")


def fetch_credentials(sts: Any, role_arn: str) -> dict[str, str]:
    token = current_token()
    if not token:
        raise RuntimeError("No Vercel OIDC token yet (x-vercel-oidc-token / VERCEL_OIDC_TOKEN)")
    creds = sts.assume_role_with_web_identity(
        RoleArn=role_arn,
        RoleSessionName="tahanan-agent",
        WebIdentityToken=token,
        DurationSeconds=900,
    )["Credentials"]
    return {
        "access_key": creds["AccessKeyId"],
        "secret_key": creds["SecretAccessKey"],
        "token": creds["SessionToken"],
        "expiry_time": creds["Expiration"].isoformat(),
    }


def web_identity_session(role_arn: str, region: str, sts: Any = None) -> Any:
    """A boto3 Session whose credentials come from the Vercel OIDC token, fetched lazily."""
    import boto3
    from botocore.credentials import DeferredRefreshableCredentials
    from botocore.session import get_session

    # STS itself is called without credentials (web identity), so it needs no signing keys.
    sts = sts or boto3.client("sts", region_name=region)
    core = get_session()
    core._credentials = DeferredRefreshableCredentials(  # noqa: SLF001 - documented pattern
        refresh_using=lambda: fetch_credentials(sts, role_arn), method="vercel-oidc"
    )
    core.set_config_variable("region", region)
    return boto3.Session(botocore_session=core)
