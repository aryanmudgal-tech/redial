# Redial — muscle memory for phone menus

> MongoDB Persistent Context Sprint Hackathon, Aug 13 2026 · Pier 48 SF · solo build

**Google shows you the menu. Simple AI listens every time. Redial never listens twice.**

Redial is an agent that calls phone trees. On **call 1** it explores like any AI
caller — Scribe transcribes each menu, an LLM picks the branch, and every menu
state is written into MongoDB *during the call* as a motor-policy graph. On
**every call after**, there is **one database read and zero LLM calls**: the
stored action sequence fires as a DTMF burst and a human answers in ~20 seconds
instead of ~3 minutes. When a menu changes, similarity scoring catches the
divergence, confidence decays **on that branch only**, the agent re-explores
just the broken limb mid-call, and merges the fix back.

**A cache invalidates. Memory heals.**

The graph doesn't fill a prompt — it **replaces the model**. That's the "No
Cold Start" thesis taken literally: cold graph = N LLM calls; warm graph = 0.
Frame: **"Plaid for phone lines"** — a learned, shared, self-healing adapter
layer that turns any phone line into an API. The MongoDB graph *is* the learned
schema.

## The three modes

| mode | what happens | LLM calls |
|---|---|---|
| **explore** (cold) | STT per menu → LLM decision → node upserts mid-call → path distilled | one per menu |
| **replay** (warm) | `paths.findOne()` — one read → paced DTMF burst → tripwire verification | **0, by construction** (`replay.ts` cannot even import the LLM module) |
| **repair** (the point) | tripwire < 0.75 → decay ×0.4 on that branch only → re-explore from the divergence → merge suffix, keep prefix | ~2–3, not N |

The tripwire is layered honestly: expected-node **id + text match is primary**
and alone carries a warm call; Atlas `$vectorSearch` with **autoEmbed**
(server-side Voyage embeddings — zero embedding pipeline) enriches the
ambiguous band and surfaces `scoreDetails` as on-screen provenance. Vectors
never gate replay — if the index lags, number+text carries the call.
0.75–0.9 = "same menu, reworded" (memory refreshes, confidence holds);
< 0.75 = structural change (repair).

## How MongoDB is used (the memory lifecycle, not a prompt filler)

- **`nodes`** — one doc per IVR menu state: promptText, typed options
  (`dtmf | utterance` — keypad trees and "say representative" trees live in one
  graph), confidence, provenance (`learnedAt / lastVerified / viaCall`), and a
  **TTL `expireAt`** so unverified knowledge rots out. Verified replay hops push
  TTL out and bump confidence (+0.05, cap 1); divergence decays it (×0.4).
- **`paths`** — the muscle memory. Replay reads exactly one doc.
- **`calls`** — the instrumentation ledger. The on-screen **LLM-calls counter
  reads this collection live**; every decision increments it at a single call
  site. Ask to see the logs — they're the counter.
- **`gym_trees`** — the demo IVR's own topology lives in the DB; SHUFFLE flips
  the active doc and the same webhook instantly serves a different tree.
- **Change streams** on all four collections feed the stage UI over our own
  WebSocket tier — the insert IS the trigger, no polling anywhere.
- **Vector Search + autoEmbed** (public preview) for semantic divergence
  classification with `scoreDetails` provenance.
- Graph is keyed by **phone number, not user**: it stores the *map* (public
  menu facts) and slot *types*, never call contents or values — which is why it
  can be **shared**: a second agent cold-starts onto the same graph and bursts
  through on its first try.

## Honest labeling (what's synthetic, what's real)

- The **IVR Gym** is a synthetic, DB-driven phone tree (Twilio-to-Twilio) —
  branded on-screen as such — *so you can watch one change on command* (the
  SHUFFLE button; randomness bounded to four pre-built topologies).
- Simulated legs (no telephony) show a **SIMULATED LEG** badge; the `calls`
  ledger records `sim: true`.
- **Real-IVR receipts** (uncut cold + warm recordings against a public line
  that announces "this call may be recorded" — mutual consent) live in
  `docs/receipts/`. The agent self-identifies if a human answers.
- Panic keybinds exist for stagecraft (`r` forces a real repair); their use is
  disclosed on-screen in the event log.

## Run it

```bash
npm install && cp .env.example .env   # fill in keys — see docs/RUNBOOK.md
npm run setup                          # collections, TTL + autoEmbed indexes, gym pools
npm start                              # UI at :3000, Twilio webhooks, media WS
npm run smoke:e2e                      # the whole thesis in one script:
                                       # explore -> replay(0 LLM) -> SHUFFLE ->
                                       # repair -> replay(0 LLM), asserted
```

No Twilio? `SIM_MODE=1` walks the same graph through the same orchestrator.
No Atlas? `bash scripts/local-mongod.sh` + `LOCAL_MODE=1` — change streams work
on a local single-node replica set; vector scoring degrades to text (disclosed).

## Architecture

```
laptop ── Express + ws ──┬── /gym/*        TwiML webhook, renders gym_trees.active
                         ├── /api/call     explore | replay (auto by path existence)
                         ├── /ws/media     Twilio Media Streams -> Scribe v2 Realtime
                         ├── /ws/ui        change streams + live call events -> stage UI
                         └── ui/           keypad · tree · stopwatch · LLM counter ·
                                           provenance cards · SHUFFLE · panic keys
Twilio (caller #) ──── phone leg ──── Twilio (gym #)
MongoDB Atlas: nodes · paths · calls · gym_trees   (autoEmbed vector index, TTL)
Claude API: explore-mode decisions ONLY            ElevenLabs: Scribe v2 Realtime STT
```

## Productionizes to

- **Atlas Stream Processing** (`$sessionWindow` for call sessions, `$https`
  sink for webhooks) replaces the in-process orchestrator loop.
- The shared graph exposed as an **MCP server** (`get_path`,
  `report_observation`) — any agent mounts the world's phone-tree memory;
  anti-poisoning is the same memory lifecycle: per-edge provenance, low
  confidence until independently confirmed, every replay is a live
  verification, unconfirmed knowledge decays via TTL.
- ElevenLabs already runs its agents' long-term memory on Atlas Search +
  Vector Search (MongoDB CPO blog, June 2026) — Redial's graph is the
  procedural complement to that episodic memory.

## Repo map

- `src/orchestrator/` — the three modes (`machine.ts`), tripwire (`similarity.ts`)
- `src/db/` — frozen schema, setup, change streams
- `src/gym/` — the DB-driven IVR + SHUFFLE
- `src/llm/`, `src/stt/`, `src/telephony/` — decision, ears, phone leg
- `ui/` — the stage page (vanilla JS, WebSocket-fed)
- `docs/RUNBOOK.md` — laptop bring-up; `docs/VIDEO.md` — demo scripts
- `docs/HANDOFF.md`, `docs/superpowers/specs/` — pre-build design docs (planning trail)

_Build log: continuous commits on event day; timestamps are the receipts._
