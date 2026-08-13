# Redial — Design Doc

> 2026-08-13, locked ~10:15 AM. Build window: ~6 net hours to submission (~5 PM, video by ~4:15). Solo + Claude Code.
> Companion context: `docs/HANDOFF.md`. This doc is the build's single source of truth.

## 1. What we're building

**Redial: muscle memory for phone menus.** An agent that calls phone trees. Call 1 it explores like any AI caller (STT + LLM per menu). Every call after, it replays a motor-policy graph stored in MongoDB — one DB read, a DTMF burst, zero LLM calls, human in ~20s. When a menu changes, it detects the divergence, decays confidence on that branch only, re-explores just that branch, and merges. The graph is shared across all agents (keyed by phone number) and stores only the *map* — never call contents.

**Pitch frame:** "Plaid for phone lines" — the learned, shared, self-healing adapter layer for the un-API'd world. **Theme proof:** cold graph = 14 LLM calls / ~3 min; warm graph = 0 / ~20 s; shuffled graph = re-exploration of exactly the broken edge. State that replaces the model, not state that fills a prompt.

### Non-goals (today)
- No PSTN calls from stage (Gym is Twilio-to-Twilio; real-IVR proof is pre-recorded receipts).
- No Mentra code (glasses = prop). No ASP/$sessionWindow (README "productionizes to" note). No user accounts, no auth, no mobile app, no $rerank on critical path.

## 2. Architecture

```
┌─────────────────────────── laptop (Node/TS, one repo) ───────────────────────────┐
│                                                                                  │
│  orchestrator/            gym/                    ui/ (static, served by server) │
│  explore|replay|repair    TwiML webhook app       keypad · graph · stopwatch     │
│  state machine            reads tree from Mongo   counter · transcript · SHUFFLE │
│        │                        ▲                        ▲                       │
│        │ ws (Twilio Media       │ HTTPS webhooks         │ ws (server → UI)      │
│        ▼  Streams, audio)       │ (via tunnel)           │ fed by change streams │
└────────┼────────────────────────┼────────────────────────┼───────────────────────┘
         ▼                        │                        │
      Twilio ──── phone leg ──── Twilio            MongoDB Atlas (Cluster0)
    (caller number)           (gym number)         nodes · paths · calls · gym_trees
         │                                         autoEmbed · $graphLookup · TTL
         ▼                                                 ▲
   ElevenLabs Scribe v2 Realtime (STT ws)                  │
   Claude API (explore-mode decisions only) ───────────────┘
```

One Node/TypeScript server (Express + `ws`), serving: Twilio webhooks (gym TwiML + media stream), the orchestrator, and the stage UI (single static page, vanilla JS + WebSocket — no framework). Tunnel (ngrok or cloudflared) exposes webhooks. Repo public from first commit; commit continuously.

## 3. Data model (FROZEN at hour 1)

```js
// nodes — one doc per IVR menu state
{
  _id: "t14155550142:root",          // treeKey:nodeKey
  tree: "+14155550142",              // phone number IS the tree id
  promptText: "Thanks for calling... press 1 for refills, ...",
  options: [                          // a menu announces all its children
    { label: "refills",    action: { type: "dtmf", value: "1" }, leadsTo: "t...:n1" | null },
    { label: "pharmacist", action: { type: "utterance", value: "representative" }, leadsTo: null }
  ],
  outcome: null | "human" | "voicemail" | "dead-end",
  confidence: 0.85,                   // rises on verified replay, decays on mismatch
  learnedAt: ISODate, lastVerified: ISODate, viaCall: "call_001",
  expireAt: ISODate                   // TTL: unverified/stale nodes rot
}
// Vector Search index on promptText via autoEmbed (index name: nodes_prompt_vec)
// + filter fields tree, _id in the index definition.

// paths — the muscle memory (replay reads exactly one of these)
{
  tree: "+14155550142", goal: "pharmacist",
  actions: [ { type: "dtmf", value: "3", expectNode: "t...:n3" }, ... ],
  confidence: 0.85, stats: { llmCalls: 14, seconds: 187 },
  learnedAt, lastVerified, viaCall
}

// calls — instrumentation ledger (the honest counter lives here)
{
  _id: "call_003", tree, goal, mode: "explore"|"replay"|"repair",
  llmCalls: 0, startedAt, greetingAt, humanAt, events: [ {t, kind, data} ]
}

// gym_trees — the Gym's own DB-driven topology (SHUFFLE writes here)
{ _id: "gym1", active: true, topology: { root: { say: "...", options: {"1": "nodeA", ...} }, ... },
  pool: "A"|"B"|"C"|"D" }             // pre-tested pool member currently live
```

Change streams on `nodes`, `paths`, `calls` feed the UI. Confidence ops: verified replay hop → `min(1, c+0.05)`; divergence → `c*0.4` + re-explore; TTL `expireAt` pushed out on verify.

## 4. The three modes (control flow)

**Explore** — per menu state: Media Stream audio → Scribe ws → transcript stabilizes (~1.2s silence) → Claude: `{goal, transcript}` → `{chosenOption, allOptions[]}` (**increment `calls.llmCalls`**) → upsert node → send DTMF (Twilio call-update TwiML `<Play digits>`; the UI keypad flashes on the same event) → descend. Terminal detection: transcript matches human-greeting heuristics ("how can I help", name intro) or hold-music/silence pattern → write `outcome`, distill `paths` doc.

**Replay** — `paths.findOne({tree, goal})` before dial (the ONE read). On greeting detection: fire actions sequentially (700ms gaps; "burst" framing on stage). After each hop, tripwire: current transcript → `$vectorSearch` (autoEmbed, filter to `expectNode`) → score ≥ 0.75 ⇒ verified (bump confidence); no listening for content, no LLM. Primary match is `tree`+`expectNode` id; **vector score is enrichment — if the index lags, number+text carries the call** (never gate replay on the vector layer).

**Repair** — tripwire score < 0.75: mark node + downstream stale (confidence *= 0.4), flip to explore FROM that node (llmCalls increments by ~2, not 14), rebuild branch, merge: update `paths.actions` suffix, keep prefix. UI shows old limb greying, new limb growing.

**Divergence classification detail:** 0.75–0.9 = "reworded same menu" → keep path, update promptText, confidence holds (show scoreDetails); < 0.75 = structural change → repair. Thresholds tuned in H2 against Gym rewordings.

## 5. The Gym (demo target IVRs)

One Twilio number whose TwiML webhook renders the **active `gym_trees` doc**: `<Say>` (or `<Play>` of pre-generated Eleven v3 clips for voice quality) + `<Gather input="dtmf speech">`. Four pre-tested topologies (pool A–D), 3 levels deep; one branch speech-driven ("say refills"), one branch Hindi. **SHUFFLE** = UI button → server picks a different pool member at random → writes `gym_trees.active` → same webhook instantly serves the new tree. Judge presses it; builder cannot know which topology lands; all four are rehearsed (bounded randomness). Terminal nodes `<Dial>` nothing — they `<Say>` a human-style greeting (voiced line: "Pharmacy, how can I help?") which the tripwire recognizes as `outcome: human`.

## 6. ElevenLabs usage (load-bearing, honest)

- **Scribe v2 Realtime**: the ears for explore + the tripwire for replay (Twilio mulaw 8k → PCM 16k resample shim). Entity detection on menu prompts = option/digit extraction assist.
- **Eleven v3**: voices the Gym IVRs (pre-generated MP3s, cached — no live TTS dependency on stage) incl. the Hindi branch.
- **Flash v2.5**: the agent's own spoken lines ("Reached a human in 14 seconds") — pre-generated, cached.
- NOT used: ElevenLabs Agents platform for the caller (its turn loop fights "zero LLM on warm start" — decided at hour 0, not discovered at hour 6).

## 7. UI (the stage screen — single page)

Giant keypad (flashes per sendDigits event) · org-chart tree render of `nodes` (grows via change stream; stale limbs grey; NO map/navigation styling — dots distance) · stopwatch (starts at greeting event, not dial) · **LLM calls: N** counter (reads `calls` doc live) · live transcript ribbon · provenance card on node tap (learnedAt, viaCall, confidence, last scoreDetails) · SHUFFLE button · panic keybinds (`r` = fire repair now, `n` = advance beat; disclosed if used). Dark, high-contrast, readable from row six.

## 8. Demo scripts

**60-second video (R1 — the tournament):** 0:00–0:08 cold-open mid-call: keypad erupting, human at 0:14, caption **"This call used 0 LLM calls. This agent has called here before."** → 0:08–0:20 rewind: this morning's cold call sped up, counter at 14, 3:07, "uncut takes in the repo" → 0:20–0:35 one graphic: cold = LLM-per-menu; warm = one MongoDB read; *"the graph isn't context — it's the policy"* + "Plaid for phone lines" → 0:35–0:50 SHUFFLE pressed on camera: mismatch score, confidence decay, one-branch repair, next call fast → 0:50–1:00 real-IVR receipt snippet + Hindi beat + close line + repo link.

**3-minute live (R2):** 0:00–0:15 map on screen: "I made five calls this morning; it hasn't heard these menus since" → 0:15–0:45 live warm call, burst, human at ~0:14; corner inset: cold call frozen at 3:07; "zero LLM calls just happened" → 0:45–1:00 "[Judge], press this" — SHUFFLE → 1:00–2:00 live repair: burst fires old prefix, diverges at level 2, score 0.31 on screen, decay, re-explore that branch (~25s), human reached; graph shows merge → 2:00–2:25 immediate re-call: ~0:12 through the judge's own tree (applause line) → 2:25–2:50 ten seconds of real-IVR warm recording + **second-agent beat** (different session cold-starts on the same graph, replays first try) + Hindi narration beat → 2:50–3:00 close: *"Google shows you the menu. Simple AI listens every time. Redial never listens twice."*

**Q&A cards (rehearsed):** why Mongo (agent-memory-standard schema; autoEmbed = zero pipeline in 24h; search+graph+TTL one engine) · not-a-cache (partial merge, semantic tolerance, lifecycle) · dots line · "IVRs are dying" (edges are `dtmf|utterance`; the keypad dies, stateless re-negotiation doesn't; Plaid analogy) · privacy (map not calls; slot types not values) · MCP commons (tier-3 story).

## 9. Hour-by-hour (gates in bold)

| Slot | Work | **Gate** |
|---|---|---|
| 10:30–11:30 | Repo init + first commit; Twilio account upgraded (~$20), 2 numbers; tunnel up; `.env` with Twilio + ElevenLabs + Mongo + LLM key (Anthropic key, or the hackathon's OpenRouter $10 credit); schema + indexes created (autoEmbed index FIRST — sync latency is real); Gym v1 (one topology) answering; Twilio-to-Twilio call from laptop works | **Hear the Gym answer a call placed by code** |
| 11:30–12:30 | Explore mode end-to-end on Gym (Scribe + Claude + node writes + counter); distill `paths`; UI v1 (keypad, transcript, counter via change stream) | **Cold call explores 3 levels, graph on screen, path saved** |
| ~12:15 | **Real-IVR receipts**: agent explores a real public "this call may be recorded" 1-800 line (pharmacy refill / airline status), cold + warm takes, uncut recordings saved to repo | **Receipts in repo before leaving** |
| 12:30–1:45 | Transit + check-in + settle; verify Atlas + tunnel on hotspot | — |
| 1:45–2:45 | Replay mode (one-read + burst + tripwire + stopwatch) then Repair (decay + branch re-explore + merge); SHUFFLE + pool A–D; rehearse repair against every pool member | **Warm 0-LLM call + judge-proof repair, twice in a row** |
| 2:45–3:30 | Second-agent beat; Hindi branch + narration; provenance cards; panic keybinds; polish | **Full 3-min run-through clean** |
| 3:30–4:15 | Rehearsal → **video take 3:45** → retake 4:05 | **Video in the can by 4:10** |
| 4:15–5:00 | README (architecture, receipts, honest-labeling, "productionizes to" ASP/MCP notes, consent note), final push, **submit early** | **Submitted** |

**Standing cut order (cut top-first):** MCP-server flourish → second-agent beat (falls back to a second browser profile shot in video only) → Hindi branch → utterance/speech-driven Gym branch → pool D→C (min 2 topologies) → live-taught edge beat. **Never cut:** repair, counter, SHUFFLE, receipts, change-stream UI.

## 10. Failure modes & fallbacks

- **Venue network dies:** iPhone hotspot primary from the start; `LOCAL_MODE` env flag → single-node replica set locally (change streams work; loses scoreDetails garnish, keeps everything else); final fallback = disclosed same-morning uncut recording.
- **Audio routing dies on stage:** demo is visual-first (keypad/stopwatch/counter carry it silently); tones rendered client-side from sendDigits events; output device locked before walk-up.
- **autoEmbed index lag:** replay never gates on vectors (id+text primary); H1 creates indexes first so sync happens during H2.
- **Twilio surprises (A2P, trial limits):** upgraded account at hour 0; Gym is Twilio-to-Twilio (no carrier filtering); real-IVR call made from upgraded account once, from home.
- **Repair flails live:** bounded pool, all rehearsed; panic keybind `r`, disclosed.
- **Clock slips:** cut order above; the video records whatever exists at 3:45 — protect the video hour above all features.

## 11. Testing

Per-subsystem smoke tests as built (Gym answer; explore transcript; node writes visible in Compass; replay counter=0 assertion in the calls ledger; repair on a forced topology swap). Two full dress rehearsals (3:30, 3:55). The `calls` ledger doubles as evidence — a judge asking "show me the logs" sees real llmCalls per call.

## 12. Compliance & honesty notes

Public repo from first commit, continuous commits (new-work receipts; organizer sanctioned early start). Gym branded on-screen as "IVR Gym: synthetic phone trees, so you can watch one change on command" — props are disclosed, not hidden. Real-IVR line chosen among those announcing "this call may be recorded" (mutual consent); noted in README. Agent self-identifies if a human answers the real line. No user PII anywhere in the graph; input-demanding nodes store slot *types* only.
