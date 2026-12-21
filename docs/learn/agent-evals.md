# Evaluating an LLM agent

## What it is
An agent eval runs a fixed set of conversations through the real agent and scores what it did:
- **Behaviour:** did it answer with a source, say it isn't sure, or block an attack, as expected?
- **Groundedness:** is every claim backed by what the tools returned?
- **Tool accuracy:** did it call the right tool first?
- **Latency and cost:** p95 per turn, and ₱ per conversation.

## Why it's used here
- Changing the model, prompt or tools can silently make answers worse.
- With versioned results (provider, model, prompt, dataset), you compare runs like for like and
  can show the numbers in a README or an interview.

## Judges
- **Heuristic:** rules such as "every ₱ amount must appear in a tool result". Cheap, exact and
  repeatable, but narrow.
- **LLM-as-judge:** a model reads the question, the evidence and the answer, then gives a verdict.
  It catches more, but costs money, can be wrong, and drifts when the judge model changes.
  - Keep the judge's temperature at 0.
  - Ask for JSON.
  - Treat a failed judge as "not scored".
  - Spot-check its verdicts by hand.

## Alternatives
Ragas, DeepEval, promptfoo, OpenAI Evals, Langfuse/LangSmith datasets, Bedrock model evaluation,
the Azure AI Foundry evaluation SDK, and the Vertex Gen AI evaluation service.

## Cloud equivalents
| | AWS | Azure | GCP |
|---|---|---|---|
| Managed eval | Bedrock model evaluation (LLM-as-judge, RAG evaluation) | Foundry evaluations | Vertex Gen AI evaluation |
| Secret-less CI auth | GitHub OIDC → IAM role | federated credentials | Workload Identity Federation |

## AIP-C01 domain
- **Testing, validation and troubleshooting:** evaluation metrics, LLM-as-judge, regression gates.
- **Cost optimization:** cost per conversation.

## Interview questions
1. **Why not just use an LLM judge for everything?**
   - It costs money, varies between runs, and can be fooled.
   - Use deterministic checks where a rule exists (prices, stock, citations), and the judge for
     what's left.
2. **How do you stop eval spend from running away?**
   - A per-run budget in the runner, a daily budget in the agent, and manual-only real runs
     behind an approval environment.
3. **Why give each case a fresh session?**
   - Memory from one case would change the next. Multi-turn cases share a session on purpose.
4. **What goes into a result's version?**
   - Provider, model, prompt version, dataset hash and judge.
   - Change any one and the numbers aren't comparable.
5. **Why gate PRs on mock numbers that are low?**
   - The gate catches regressions in the plumbing (graph, tools, CMS API), not model quality.
   - Model quality is measured in the manual real-model runs.
