"""Builds the tracer and initialises Sentry from settings."""

from typing import Any

import sentry_sdk

from app.config import Settings
from app.observability.redact import langfuse_mask, redact
from app.observability.tracing import LangfuseTracer, NoopTracer, Tracer


def make_tracer(cfg: Settings, **client_options: Any) -> Tracer:
    """Langfuse when both keys are set, otherwise a no-op. `client_options` lets tests pass an
    in-memory span exporter."""
    secret = cfg.langfuse_secret_key.get_secret_value()
    if not (cfg.langfuse_public_key and secret):
        return NoopTracer()
    from langfuse import Langfuse

    client = Langfuse(
        public_key=cfg.langfuse_public_key,
        secret_key=secret,
        base_url=cfg.langfuse_host,
        environment=cfg.app_environment,
        release=cfg.app_release or None,
        sample_rate=cfg.langfuse_sample_rate,
        mask=langfuse_mask,
        **client_options,
    )
    return LangfuseTracer(client, capture_content=cfg.langfuse_capture_content)


def _scrub(event: Any, _hint: Any) -> Any:
    """Last line of defence: mask emails, phones and card numbers anywhere in the event."""
    return redact(event)


def init_sentry(cfg: Settings) -> bool:
    dsn = cfg.sentry_dsn.get_secret_value()
    if not dsn:
        return False
    sentry_sdk.init(
        dsn=dsn,
        environment=cfg.app_environment,
        release=cfg.app_release or None,
        # Structured replacement for send_default_pii (deprecated in 2.77): no user identity,
        # no request bodies (chat messages), no local variables (could hold chat text/tokens),
        # no prompts/responses from AI integrations.
        data_collection={
            "user_info": False,
            "http_bodies": [],
            "stack_frame_variables": False,
            "gen_ai": {"inputs": False, "outputs": False},
        },
        max_request_body_size="never",
        # Request traces give errors their context; model/tool traces live in Langfuse.
        traces_sample_rate=cfg.sentry_traces_sample_rate,
        before_send=_scrub,
        _experiments={"agent_setup_complete": True},
    )
    return True


def report_error(error: BaseException, trace_id: str) -> None:
    """Send a handled error to Sentry (no-op when Sentry isn't initialised), tagged with the
    trace id the shopper or operator can quote."""
    with sentry_sdk.new_scope() as scope:
        scope.set_tag("trace_id", trace_id)
        sentry_sdk.capture_exception(error)
