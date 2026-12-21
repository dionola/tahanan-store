import os

import pytest

from app.ssm import env_name, load_ssm_parameters


class FakeSsm:
    def __init__(self, pages: list[list[dict[str, str]]]) -> None:
        self.pages = pages
        self.calls: list[dict[str, object]] = []

    def get_paginator(self, name: str) -> "FakeSsm":
        assert name == "get_parameters_by_path"
        return self

    def paginate(self, **kwargs: object) -> list[dict[str, list[dict[str, str]]]]:
        self.calls.append(kwargs)
        return [{"Parameters": page} for page in self.pages]


def test_loads_parameters_without_overriding_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("AGENT_SERVICE_TOKEN", raising=False)
    monkeypatch.delenv("LANGFUSE_SECRET_KEY", raising=False)
    monkeypatch.setenv("CMS_URL", "http://local")
    client = FakeSsm(
        [
            [{"Name": "/tahanan/agent/agent_service_token", "Value": "tok"}],
            [
                {"Name": "/tahanan/agent/langfuse-secret-key", "Value": "sk"},
                {"Name": "/tahanan/agent/cms_url", "Value": "https://remote"},
            ],
        ]
    )
    assert load_ssm_parameters("/tahanan/agent/", client) == 2
    assert os.environ["AGENT_SERVICE_TOKEN"] == "tok" and os.environ["LANGFUSE_SECRET_KEY"] == "sk"
    assert os.environ["CMS_URL"] == "http://local"
    assert client.calls == [{"Path": "/tahanan/agent/", "Recursive": True, "WithDecryption": True}]
    monkeypatch.delenv("AGENT_SERVICE_TOKEN")
    monkeypatch.delenv("LANGFUSE_SECRET_KEY")


def test_no_prefix_is_a_no_op() -> None:
    assert load_ssm_parameters("") == 0
    assert env_name("/p/nested/db_url", "/p") == "NESTED_DB_URL"
