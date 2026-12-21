# LangGraph tool-calling agent, checkpointer and signed chat identity

## What it is
- **LangGraph** runs an app as a graph of steps (nodes) that share a state object. Edges can
  loop, which is what an agent needs: *ask the model → run the tools it asked for → ask again*
  until it answers in plain text.
- A **checkpointer** saves that state after every step under a `thread_id`.
  - The next message on the same thread starts from the saved conversation.
  - Here the store is Postgres (`AsyncPostgresSaver`), so memory survives restarts and scaling.
- A **signed chat identity** is a short JWT the CMS gives the browser at chat start. It says
  which session, channel, customer and cart this chat acts for. The agent and the CMS both
  verify it; the model never sees it.

## Why it's used here
- **v1 problem:** a keyword router answered "Do you support GCash?" by calling a human. The
  model never chose anything.
- **Now:** the model chooses tools, and code makes every tool safe:
  - strict arguments (`extra="forbid"`), so the model can't invent a customer id;
  - identity attached by the server;
  - budgets on calls and tokens.
- **Memory:** v1 kept it in a Python deque and lost it on restart. LangGraph's Postgres
  checkpointer gives each user one thread per channel.

## Alternatives
| Option | Trade-off |
|---|---|
| Plain `while` loop around the model | Fine for one agent. You hand-build persistence, streaming and interrupts. |
| LangChain `create_react_agent` | Less code, but needs LangChain chat models; ours is a custom provider layer (ADR 0007). |
| OpenAI Agents SDK / Google ADK / Bedrock Agents | Tied to one vendor; this app must run on 4 targets. |
| Redis or DynamoDB memory | More services to run; Postgres is already there and can scale to zero. |

## Work mapping and cloud equivalents
| Concern | AWS | Azure | GCP |
|---|---|---|---|
| Managed agent runtime (not used; we run LangGraph ourselves) | Bedrock Agents / AgentCore | Azure AI Foundry Agent Service | Vertex AI Agent Engine |
| Conversation store | Aurora Postgres (this repo) / DynamoDB | PG Flexible Server / Cosmos DB | Cloud SQL / Firestore |
| Service-to-service secret | SSM / Secrets Manager | Key Vault (or managed identity) | Secret Manager (or service accounts) |

At work the same split applies to an internal assistant:
- the model proposes actions;
- a typed tool layer checks them;
- the caller's identity comes from your auth system, never from the prompt.

## AIP-C01 domain
- **Foundation-model integration and agentic applications:** tool use, orchestration, memory.
- **AI safety and security:** least privilege for tools, identity outside the prompt, budgets.

## Interview questions
1. **Why not let the model pass `customer_id` to `get_order_status`?**
   - Prompt injection or a confused model could read someone else's orders.
   - Identity comes from a signed token the server checks.
   - The tool schema forbids extra fields, so the model can't even try.
2. **What does the checkpointer store, and when?**
   - It stores the graph state (messages, counters) after every node, keyed by `thread_id`.
   - A new process can resume the conversation, or stop mid-graph and continue.
3. **How do you stop an agent loop from running up cost?**
   - Per-turn caps on model calls and tokens, and a per-thread turn cap.
   - When a cap hits, answer the pending tool calls with "skipped" so the history stays valid,
     then send a clear message.
4. **Why stream citations before the answer text?**
   - The shopper sees the source as the answer appears.
   - The UI can show "according to Shipping policy" without waiting for the whole reply.
5. **How do you test an LLM agent deterministically?**
   - Swap the model for a fake that replays scripted tool calls (here: the old keyword
     router) and mock the HTTP layer (respx).
   - That tests the wiring, budgets and error paths.
   - Model quality is measured separately with real-model evals.
