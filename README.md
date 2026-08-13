# Redial — muscle memory for phone menus

> MongoDB Persistent Context Sprint · Pier 48 SF · Aug 13, 2026 · solo build

**Google shows you the menu. AI phone agents listen to it every single call. Redial never listens twice.**

Every AI calling agent shipped today is stateless: fifty calls to the same pharmacy means fifty identical explorations — STT on every menu, an LLM decision at every node, every time. Redial gives the agent **motor memory**. Call 1 explores and writes the phone tree into MongoDB as a graph. Every call after is **one Atlas read and a burst of keypresses — zero LLM calls, human in ~15 seconds**. When the menu changes, it notices (semantic tripwire), decays confidence on *that branch only*, re-explores just the broken limb, and merges. **A cache invalidates. Memory heals.**

The stored state doesn't fill a prompt — **it replaces the model.** Cold call: ~14 LLM decisions, ~3 minutes. Warm call: 0 and ~15 seconds. That's "No Cold Start" made falsifiable, on a counter.

## The 3-beat demo

1. **Warm call** — one `db.paths.findOne()`, DTMF burst, human at ~0:15. Counter: **LLM calls 0**.
2. **⚡ SHUFFLE** — the judge rewrites the phone tree (one MongoDB write; the Gym IVR reads its own topology from the DB). The agent's memory is now wrong — *the world changed, not the notes.*
3. **Repair** — replay hits the divergence (similarity 0.3 vs 0.9+), confidence decays on the broken branch, targeted re-exploration (~2 LLM calls, not 14), merge, and the next call bursts through the judge's own tree at 0 LLM again.

Multiple goals (pharmacist / vaccine appointment) hold separate shortcuts over one shared tree, and a second agent session cold-starts on the same graph — **the map is shared infrastructure, keyed by phone number**: "Plaid for phone lines."

## MongoDB — what's load-bearing (honest inventory)

| Feature | Role |
|---|---|
| **Documents** (`nodes`, `paths`, `calls`, `gym_trees`) | The memory itself: menu states, motor shortcuts, instrumented ledger, DB-driven demo IVR |
| **Change streams** | The entire live UI (graph growth, counter, SHUFFLE badge) — the insert *is* the trigger, no polling; deletes handled too |
| **autoEmbed (Automated Embedding, preview)** | `promptText` vectorized server-side on write & query — zero embedding pipeline; powers semantic "reworded vs. changed" |
| **$vectorSearch** | Tripwire *enrichment*: cosine similarity classifies divergence; degrades gracefully to text scoring — vectors never gate replay |
| **TTL index** | Decayed branches carry `expireAt` — the database itself forgets stale memory |
| **Unique index** (`tree`+`goal`) | One shortcut per number per goal |

Memory documents follow the open agent-memory-standard shape: confidence, recency (`lastVerified`), provenance (`viaCall`), lifecycle (create → verify → decay → TTL-reap). Click any node for its provenance card.

## ElevenLabs — where it lives

- **Scribe v2 Realtime** is the agent's ears on the real telephony leg (Twilio Media Streams → Scribe WS); verified in `npm run smoke:scribe` (streams real audio, returns the menu transcript).
- **Every Gym IVR voice you hear is ElevenLabs** (`eleven_multilingual_v2` — one voice for menus, another for humans, including the Hindi branch). `scripts/gen-voices.ts` generates them; mp3s are committed so judges can run without a key.
- LLM (explore mode only): Claude via the Anthropic API — **the only place a model is ever called, by construction** (`src/llm/decide.ts` is the single import site; replay never touches it).

## Honest labeling

- The demo runs the phone leg in **SIM mode** (badged on screen): the orchestrator walks the same DB-driven topology the real Twilio leg dials, so explore/replay/repair logic is identical; `src/telephony/twilio.ts` is the real leg (Twilio-native DTMF + Media Streams + Scribe).
- The **IVR Gym is openly synthetic** — four pre-tested topologies (A–D) stored in MongoDB so a judge can rewrite the world on command. SHUFFLE randomness is real to the presenter, bounded to rehearsed members.
- The LLM counter is **real instrumentation**: every decision increments the `calls` ledger doc; `npm run smoke:e2e` asserts replay is 0.
- Panic keybinds exist (`r` forces a divergence) and are disclosed on screen when used.

## Run it

```bash
npm install
cp .env.example .env   # Mongo URI + Anthropic key (ElevenLabs optional; Twilio optional)
npm run setup          # collections, TTL + autoEmbed vector index, gym pools
npm run demo           # SIM mode → http://localhost:3000
```

No Atlas handy? `bash scripts/local-mongod.sh` then `LOCAL_MODE=1 npm run setup && LOCAL_MODE=1 SIM_MODE=1 npm start` (change streams work on the local replica set; vector scoring falls back to text). Verify everything: `npm run smoke:e2e` — explore → replay(0 LLM) → SHUFFLE → repair → replay(0 LLM).

Real telephony: fill Twilio vars in `.env`, point the Gym number's voice webhook at `{PUBLIC_BASE_URL}/gym/voice`, and `npm run smoke:call`.

## Where this goes

The un-API'd world — clinics, agencies, small businesses — will run on phone lines for another decade, while agents that *act* multiply. Redial is the adapter layer: the graph is a learned, self-healing API schema for any phone line, shared by every agent that needs it (edges are typed `dtmf | utterance`, so conversational IVRs live in the same graph). Exploration needs language once; **replay needs none** — my mother doesn't speak IVR English, and her agent doesn't need to.

---

Built during the event window (see commit history). Design docs and adversarial pre-build research in [`docs/`](docs/).
