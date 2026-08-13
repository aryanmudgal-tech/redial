# Redial — muscle memory for phone menus

> **MongoDB Persistent Context Sprint** · Pier 48 SF · Aug 13, 2026 · solo build, built entirely during the event window (see commit history)

**Google shows you the menu. AI phone agents listen to it every single call. Redial never listens twice.**

![Redial stage UI](docs/ui.png)

## The 10-second version

Every AI calling agent shipped today — Google's call features, Simple AI, even ElevenLabs' own IVR-navigation tool — is **stateless**: fifty calls to the same pharmacy means fifty identical explorations. STT on every menu. An LLM decision at every node. Every time.

Redial gives the agent **motor memory, stored in MongoDB**:

| | Cold call (first ever) | Warm call (every one after) |
|---|---|---|
| LLM calls | ~14 | **0** |
| Time to a human | ~3 minutes | **~15 seconds** |
| What runs | STT + LLM per menu | **one `findOne()` + a DTMF burst** |

The stored graph doesn't feed the model context. **It replaces the model.** Cold vs. warm isn't a faster prompt — it's a categorically different control path, and the on-screen counter proves it live: **LLM calls 14 → 0**. That is "No Cold Start" made falsifiable.

And when the world changes — menus get reworded, options get renumbered, departments get buried a level deeper — Redial **notices, decays confidence on exactly the broken branch, re-explores only that limb (~2 LLM calls, not 14), and merges the fix**.

> **A cache invalidates. Memory heals.**

---

## Creativity & Originality — what's actually new here

**Memory as executable policy, not retrieved context.** Every memory-agent demo you'll see today retrieves text and puts it in a prompt. Redial's memory is a **typed motor-policy graph**: retrieval output is *executed as keypresses*, with the LLM deleted from the warm path entirely (`src/llm/decide.ts` is the **only** file that ever calls a model, and replay never imports it — zero-LLM is by construction, not discipline).

**Three properties a cache cannot have**, all demonstrated live:

1. **Partial healing** — after a menu change, the graph keeps the valid prefix and replaces one limb. A cache invalidates wholesale.
2. **Semantic tolerance** — a *reworded* menu ("Thanks for calling…" → "You have reached…") scores ~0.8 similarity: same meaning, confidence **holds**, no re-exploration. A different menu scores ~0.3: decay and repair. String-matching can't do this; embeddings can.
3. **Lifecycle** — every node carries confidence, recency, and provenance. Verified replays *raise* confidence; divergence *decays* it; stale branches get `expireAt` and **the database itself forgets them** (TTL).

**Falsifiable on demand.** The demo's phone tree is itself DB-driven, with a **⚡ SHUFFLE button that anyone (a judge) can press**: one MongoDB write scrambles the topology into a pre-tested random variant the presenter can't predict. You personally break the world; you watch the memory notice and heal. No script survives that — which is the point.

**Prior art, named honestly:** GetHuman (2006) proved the demand with static cheat codes — they rotted, because there was no self-repair. Google's "faster menu options" shows menus to a *human* who still taps. Stateless AI callers re-listen forever. The empty square is **persistent, shared, self-healing machine memory** — that's the square Redial occupies.

---

## MongoDB integration — every feature load-bearing

The UI's log is an **ATLAS OPERATIONS · LIVE** feed: every line mirrors the real operation the agent just ran. Nothing is decorative.

| Feature | Where | Why it's load-bearing |
|---|---|---|
| **Documents** | `nodes`, `paths`, `calls`, `gym_trees` | The memory *is* the data model: menu-states, motor shortcuts, an instrumented ledger, and the demo IVR's own topology |
| **Change streams** | `src/db/streams.ts` → WebSocket → UI | The entire live stage: graph growth, the counter, SHUFFLE badge — **the insert is the trigger**, no polling anywhere; deletes handled (reset the DB with the UI open and watch memory vanish) |
| **autoEmbed — Automated Embedding (2026 preview)** | vector index `nodes_prompt_vec` on `promptText` | Voyage embeddings generated **server-side on write and on query** — this project contains *zero* embedding pipeline code |
| **$vectorSearch** | `src/orchestrator/similarity.ts` | The divergence tripwire's semantic layer: cosine similarity classifies *reworded vs. changed*. Degrades gracefully to token-overlap scoring — **vectors enrich, never gate** |
| **TTL index** | `nodes.expireAt` | Biological forgetting as an index property: decayed limbs are reaped by the database itself ("stale limbs — awaiting TTL" in the graph) |
| **Unique index** | `paths (tree, goal)` | One shortcut per number per goal; multi-goal memory over one shared tree |

**A memory unit, as stored** (the open agent-memory-standard shape — confidence / recency / provenance / lifecycle):

```js
// nodes — one document per menu state the agent has ever heard
{
  _id: "t14155550142:root.3",
  tree: "+14155550142",                     // the phone number IS the tree's identity
  promptText: "Pharmacist services. Press 1 for…",   // autoEmbed vectorizes this on write
  options: [
    { label: "medication questions", action: { type: "dtmf", value: "1" }, leadsTo: "t…:root.3.1" },
    { label: "vaccine appointments", action: { type: "dtmf", value: "2" }, leadsTo: null }  // heard, never walked
  ],
  confidence: 0.7,                          // ↑ on verified replay, ×0.4 on divergence
  learnedAt, lastVerified, viaCall: "call_003",
  expireAt                                  // TTL: stale memory rots away
}

// paths — the muscle memory: what a warm call reads (ONE find) and executes
{ tree: "+14155550142", goal: "pharmacist",
  actions: [ { type: "dtmf", value: "3" }, { type: "dtmf", value: "1" } ],
  confidence: 0.7, stats: { llmCalls: 14, seconds: 187 } }
```

Edges are typed **`dtmf | utterance`** — "say representative" and keypresses live in the same graph, so conversational IVRs are in-scope, not a rewrite.

### The memory lifecycle (what the judges' workshop calls create → verify → decay → prune)

```mermaid
flowchart LR
  E[explore\nLLM per menu] -->|writes nodes + path| M[(MongoDB\ngraph)]
  M -->|one findOne| R[replay\n0 LLM, DTMF burst]
  R -->|tripwire verifies\nconfidence ↑| M
  R -->|similarity ~0.3\ndivergence| D[decay ×0.4\non that branch only]
  D --> X[targeted re-explore\n~2 LLM calls] -->|merge| M
  M -->|TTL reaps\nstale limbs| F[forgotten]
```

---

## Partner technologies — ElevenLabs, functionally core

- **Scribe v2 Realtime is the agent's ears** on the real telephony leg: Twilio Media Streams audio → Scribe WebSocket → live menu transcripts (`src/stt/scribe.ts`). Proven in isolation: `npm run smoke:scribe` streams real audio and returns the menu transcript, green.
- **Every voice you hear in the demo is ElevenLabs** (`eleven_multilingual_v2`): all 26 Gym IVR prompts — menus in one voice, humans (Dana, the vaccine desk) in another, plus a **Hindi branch** — generated by `scripts/gen-voices.ts`. The mp3s are committed so judges can run the demo with zero keys.
- LLM (explore mode *only*): Claude via the Anthropic API — one call site in the entire codebase, instrumented in the ledger.

**Why the access story matters:** exploration needs English comprehension exactly once. **Replay needs no language at all.** My mother doesn't speak IVR English — her agent doesn't need to. (One Gym branch is literally in Hindi.)

---

## Impact — "Plaid for phone lines"

Plaid became infrastructure by screen-scraping banks that had no APIs. The un-API'd world — clinics, pharmacies, government agencies, every small business — will answer *phones* for another decade, while agents that need to **act** (refill, rebook, dispute, confirm) multiply. Every one of them needs the same missing layer:

- **Learned once, by whoever calls first** — the graph is keyed by phone number, not by user. A second agent session cold-starts on the same graph and bursts through on its first-ever call (the AGENT B button).
- **Self-verifying by use** — every replay is a live test: confirmation raises confidence, divergence heals the map. Lies rot; truth gets reinforced by traffic. (This is why GetHuman's static cheat codes died and this doesn't.)
- **Self-cleaning** — unverified knowledge decays on TTL.
- **Substrate-proof** — typed `dtmf | utterance` edges mean the keypad can die and the memory survives; conversational IVRs are the same graph.
- Roadmap: expose the shared graph as an **MCP server** (`get_path`, `report_observation`) so *any* agent framework can mount the world's phone-tree memory as a tool.

The store changes what the system does next — it doesn't fill a prompt. That's the theme, and it's also the product.

---

## Demo — what the video shows, and how to reproduce it

1. **Warm call** — `db.paths.findOne()` → DTMF burst (watch the keypad) → Dana answers ~15s. Counter: **0**, green bloom, *"pure memory — zero model calls."*
2. **⚡ SHUFFLE** — one MongoDB write scrambles the IVR's topology (pool badge flips via change stream). The agent's memory is now wrong — *the world changed, not the notes.*
3. **Repair** — replay fires, tripwire catches the divergence (score on screen), red shake, confidence decays **on that branch only**, targeted re-exploration (~2 LLM calls), merge — and the next call bursts through the *judge's own* tree at **0** again.

Also on the surface: goal picker (pharmacist / vaccine appointment — two shortcuts, one shared tree), hover-to-light the muscle-memory route, provenance card on every node (learned-when, via-which-call, confidence, last similarity check), pan/zoom graph, and the live Atlas operations feed.

**Honest labeling.** The demo runs the phone leg in SIM mode (badged on screen): the orchestrator walks the same DB-driven topology the Twilio leg dials, so explore/replay/repair logic is identical; the real leg (`src/telephony/twilio.ts`: Twilio-native DTMF + Media Streams + Scribe) is in the repo. The IVR Gym is openly synthetic — that's what makes it judge-scramblable. The LLM counter is real instrumentation asserted by tests. A panic keybind exists and self-discloses on screen if ever used.

## Run it yourself

```bash
npm install
cp .env.example .env    # MONGODB_URI + ANTHROPIC_API_KEY (ElevenLabs/Twilio optional)
npm run setup           # collections, TTL + autoEmbed vector index, gym pools A–D
npm run demo            # SIM mode → http://localhost:3000
```

- **No Atlas handy?** `bash scripts/local-mongod.sh`, then `LOCAL_MODE=1 npm run setup && LOCAL_MODE=1 SIM_MODE=1 npm start` — change streams work on the local replica set; vector scoring falls back to text.
- **No keys at all?** `MOCK_LLM=1` swaps a deterministic parser for Claude; committed mp3s provide the voices.
- **Prove the whole thesis in one command:** `npm run smoke:e2e` → cold explore → warm replay (**asserts 0 LLM**) → SHUFFLE → repair (asserts ~2, not 14) → replay 0 through the healed graph, with change streams verified live.
- **Real phone leg:** fill the Twilio vars, point the Gym number's voice webhook at `{PUBLIC_BASE_URL}/gym/voice`, then `npm run smoke:call`.

## Repo map

```
src/orchestrator/   explore / replay / repair state machine + similarity tripwire
src/db/             schema, setup (indexes incl. autoEmbed), change streams
src/gym/            the DB-driven IVR Gym + 4 shuffle topologies
src/stt/ src/llm/   Scribe v2 Realtime · the single Claude call site
src/telephony/      real Twilio leg (Media Streams + carrier DTMF)
ui/                 the stage: keypad, live graph, scoreboard, ops feed (+ ElevenLabs audio)
scripts/            smokes (e2e / gym / scribe / call), voice generation, seeds
docs/               design doc, runbook, and the pre-build adversarial research
```

*Design doc: [`docs/superpowers/specs/2026-08-13-redial-design.md`](docs/superpowers/specs/2026-08-13-redial-design.md) · Full build context: [`docs/HANDOFF.md`](docs/HANDOFF.md)*
