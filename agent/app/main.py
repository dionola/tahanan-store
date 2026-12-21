import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field

from app.abuse.guard import Caller, Guard
from app.abuse.store import make_store
from app.agent.checkpoint import make_checkpointer
from app.agent.graph import build_graph
from app.agent.identity import ChatIdentity, IdentityError, verify_identity
from app.agent.mock_model import router_responder
from app.agent.prompts import PROMPT_VERSION
from app.agent.service import Event, TurnDeps, collect_turn, run_turn
from app.auth import valid_service_token
from app.aws_oidc import remember_token
from app.config import settings
from app.db import open_pool
from app.llm import ChatProvider, default_provider
from app.llm.mock import MockProvider
from app.llm.resilience import ResilientProvider
from app.observability.setup import init_sentry, make_tracer
from app.observability.tracing import new_trace_id
from app.safety.checkers import make_checker


def make_provider() -> ChatProvider:
    """Real providers come from config; the offline mock uses the keyword-router double."""
    if settings.llm_provider == "mock":
        return ResilientProvider([MockProvider(router_responder)])
    return default_provider()


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    init_sentry(settings)
    tracer = make_tracer(settings)
    async with open_pool() as pool:
        store = make_store(pool)
        await store.setup()
        app.state.deps = TurnDeps(
            graph=build_graph(await make_checkpointer(pool)),
            provider=make_provider(),
            guard=Guard(store),
            checker=make_checker(settings),
            tracer=tracer,
        )
        try:
            yield
        finally:
            tracer.flush()


app = FastAPI(title="Tahanan Agent", version="0.3.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.client_url, "http://localhost:5173", "http://localhost:5174"],
    allow_credentials=False,
    allow_methods=["POST", "GET"],
    allow_headers=["content-type"],
    expose_headers=["x-trace-id"],
)

# JSON/SSE API: never sniffed, framed or cached by shared caches (OWASP ZAP baseline, ADR 0015).
API_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
}


@app.middleware("http")
async def security_headers(request: Request, call_next: Any) -> Response:
    remember_token(request.headers.get("x-vercel-oidc-token"))  # Vercel only
    response: Response = await call_next(request)
    for key, value in API_HEADERS.items():
        response.headers.setdefault(key, value)
    return response


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message: str = Field(min_length=1, max_length=settings.max_message_length)
    identity: str = Field(min_length=10, max_length=4000)


def client_ip(raw: Request) -> str:
    """Socket peer, or the address the Nth trusted proxy appended (TRUSTED_PROXY_HOPS)."""
    hops = settings.trusted_proxy_hops
    forwarded = [p.strip() for p in raw.headers.get("x-forwarded-for", "").split(",") if p.strip()]
    if hops > 0 and len(forwarded) >= hops:
        return forwarded[-hops]
    return raw.client.host if raw.client else "unknown"


def _caller(raw: Request, request: ChatRequest) -> tuple[ChatIdentity, Caller]:
    try:
        identity = verify_identity(request.identity)
    except IdentityError as error:
        raise HTTPException(
            status_code=401, detail="Chat session expired. Please reopen chat."
        ) from error
    trusted = valid_service_token(raw.headers.get("authorization"))
    if identity.channel != "web" and not trusted:
        raise HTTPException(status_code=403, detail="Channel identities are server-to-server only")
    return identity, Caller(client_ip(raw), identity.thread_id, trusted)


def _turn(raw: Request, request: ChatRequest, trace_id: str) -> AsyncIterator[Event]:
    identity, caller = _caller(raw, request)
    deps = raw.app.state.deps
    return run_turn(deps, identity, request.message, caller, trace_id=trace_id)


def _sse(event: Event) -> str:
    """Wire format kept compatible with the storefront widget: delta / citations / done."""
    kind = event.get("type")
    if kind == "token":
        payload: dict[str, Any] = {"delta": event["text"]}
    elif kind == "done":
        hidden = ("type", "evidence")  # browsers never get raw tool results
        payload = {"done": True, **{k: v for k, v in event.items() if k not in hidden}}
    else:
        payload = {k: v for k, v in event.items() if k != "type"} | {"event": kind}
    return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"


@app.get("/health")
async def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "agent",
        "llm_provider": settings.llm_provider,
        "llm_model": settings.llm_model or "mock",
        "memory": "postgres" if settings.database_url else "in-process",
        "prompt_version": PROMPT_VERSION,
    }


@app.post("/chat/sync")
async def chat_sync(request: ChatRequest, raw: Request, response: Response) -> dict[str, Any]:
    trace_id = new_trace_id()
    response.headers["x-trace-id"] = trace_id
    result = await collect_turn(_turn(raw, request, trace_id))
    if not valid_service_token(raw.headers.get("authorization")):
        result.pop("evidence", None)  # tool results only for trusted callers (evals)
    return result


@app.post("/chat")
async def chat(request: ChatRequest, raw: Request) -> StreamingResponse:
    trace_id = new_trace_id()
    events_in = _turn(raw, request, trace_id)

    async def events() -> AsyncIterator[str]:
        async for event in events_in:
            yield _sse(event)

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no", "X-Trace-Id": trace_id},
    )
