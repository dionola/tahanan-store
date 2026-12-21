"""Secrets from AWS SSM Parameter Store (SecureString), loaded into the environment at start.

Lambda environment variables are visible to anyone who can read the function config, so on
AWS the deploy stores secrets under a path (e.g. /tahanan/agent/) and sets only
SSM_PARAMETER_PREFIX. `/tahanan/agent/agent_service_token` becomes AGENT_SERVICE_TOKEN.
Values already in the environment win, so local runs and tests never call AWS.
"""

import os
from collections.abc import Iterator
from typing import Any


def env_name(parameter_name: str, prefix: str) -> str:
    return parameter_name[len(prefix) :].strip("/").replace("/", "_").replace("-", "_").upper()


def _parameters(client: Any, prefix: str) -> Iterator[dict[str, str]]:
    paginator = client.get_paginator("get_parameters_by_path")
    for page in paginator.paginate(Path=prefix, Recursive=True, WithDecryption=True):
        yield from page.get("Parameters", [])


def load_ssm_parameters(prefix: str, client: Any = None) -> int:
    if not prefix:
        return 0
    if client is None:  # pragma: no cover - real AWS only
        import boto3

        client = boto3.client("ssm")
    loaded = 0
    for parameter in _parameters(client, prefix):
        name = env_name(parameter["Name"], prefix)
        if name and name not in os.environ:
            os.environ[name] = parameter["Value"]
            loaded += 1
    return loaded
