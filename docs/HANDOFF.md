# HANDOFF — Redial @ MongoDB Persistent Context Sprint

> Full context for any agent joining this project. Written 2026-08-13 ~10:15 AM PDT, ~6 net build hours before submission. **The concept is LOCKED: build Redial.** Do not relitigate the pick.

## 1. The event

- **"Persistent Context Sprint Hackathon"** (Cerebral Valley × MongoDB), TODAY Aug 13 2026, Pier 48 SF, inside **MongoDB .local BuildFest**.
- **Theme (mandatory): "No Cold Start"** — MongoDB-held state/memory/checkpoints must **change what the system does next, not just fill the prompt**. Basic RAG apps are explicitly **banned**. Also banned: Streamlit, dashboard-as-main-feature, mental-health/education/nutrition chatbots, personality analyzers, image analyzers, job screeners, sports.
- **Schedule (organizer confirmed early start was allowed):** check-in 1:00 PM, submissions ~5:00 PM (guide said 5:00; research found a 1–6 PM hack block — trust on-site word). Submission = public repo + **1-minute demo video**. First-round judging is **async** on video+repo.
- **Judging R1 weights:** Creativity & Originality **35%**, Demo **30%**, Impact **20%**, remainder ~15% treated as theme fidelity / meaningful MongoDB usage.
- **R2:** top 6 demo live ~3 min + Q&A; **winner by live audience vote** at a party (Loud Luxury after). Research found prizes: $15K cash + a year of Cursor Ultra (unverified). **ElevenLabs side prize**: 3 months Scale tier per member.
- **Rules that bite:** repo public; demo must clearly show what was built during the event; new work only — must be clearly distinct from the builder's prior project (see §2).
- **Event intel (gold):** a **"Designing Memory for AI Agents" workshop runs same day** — judges will be fresh on: memory types, retrieval = vector+metadata+recency, lifecycle create/update/prune. Speak that vocabulary. A **major MongoDB MCP Server announcement + Voyage retrieval announcements happen ON STAGE at 4:15 PM** mid-hack. **Rivian's voice assistant is the main-stage case study.** MongoDB's CPO blog (June 9 2026) brags that **ElevenLabs runs its agents' long-term memory on Atlas Search + Vector Search** — cite it.

## 2. The builder

- **Aryan Mudgal, solo** + Claude Code doing heavy lifting. Bilingual **Hindi/English** (can demo in both). Strengths: voice agents (ElevenLabs), low-latency pipelines, web dev; Swift OK.
- **Prior win: "dots" (LA Hacks)** — voice RAG over venue-uploaded floor plans helping blind users navigate indoors + 3D-printed braille maps. **Redial must stay visibly distinct from dots.** Rehearsed line: *"dots stored places for a human to walk to; Redial stores actions the machine executes."*
- Hardware: MacBook M2, iPhone 13, AirPods, **Mentra Live glasses (camera+speaker, NO display) — PROP ONLY, zero code today** (`@mentra/sdk` exists on npm v2.1.29 if ever needed).
- The builder's decision filters (use them in any future debate): **(1) wave test** — does AI adoption shrink/ignore/grow the problem; **(2) day-1 floor** — value with zero accumulated memory; **(3) founder conviction**.

## 3. Infrastructure already wired (verified working)

- **MongoDB Atlas**: project "aryanmudgal4493@gmail.com's Sandbox Project" (id `6a7cd7975f02c998b5844bb2`), cluster **Cluster0** — M10 dedicated, AWS US_WEST_1, MongoDB 8.0.29, SRV `cluster0.elzbgj.mongodb.net`. ⚠️ M10 bills hourly — pause/drop after the event. ⚠️ Service-account API access list contains `172.58.112.0/20` (T-Mobile CGNAT range, added because hotspot IP rotates) — **remove after the event**.
- **MongoDB MCP server**: registered user-scope as `mongodb`, via wrapper `~/.local/bin/mongodb-mcp-server` (sources `~/.mcp-env`, prepends Homebrew node@24 — system node 20.15.1 is below the server's engines floor; the plugin's own `plugin:mongodb:mongodb` entry always shows "Failed to connect", ignore it). Atlas service-account creds in `~/.mcp-env` (mode 600).
- **ElevenLabs**: Creator-tier month (~131k credits ≈ ~275 agent-min). Current models (Aug 2026): TTS `eleven_flash_v2_5` (~75ms, 0.5 cr/char) and Eleven v3 GA (`turbo` models DEPRECATED); STT Scribe v2 / Scribe v2 Realtime (~150ms, entity detection; `scribe_v1` REMOVED). Product renamed "ElevenAgents"; docs under `/docs/eleven-agents/`.
- **MongoDB plugin** (skills: schema-design, query-optimizer, natural-language-querying, connection, search-and-ai) installed.
- **Not yet set up:** Twilio account (hour-0 task, needs ~$20 upgrade — trial accounts can't call arbitrary real numbers), tunnel (ngrok/cloudflared) for Twilio webhooks, git repo (init at build start; commit continuously — timestamps are new-work receipts).

## 4. Sponsor-stack facts the build leans on (researched + synthesized, Aug 2026)

Full brief with sources: `docs/research/2026-08-12-sponsor-research.md`.

- **autoEmbed** (Atlas public preview, works on M0/M10): server-side Voyage embeddings on insert AND on `$vectorSearch` query — **zero embedding pipeline**. Note: index needs declared paths.
- **$rankFusion hybrid search GA with `scoreDetails`** — explainable recall; we surface similarity scores as provenance.
- **Native $rerank stage** (preview) — optional garnish, not on critical path.
- **Change streams** (stable; fan out over our own WebSocket — Atlas App Services/Data API are DEAD since Sept 2025, don't follow old tutorials). Database Triggers survive.
- **Atlas Stream Processing** ($sessionWindow, $vectorSearch-in-stream GA July 14 2026, $https sink) — **CUT from build**, mention as "productionizes to" in README.
- **TTL indexes** (decay), **$graphLookup** (traversal), time-series (not used).
- "Memory engineering" is MongoDB's campaign word; there's an **open agent-memory standard with LangChain** — our edge/node docs carry confidence/recency/provenance to match its shape.

## 5. How we got here (so you don't re-walk it)

Ideation panel (18 ideas) → sponsor research (129 findings) → grounded hunt (24 ideas) → shortlist (HoldMap/Redial, Heard, TellOnce, Baton, KAHANI) → adversarial gauntlets (30 attacks each) on **Redial** and **mother tongue** (interpreter with relationship memory — the builder's original heart pick) → user stress-tested Redial ("dying problem", "A2A is pointless") → those attacks produced the winning reframe (**"Plaid for phone lines"**) → user proposed an ambient life-memory agent on Mentra glasses → full gauntlet (31 attacks) killed it on 6-hour feasibility ("~11 integrations in 315 minutes", "Limitless-clone misfile", "cron job wearing the theme") → **final verdict: Redial 8.1 / mother tongue 6.45 / ambient 5.7**.

Key docs: `docs/research/2026-08-13-final-verdict.md` (decision memo + risk list + steal list), `2026-08-12-steelman-redial.md` (demo beats, fallbacks), `2026-08-12-steelman-mother-tongue.md`, `2026-08-13-steelman-ambient.md` (its demo-engineering doctrine transfers: cold-open video grammar, panic keybind, change-stream live UI, honest labeling), `2026-08-12-verdict.md` (first head-to-head).

**Why the losers lost (one line each):** mother tongue — memory-injected translation is prompt-filling adjacent (RAG-ban tail risk) + live bilingual ASR variance on stage + Google Meet prior-art shadow. Ambient — unbuildable in 6h, silent R1 misfile as a Limitless clone. MNEMO (pet whose brain is the DB) — no use case (user's own kill). Others: see research docs.

## 6. THE LOCKED CONCEPT — Redial

**One-liner:** *"Google shows you the menu. Simple AI listens every time. Redial never listens twice."* Frame: **"Plaid for phone lines"** — the learned, shared, self-healing adapter layer that turns any phone line into an API. The MongoDB graph IS the learned schema.

**Mechanism (three modes):**
- **Explore (cold):** dial → Scribe transcribes each menu → Claude picks the branch for the goal (**every LLM call counted by real instrumentation**) → presses digit → writes each node to MongoDB *during* the call. A menu announces ALL its children, so one descent maps every level it passes.
- **Replay (warm):** one Atlas read at greeting → fire stored action sequence (~1s DTMF burst / paced) → **0 LLM calls**, human in ~20s vs ~3min. Scribe runs only as a divergence tripwire (vector similarity vs remembered promptText). **The graph doesn't fill a prompt; it replaces the model.** Counter beat: **14 → 0**.
- **Repair (the thesis):** similarity classifies "reworded same menu" (confidence holds, shown via scoreDetails ~0.91) vs "different menu" (~0.31 → confidence decays **on that branch only** → re-explore just that branch → merge; prefix kept). *"A cache invalidates. Memory heals."* Stale edges decay via TTL. **Repair is NEVER cut — without it this is a lookup table.**

**Edges are typed `dtmf | utterance`** — conversational IVRs and "say 'representative'" live in the same graph (answers the "phone trees are dying" objection: the keypad dies, stateless re-negotiation doesn't).

**Sharing:** graph keyed by phone number, not user — it stores the *map* (public facts), never call contents; input-demanding nodes store the slot type, never values. Tier-1 today: shared Atlas cluster + **second-agent beat** (different session/voice cold-starts on the same graph, bursts through first try). Tier-3 vision (+flourish if hours run clean): expose the graph as an **MCP server** (`get_path`, `report_observation`) — any agent can mount the world's phone-tree memory; ElevenLabs Agents natively consume MCP; MongoDB announces MCP on stage at 4:15. Anti-poisoning = the same memory lifecycle: provenance per edge, low confidence until independently confirmed, every replay is a live verification, unconfirmed knowledge decays.

**Grafts (locked in):** Hindi IVR branch + Hindi narration beat (*"my mother doesn't speak IVR English; her agent doesn't need to"*); live-taught utterance edge ("this tree wants you to say 'representative'"); judge-pressed **SHUFFLE** (Gym trees are DB-driven; shuffle writes a new pre-tested topology — the judge breaks the world, agent heals it live); provenance cards, not raw JSON; **LLM-calls counter** on screen; cold-open video grammar.

**Demo scripts, risks, fallbacks, hour-by-hour: see `docs/superpowers/specs/2026-08-13-redial-design.md` (the design doc — the single source of truth for the build).**

## 7. Non-negotiables (from the verdict, ranked)

1. The 60-second video IS the tournament — storyboard first, build to its beats, shoot ~3:45 with a 4:05 retake. Cold-open on the counter+graph, never on "calling is painful".
2. Real-IVR receipts (uncut cold+warm recordings vs a real public 1-800 line that announces "this call may be recorded") — record BEFORE leaving for the venue, ship in repo.
3. Freeze the graph schema in hour 1; never touch it after.
4. SHUFFLE randomness is bounded: pre-tested topology pool, all rehearsed; panic keybind exists, disclosed if used.
5. Counter is real instrumentation from first commit.
6. Build the deterministic Gym IVR before any ElevenLabs-Agents surface; replay path needs zero LLM by design.
7. Stage survives network death: hotspot primary; `LOCAL_MODE` single-node replica fallback (change streams work locally); disclosed same-day recording as final fallback.
8. Keep vectors OFF the replay gating path — number+text match carries the call; vector layer enriches and degrades gracefully.
