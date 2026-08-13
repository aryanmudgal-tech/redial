# REDIAL — the steelmanned HoldMap

**Rename + reposition (kills attacks 1, 6, 23, 25).** Drop "HoldMap," drop "Waze," drop every map/navigation visual metaphor. New name: **Redial — muscle memory for phone menus**. New one-liner: **"Every phone agent ever shipped — Google's, Simple AI's, ElevenLabs' own IVR tool — listens to the same menu every single call. Redial is the only one that never listens twice."** The category is no longer "AI that waits on hold" (saturated); it's "the memory layer that makes call-agents obsolete-proof." Prior art is named *by us, first, as evidence*: GetHuman proved demand in 2006 but static cheat codes rot; Google's database shows the menu to a human who still taps; ElevenLabs ships exploration natively. What none of them have: persistent motor memory with self-repair. That reframe converts attacks 24–28 from ambushes into the opening slide.

---

## Architecture changes (each mapped to the attack it kills)

**1. Twilio-native everywhere; no homebrew audio bridge (kills #16, #17, #20 — the three severity-5 build risks).**
The original's "safe" WebRTC fallback was the hardest component. Invert it: the IVR Gym is 4 TwiML apps on real Twilio numbers; the caller is a Twilio outbound call with Media Streams piped to a local orchestrator. DTMF is *real carrier DTMF* via the Twilio API — no synthesized sine pairs, no Goertzel filter, no JSON side-channel to unmask. `<Gather>` receives genuine digits. The ElevenLabs Agents platform is **not** used for the caller (its turn loop fights "skip the LLM on warm start" — attack 20's wall, avoided at hour 0 by decision, not discovery). ElevenLabs is used where it's load-bearing: **Scribe v2 Realtime** (STT on the media stream, with the Aug-3 **entity detection** auto-tagging digits/options in menu prompts — a genuinely apt sponsor feature) and **Eleven v3** voicing the Gym's IVRs. The sponsor story survives; the platform fight doesn't.

**2. Phone number is the key; embeddings do the one job that's honestly theirs (kills #2, mitigates #14, #18).**
Concede the attack by design: the tree is keyed by dialed number, said out loud on stage. Vector similarity is used for the thing string-compare cannot do: **semantic mismatch classification per node**. When the live prompt diverges from the remembered one, cosine similarity decides between "same menu, reworded" (path survives, prompt text updated, confidence holds — shown via scoreDetails: 0.91) and "different menu" (confidence decays, re-explore that branch). That's a real embedding use with no cheaper substitute, and it's demoed live. $graphLookup runs on plain collections — **no Atlas Search index on the replay critical path**, so autoEmbed/index sync lag (#18) architecturally cannot cold-start the demo; the number+text match is the primary path and vector enrichment degrades gracefully. Atlas is hit **once per call** (one read at greeting; writes async), so mid-call cloud latency can't stall a call (#10 partial).

**3. Two warm-start modes (kills #11, #17's timing trap, enables the real-IVR proof).**
**Burst mode** (full one-second DTMF volley) where the switch buffers dial-ahead — demonstrated on the Gym. **Paced replay** (fire each digit at prompt onset, no listening, no LLM) where it doesn't — demonstrated on a *real* IVR. Both skip the LLM; both are categorically warm-start. This is stated on stage, so "dial-ahead doesn't work on real switches" is pre-answered.

**4. One real IVR, on tape, uncut, in the repo (kills #3, #21, #30 — the puppet-show cluster).**
Before the event: record cold + warm calls to one real public DTMF-heavy line (pharmacy refill line or airline — 2h budget, multiple takes allowed off-stage; a single manual-equivalent call to a public support line is not TCPA robocalling). The **uncut recordings ship in the public repo**, referenced in the video: "receipts in the repo." The live Gym is not hidden — it's branded on screen as **"IVR Gym: hostile synthetic phone trees, so you can watch one change on command."** Honesty converts "sharp judge notices the prop" into "the prop is the test harness; the real call is the proof."

**5. The audience breaks the menu (kills #30's kicker and the 'you changed your own prop' Q&A).**
The Gym has a big red **SHUFFLE** button that *randomizes* the tree structure. A judge or audience member presses it. The builder demonstrably cannot have scripted the repair. This is the single strongest move in the steelman: it converts the prop objection into a live falsifiability test.

**6. Not-caching, made inspectable (kills #4, #22).**
Three properties a cache doesn't have, each shown on screen: (a) **partial reuse** — after repair the map is a merge (prefix kept, one branch replaced); a cache invalidates wholesale; (b) **semantic tolerance** — reworded ≠ invalidated (the scoreDetails beat); (c) **lifecycle** — success bumps confidence, mismatch decays it, TTL prunes; schema follows the open agent-memory standard the same-day workshop teaches (confidence/recency/association fields visible in the repo). Q&A answer for "why Mongo?" is rehearsed and honest: "Fifteen nodes fit anywhere. The schema follows the open agent-memory standard so any agent can read it; autoEmbed meant zero embedding pipeline in 24 hours; at scale you want search + graph + TTL in one engine." Fifteen seconds, no bluster.

**7. Impact reframed from convenience to access (mitigates #7, #27).**
Drop "compounds like Waze" entirely (it hands Google's database to the judge — #25). Replace with a demonstrated n=2: a second client account reads the same shared map on screen. And add the honest wedge: **the map is language-independent motor memory**. Exploration needed English comprehension once; replay needs none. One beat where the agent narrates in **Hindi** while pressing through an English tree — "my mother doesn't speak IVR English; her agent doesn't need to." Ties to the builder's bilingual identity, is cheap to build, is nothing like dots, and turns "minutes saved" into "access for people the phone tree locks out" — the callers stuck on benefits and pharmacy lines.

**8. dots-distance (mitigates #6, #23 — partial concession).**
No "navigation," no "shortest path," no map-styled graph. Primary visual: a **giant phone keypad** whose keys flash as real digits fire, plus a top-down decision-tree styled like an org chart labeled "remembered sequence." If asked: "dots stored places for humans to walk to; Redial stores actions the machine executes — memory as motor policy." Residual: the whisper network is unkillable; conceded below.

---

## The 3-minute live demo, beat by beat (kills #5, #8, #12, #13, #15)

The fatal arithmetic (3:02 + 0:14 + repair > 3:00) is solved by **cutting the live cold call entirely and inverting the order** — pre-seeding is not cheating, it's the thesis: *memory persists across sessions* is literally "no cold start."

- **0:00–0:15 — Setup.** "This morning I made five calls. This map is what my agent remembers. It has not heard these menus since." Tree on screen, real numbers, timestamps.
- **0:15–0:45 — Beat 1: warm call, live.** Dial Gym IVR #2. Greeting starts → one Atlas read → **burst**: keypad flashes ta-ta-ta-tap, tones on the PA are rendered client-side from the real sendDigits events (visual-first: if audio routing dies, the demo still reads — #9). Human answers ~0:14 on the stopwatch, which starts **at greeting, not at dial** (kills dead-air timestamping — #15). Corner inset: this morning's cold call at 8x, frozen at 3:07. "Zero LLM calls just happened. The graph *is* the policy."
- **0:45–1:00 — Beat 2 setup.** "Menus change. That's why GetHuman's cheat codes rotted for twenty years. [Judge's name] — press this." **Judge presses SHUFFLE.** Tree randomizes on screen.
- **1:00–2:00 — Beat 3: live repair.** Redial. Burst fires the old prefix; at level 2 the live transcript diverges. scoreDetails shows 0.31 similarity → confidence decays on screen → agent flips to explore **on that one branch only** (Gym trees are 3 levels deep — repair is 2 prompts, ~25 seconds, rehearsed), re-learns it, reaches the human. Graph shows the merge: old prefix kept, one branch replaced. "A cache invalidates. Memory heals."
- **2:00–2:25 — Beat 4: proof of healing.** Redial once more: full-speed burst through the tree *the judge* created. Stopwatch: ~0:12. This is the applause line — two fast calls sandwiching one repair, energy in the final minute where the audience vote lives (#13).
- **2:25–2:50 — Beat 5: reality + access.** Ten seconds of the real-IVR warm recording (paced replay, real company audio): "same pipeline, real switch, receipts in the repo." Then the Hindi narration beat, five seconds.
- **2:50–3:00 — Close.** "Google shows you the menu. Simple AI listens every time. Redial never listens twice."

Total live calls: three, all short, all against Twilio-to-Twilio legs (2–4s predictable connect). Stateful-retry risk (#15) is bounded: if call 1 hangs, kill it and redial — the map is unchanged by a failed call, so state still matches the story.

## The 60-second R1 video (kills #5, #19, mitigates #1)

- **0:00–0:08 — Cold open on the burst.** No hold music, no "calling your bank is painful" — the first frame is a call already ringing, greeting begins, keypad erupts, human at 0:14. Caption: **"This agent has called here before. It remembers."** A tired judge's first pattern-match is now "what just happened," not "hold-time agent #31."
- **0:08–0:20** — "Yesterday, cold, this took 3:07." Four seconds of the cold call, sped up, framed as *receipts, not proof*: "uncut recordings in the repo."
- **0:20–0:35** — One graphic: cold = LLM-per-node; warm = one MongoDB read, zero LLM calls, pure DTMF. "The graph isn't context. It's the policy."
- **0:35–0:50** — Shuffle button pressed, mismatch, decay, one-branch repair, next call fast again.
- **0:50–1:00** — Real-IVR snippet + the closing line + repo link.

## Scope cuts (explicit, in cut order)

1. **Cut first:** Atlas Stream Processing $sessionWindow post-call consolidation (nice workshop-vocabulary stretch via the already-wired atlas-streams MCP; decorative if rushed).
2. **Cut second:** Hindi narration beat.
3. **Cut third:** Gym trees 4 → 2; second-client shared-map view.
4. **Cut fourth:** the real-IVR recording (painful — it's the anti-puppet proof — but survivable with the honesty framing).
5. **Never cut:** repair mode. It is the thesis. If repair slips, everything above it goes first, because without repair this *is* a lookup table and attack #4 wins.

**Build budget (~24h):** 3h Twilio plumbing (builder's home turf) · 3h IVR Gym + shuffle · 4h memory layer (agent-memory-standard schema, autoEmbed, $graphLookup, confidence ops) · 3h explore mode (Scribe + entity detection + LLM classify) · 3h repair · 3h UI (keypad/tree/stopwatch via change stream → websocket) · 2h real-IVR session · 2h video · 1h rehearsal.

## Fallbacks

- **Network dies on stage (#10):** iPhone hotspot first; then a disclosed, pre-cued recording of the identical flow from that morning ("pier wifi is down — this is today's take, uncut"). Atlas is touched once per call, connection pre-warmed at walk-up.
- **Audio routing dies (#9):** demo is visual-first by design; keypad flashes and stopwatch carry it silent. Soundcheck at setup; output device locked before walk-up.
- **Repair misclassifies live (#12):** the Gym's shuffle randomizes among *pre-tested* tree topologies (random to the builder in the moment, all within rehearsed prompt vocabulary) — genuine unpredictability, bounded failure surface.
- **autoEmbed lag (#18):** number+text primary match; $graphLookup needs no search index; vector layer is enrichment that degrades, never gates.

## Conceded residual risks

1. **R1 category fatigue:** even with the cold open, some fraction of async judges will file it as "phone agent, seen it." The reframe reduces, cannot eliminate.
2. **The dots whisper:** anyone who remembers the prior win may still read "voice + graph + MongoDB, again." Structural rhyme is real; only the execution distance answers it.
3. **Impact ceiling:** access framing helps, but this remains minutes-and-dignity, not lives; the 20% Impact line will score mid at best.
4. **Solo 24h scope:** the plan is honest but full; one bad subsystem evening forces cuts 3–4.

---

## Survivability score: 7/10

The steelmanned Redial fixes what was actually fatal — the 5-minute demo in a 3-minute slot, the homebrew audio bridge masquerading as a fallback, the fake-DTMF unmasking, and the puppet-show circularity — by inverting the demo order (pre-seeded map *is* the theme), going Twilio-native so the telephony is real even when the companies aren't, letting a judge randomize the menu so the self-repair beat is falsifiable live, and shipping one uncut real-IVR recording as the reality anchor. Its remaining exposure is exactly the part no design change reaches: a fatigued async judge pattern-matching "phone agent" in the first ten seconds despite the cold open, a 35%-weight Creativity line that prior art (Google, Simple AI, Infinitus, ElevenLabs' own tool) structurally caps at "clever architecture in a crowded category," and a soft Impact score. But the R2 demo is now genuinely the best-mechanics show at the event — two fast calls sandwiching an audience-triggered live repair is built for a builders'-party vote — and the build sits squarely in a voice-pipeline specialist's lane with clean cut lines. If it survives R1 (the real coin flip, maybe 55–65%), it is a favorite in the room; blended, that's a 7: more likely than not to make top-6, and the strongest live-vote position in the field once there.