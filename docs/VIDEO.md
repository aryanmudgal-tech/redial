# Demo scripts (shoot 3:45 PM, retake slot 4:05)

## 60-second video (R1 — this IS the tournament)

Screen-record the stage UI at 1600×900; iPhone films you only for the SHUFFLE
press. Captions burned in, big. Cold-open on the counter — never on "calling is
painful."

| time | shot | caption |
|---|---|---|
| 0:00–0:08 | MID-CALL: keypad erupting in a burst, stopwatch running, human at ~0:14 | **"This call used 0 LLM calls. This agent has called here before."** |
| 0:08–0:20 | rewind: this morning's cold call sped up 4× — counter climbing, tree growing | "Call #1 explored: N LLM calls, minutes. Uncut takes in the repo." |
| 0:20–0:35 | one still graphic (two columns) | "Cold: an LLM per menu. Warm: **one MongoDB read**. The graph isn't context — it's the policy. Plaid for phone lines." |
| 0:35–0:50 | finger presses ⚡SHUFFLE on camera → red DIVERGENCE, score, limb greys, re-explore just that branch, next call fast | "The menu changed. Confidence decayed on that branch **only**. A cache invalidates — memory heals." |
| 0:50–1:00 | 5s of real-IVR warm recording + Hindi menu beat + repo | "My mother doesn't speak IVR English; her agent doesn't need to. — github.com/aryanmudgal-tech/mongo-priv" |

Shot checklist before recording: `npm run seed:demo` → one explore → one replay
(leave this on screen as the opener) → screen-record the SHUFFLE sequence live.

## 3-minute live (R2)

- 0:00–0:15 — map on screen: "I made calls this morning; it hasn't heard these menus since."
- 0:15–0:45 — live warm call (real leg if network holds, SIM badge disclosed if not): burst, human ~0:15; corner note: cold call took minutes. "Zero LLM calls just happened — the ledger in MongoDB is the counter."
- 0:45–1:00 — "**[Judge], press this.**" → SHUFFLE (bounded pool, I can't know which lands).
- 1:00–2:00 — live repair: burst fires the old prefix, diverges, score on screen, decay toast, branch re-explore (~25s), human reached, tree shows stale limb greyed + healed branch.
- 2:00–2:25 — immediate re-call: ~0:12 through the judge's own tree. (applause line)
- 2:25–2:50 — AGENT B button: a different session cold-starts on the shared graph, replays first try. + ten seconds of the real-IVR warm receipt. + Hindi narration beat.
- 2:50–3:00 — "Google shows you the menu. Simple AI listens every time. **Redial never listens twice.**"

## Q&A cards

- **Why MongoDB?** One engine holds the whole memory lifecycle: graph docs +
  TTL decay + change streams + vector search with autoEmbed (zero embedding
  pipeline in a 6-hour build). The workshop vocabulary — create/update/prune,
  vector+metadata+recency — is literally the schema.
- **Isn't this a cache?** A cache invalidates and re-fetches everything.
  Redial classifies *how* the world changed (reworded vs restructured),
  decays only the broken limb, repairs it mid-call, and keeps the prefix.
  Plus semantic tolerance and per-edge provenance. When the world changes it
  gets *careful*, not blank.
- **dots?** "dots stored places for a human to walk to; Redial stores actions
  the machine executes."
- **IVRs are dying.** Edges are typed `dtmf | utterance` — the keypad dies,
  stateless re-negotiation doesn't. Every conversational IVR still makes every
  caller re-explain; the map is still worth remembering. Plaid for phone lines.
- **Privacy?** The graph stores the map, never call contents; input-demanding
  nodes store slot *types*, not values. Keyed by phone number, not user.
- **Poisoning (shared graph)?** Same lifecycle: per-edge provenance, low
  confidence until independently confirmed, every replay is a live
  verification, unconfirmed knowledge TTLs out.
