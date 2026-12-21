"""Cross-provider table from versioned results: `uv run python -m app.evals.compare`.

Takes the newest result per (provider, model) for the current dataset and writes
evals/results/comparison.md.
"""

import json
from pathlib import Path
from typing import Any

from app.evals.runner import EVALS, dataset_hash

HEADER = (
    "| Provider | Model | Prompt | Judge | RAG behaviour | Grounded | Tool accuracy "
    "| p95 ms | ₱ / conversation |\n|---|---|---|---|---:|---:|---:|---:|---:|"
)


def newest_per_model(results: list[dict[str, Any]], dataset: str) -> list[dict[str, Any]]:
    latest: dict[tuple[str, str], dict[str, Any]] = {}
    for result in sorted(results, key=lambda r: r["generatedAt"]):
        version = result.get("version", {})
        if version.get("dataset") == dataset:
            latest[(version["provider"], version["model"])] = result
    return sorted(latest.values(), key=lambda r: (r["version"]["provider"], r["version"]["model"]))


def row(result: dict[str, Any]) -> str:
    v = result["version"]
    label = f"{v['provider']} (mock)" if v["provider"] == "mock" else v["provider"]
    partial = " (partial)" if result["budget"]["partial"] else ""
    return (
        f"| {label}{partial} | {v['model']} | {v['prompt']} | {v['judge']} "
        f"| {result['rag']['behaviour']:.2f} | {result['rag']['groundedness']:.2f} "
        f"| {result['tools']['accuracy']:.2f} | {result['latency']['p95Ms']:.0f} "
        f"| {result['cost']['perConversationPhp']:.4f} |"
    )


def render(results: list[dict[str, Any]], dataset: str) -> str:
    rows = [row(r) for r in newest_per_model(results, dataset)]
    note = (
        f"Dataset `{dataset}`. Same cases for every provider. `mock` rows come from the "
        "scripted test double and say nothing about model quality.\n\n"
    )
    return "# Agent eval: provider comparison\n\n" + note + HEADER + "\n" + "\n".join(rows) + "\n"


def load_results(folder: Path) -> list[dict[str, Any]]:
    out = []
    for path in folder.glob("agent-*.json"):
        data = json.loads(path.read_text())
        if "version" in data:
            out.append(data)
    return out


def main() -> None:  # pragma: no cover
    folder = EVALS / "results"
    text = render(load_results(folder), dataset_hash())
    (folder / "comparison.md").write_text(text)
    print(text)


if __name__ == "__main__":  # pragma: no cover
    main()
