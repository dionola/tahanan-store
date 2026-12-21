# Agent

FastAPI + LangGraph shopping assistant. It calls tools on the CMS (search, products, cart, orders,
FAQ), streams answers over SSE and enforces safety, rate limits and a daily budget.

```bash
cd agent
uv sync --locked --extra dev
cp .env.example .env        # LLM_PROVIDER=mock runs fully offline
uv run uvicorn app.main:app --reload --port 8002
```

Endpoints: `GET /health`, `POST /chat` (SSE), `POST /chat/sync`.

Checks: `uv run ruff check app tests && uv run ruff format --check app tests && uv run mypy --config-file mypy.ini app && uv run pytest --cov=app --cov-fail-under=90`.
After changing dependencies: `uv lock && uv export --frozen --no-dev --no-emit-project --no-header --format requirements-txt -o requirements.lock.txt` (the Dockerfile installs that hashed file).
