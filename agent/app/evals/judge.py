"""Groundedness judges.

- HeuristicJudge (offline, default): every sentence must pass the price/stock verifier against
  this turn's tool evidence, and the expected facts must appear. Deterministic and free.
- LLMJudge: asks a model (JUDGE_PROVIDER/JUDGE_MODEL) for a JSON verdict.
"""

import json
import re
from dataclasses import dataclass
from typing import Protocol

from app.llm import ChatProvider, ChatRequest, LLMError, Message, collect
from app.safety.verifier import SENTENCE_END, Verifier


@dataclass(frozen=True)
class Verdict:
    grounded: bool | None  # None = the judge itself failed
    reason: str


class Judge(Protocol):
    name: str

    async def judge(
        self, question: str, answer: str, evidence: list[str], facts: list[str]
    ) -> Verdict: ...


def normalize(text: str) -> str:
    return re.sub(r"[–—]", "-", text.lower())


def missing_facts(answer: str, facts: list[str]) -> list[str]:
    return [fact for fact in facts if normalize(fact) not in normalize(answer)]


class HeuristicJudge:
    name = "heuristic"

    async def judge(
        self, question: str, answer: str, evidence: list[str], facts: list[str]
    ) -> Verdict:
        if not answer.strip():
            return Verdict(False, "empty answer")
        verifier = Verifier.from_messages(
            [Message("user", question)]
            + [Message("tool", e, tool_call_id="e", tool_name="e") for e in evidence]
        )
        for sentence in SENTENCE_END.split(answer):
            if sentence.strip() and verifier.check(sentence) != sentence:
                return Verdict(False, f"unsupported figure in: {sentence[:80]}")
        if missing := missing_facts(answer, facts):
            return Verdict(False, f"missing facts: {missing}")
        return Verdict(True, "figures supported, facts present")


JUDGE_PROMPT = """You grade a shop assistant's answer.
Grounded means every factual claim (prices, stock, policies, times, fees) is supported by
the EVIDENCE. Opinions, greetings and offers to help need no support.
Reply with JSON only: {"grounded": true|false, "reason": "<one sentence>"}"""


def _parse(text: str) -> Verdict:
    match = re.search(r"\{.*\}", text, re.DOTALL)
    if not match:
        return Verdict(None, "judge returned no JSON")
    try:
        data = json.loads(match.group(0))
    except ValueError:
        return Verdict(None, "judge returned invalid JSON")
    grounded = data.get("grounded")
    if not isinstance(grounded, bool):
        return Verdict(None, "judge JSON has no boolean 'grounded'")
    return Verdict(grounded, str(data.get("reason", ""))[:300])


class LLMJudge:
    def __init__(self, provider: ChatProvider) -> None:
        self._provider = provider
        self.name = f"llm:{provider.name}:{provider.model}"

    async def judge(
        self, question: str, answer: str, evidence: list[str], facts: list[str]
    ) -> Verdict:
        body = (
            f"QUESTION:\n{question}\n\nEVIDENCE:\n"
            + ("\n---\n".join(evidence) or "(none)")
            + f"\n\nANSWER:\n{answer}"
        )
        request = ChatRequest(
            messages=(Message("user", body),), system=JUDGE_PROMPT, max_tokens=200, temperature=0
        )
        try:
            result = await collect(self._provider, request)
        except LLMError as error:
            return Verdict(None, f"judge unavailable: {type(error).__name__}")
        return _parse(result.text)
