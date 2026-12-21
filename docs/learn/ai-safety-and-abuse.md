# AI safety layers, output verification and abuse protection

## What it is
- **Provider safety layer:** the cloud's own content filter:
  - Bedrock Guardrails (AWS);
  - Azure AI Content Safety, including Prompt Shields for jailbreaks (Azure);
  - Vertex safety settings (GCP).

  It catches harmful content and prompt attacks.
- **Output verifier:** our own code that checks the *facts* in an answer. Here, every price
  and stock number must come from a tool result.
- **Abuse protection:**
  - rate limits (requests per IP and per user);
  - a daily spend cap;
  - a kill switch;
  - a human check (Cloudflare Turnstile) before a chat starts.

## Why it's used here
- A shop assistant that invents a price creates a customer-service problem and possibly a legal one.
- A public chat endpoint is also a free model API for anyone who finds it.
- Each layer covers a different failure:
  - filters stop harmful text;
  - the verifier stops wrong numbers;
  - limits and the budget stop cost abuse;
  - the kill switch stops everything fast.

## Alternatives
| Need | Used here | Alternatives |
|---|---|---|
| Harmful content / jailbreaks | Provider filters + local Taglish checks | Llama Guard, NeMo Guardrails, OpenAI moderation |
| Fact checking | Number verifier against tool results | LLM-as-judge per answer (slow, costly), structured output only |
| Rate limits | Postgres fixed windows | Redis/Upstash, API Gateway/WAF throttling, Cloudflare rate rules |
| Bots | Turnstile | reCAPTCHA, hCaptcha, Vercel BotID |

## Work mapping and cloud equivalents
| Concern | AWS | Azure | GCP |
|---|---|---|---|
| Content filter | Bedrock Guardrails | AI Content Safety / Azure OpenAI filters | Vertex safety settings, Model Armor |
| Jailbreak detection | Guardrails prompt-attack filter | Prompt Shields | Model Armor |
| Spend alarm | AWS Budgets | Cost Management budgets | Cloud Billing budgets |
| Edge rate limits | WAF rate-based rules | Front Door WAF | Cloud Armor |

At work, for any internal LLM tool:
- put a cheap admission check (limits, budget, kill switch) before the model;
- verify facts against your system of record after it.

## AIP-C01 domain
**AI safety, security and governance:**
- guardrails, prompt-injection defence and responsible output;
- cost controls, as part of operational excellence.

## Interview questions
1. **Why verify prices in code when the prompt already says "only use tool prices"?**
   - Prompts are requests, not guarantees.
   - A deterministic check makes the failure impossible to show, and it's measurable
     (`verifierBlocks` in evals).
2. **Why stream sentence by sentence instead of token by token?**
   - You can't take back a token once it's on screen.
   - Holding one sentence lets the verifier replace it first, at the cost of a little latency.
3. **Why does Bedrock's guardrail only check the latest user message?**
   - Without `guardContent`, the guardrail re-scans the whole history and tool results on
     every call, billed per 1,000 characters. That can cost more than the model.
   - Older messages were already checked when they arrived.
4. **Why do Meta messages skip the per-IP limit?**
   - They all arrive from the CMS server's IP, so one busy page would rate-limit everyone.
   - They keep per-user limits, and only the CMS (with the service token) may send them.
5. **Should a safety API outage block chat?**
   - Here input checkers fail open, because local checks and the model's own filter still run.
   - Turnstile fails closed, because bots are the main cost risk.
   - Decide per layer based on what the other layers already cover.
