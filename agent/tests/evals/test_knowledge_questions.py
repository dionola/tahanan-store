import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
FIXTURE = Path(__file__).resolve().parents[2] / "app" / "evals" / "knowledge_questions.json"
KNOWLEDGE_TS = ROOT / "cms" / "src" / "seed" / "knowledge.ts"


def test_every_expected_faq_slug_exists() -> None:
    cases = json.loads(FIXTURE.read_text())["cases"]
    slugs = set(re.findall(r"\{ slug: '([a-z0-9-]+)', category:", KNOWLEDGE_TS.read_text()))
    assert len(cases) == 25
    assert len(slugs) >= 40
    assert len({c["id"] for c in cases}) == len(cases)
    missing = [c["expectedFaqSlug"] for c in cases if c["expectedFaqSlug"] not in slugs]
    assert missing == []
