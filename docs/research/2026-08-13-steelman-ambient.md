# STEELMAN: THE LOOP-CLOSER (surviving version of the Ambient Life-Memory Agent)

## 0. The three concessions that save the concept

The attacks kill three specific claims, and the steelman survives by conceding them *loudly* instead of defending them:

1. **The all-day ambient corpus is dead.** iOS Safari kills `getUserMedia` on screen lock (attack #8), a real corpus is a CIPA violation harvested at the sponsor's event (#14, #30), it arms a minefield of uncontrolled nudges (#11), and it earns zero rubric points (#22). Replace it with **consent-gated capture sessions**: the mic runs only when a session is explicitly started, only enrolled/consenting speakers are on it, and the demo corpus is (a) two staged consenting conversations and (b) live judge injections. This one concession simultaneously defuses the privacy flinch, the CIPA Q&A, the pocket-capture impossibility, and the minefield — and it converts "surveillance wearable" into "consent-native by architecture," which the research brief identifies as *open differentiation* since Meta killed Limitless Consent Mode.

2. **Elapsed time is simulated honestly, on screen.** "Proactive" cannot fit in 180 seconds (#27). So the app has a visible **Demo Clock** — a "⏩ advance 4 hours" control the presenter presses on stage, narrated as exactly what it is. Virtual time drives TTL decay AND the trigger timer. This turns the timing dilemma into a *feature beat*: press the button, watch chatter decay off the feed while the commitment persists and surfaces. Deterministic, honest, and it demonstrates the memory lifecycle in 15 seconds instead of asking judges to wait 3 minutes.

3. **The hero scenario is not medical.** Amlodipine stacks banned-health-adjacency, med-reminder cliché, and the wrong-dosage kill question (#6, #31). The seeded hero loop becomes a stakes-light universal errand: *"you told Priya you'd confirm her birthday cake order at the bakery"* → agent calls the bakery line. Pharmacy stays as one pitch sentence about the north star, with the confidence-gate answer pre-scripted for Q&A.

Plus one architectural move that deletes a whole attack class: **the call runs in-browser via the ElevenLabs WebRTC SDK with CLIENT tools, not Twilio + server webhooks.** No PSTN provisioning tarpit (#19), no ngrok inbound tunnel for `write_outcome` (#18) — the browser client writes the outcome to your server directly over the same connection the UI already uses. Framed on stage exactly once: "this is the call over WebRTC; PSTN is a config field." Twilio becomes a flourish, not a gate.

---

## 1. REVISED SCOPE

**CORE (never cut):**
- Capture page (Chrome/laptop primary, iPhone same-URL) → WS → Scribe v2 Realtime → Mongo. Red "RECORDING — enrolled speakers only" banner + one-tap mute + **capture auto-gates OFF during any TTS/call playback** (5 lines; kills the self-hearing loop, #10).
- `memories` schema exactly as drafted + Vector/Search/TTL indexes created in minute one. Entities come from the **Claude extraction pass** (which exists anyway); Scribe's 10-day-old entity events are a bonus input, not load-bearing (#20).
- Extraction with **three classes and two behaviors**: `commitment/open` (high confidence → proactive nudge), low confidence → **"I think I heard X — confirm?"** card instead of acting, and `closure` utterances ("I already picked it up") that close an open commitment *without a call*. This is the direct answer to "cron job wearing the theme" (#24): two different memory states visibly produce two different behaviors, and confidence gates action — say that sentence on stage.
- Demo Clock module (virtual time drives TTL display + trigger).
- Change-stream watcher → nudge card + flash-TTS voice + Approve tap. **Plus a panic keybind that fires the nudge locally** (#15) — disclosed if used ("skipping the wait").
- WebRTC in-browser call: caller agent with context assembled from a plain Mongo query at call start; counterparty IVR agent; `write_outcome` via client tool → **status open→closed → change stream → UI flips, with Compass showing the raw doc in the same frame** (#3).
- Provenance "Why?" panel: `$rankFusion` scoreDetails + source + timestamp + **a "forget this" delete button** (cheap, devastating in Q&A).
- Seed script + judge-injection badge.

**FLOURISH (only after two clean rehearsals):** scripted single-exception escalation handoff; Twilio PSTN leg; judge-answers-the-call-as-the-pharmacist variant (the ultimate puppet-theater killer, #2/#25 — offer it live only if the stack is stable); Scribe entity chips; Hindi/English bilingual injection.

**CUT (pre-decided, not situational):** Mentra SDK entirely — glasses may sit on the table or face as a *prop with zero code* ("the capture head is a URL; these are one of its bodies"); ASP `$sessionWindow` (mention "productionizes to" in README); voice-approve; `$rerank`; all-day wear narrative; medical hero scenario; native app anything.

---

## 2. SEVERABILITY LADDER, CONCRETE

Single contract: `POST /ingest {text, ts, source, entities?}`. Every rung is the same URL; each gets a 5-minute smoke test at 3:30 PM, results written in the README.

1. **Laptop mic, Chrome** — the rehearsed default; the R1 video records this rung. Zero iOS risk.
2. **AirPods → MacBook** — same page, input device switched in macOS; the "wearable" story for the table demo (AirPods are the mic you already wear).
3. **iPhone 13 Safari, screen-on, Guided Access, on a stand** — the stage prop the judge speaks into; acknowledged constraint: foreground-only, which is *consistent with* session-based consent capture (the limitation is reframed as the policy).
4. **Glasses** — prop only. No rung. If someone asks: "MentraOS `onTranscription` posts to the same `/ingest`; it's an afternoon integration I chose not to gamble the demo on."
Emergency DB rung: `LOCAL_MODE` single-node replica set (change streams work locally) if Atlas is unreachable — loses `$rankFusion` panel, keeps the whole loop.

---

## 3. CONSENT/PRIVACY POSTURE (demo + Q&A)

Visible in every frame: red session banner, mute toggle, per-memory source/timestamp, delete button. Spoken in the demo: "Everyone on this corpus consented — the staged conversation was scripted with a consenting friend, and by speaking to it you're enrolling that utterance." Audio is discarded post-transcription (transcript-only storage — Bee posture, stated). The agent self-identifies on every call: "Hi, I'm an AI assistant calling on behalf of Aryan." Scripted CIPA answer: "California is all-party consent; that's why capture is session-scoped and enrollment-gated by design, not by terms of service — the only shipping consent-mode implementation died in the Meta acquisition, so we treat consent as the differentiator, not the disclaimer." One README section titled "Why this doesn't record strangers."

---

## 4. THE 60-SECOND VIDEO (R1 — the actual gate)

Recorded at 3:45 with a 4:05 retake slot. **Cold-open mid-call** (#1):
- **0:00–0:08** — Agent voice, already on a call: "…calling for Aryan — he promised Priya he'd confirm her cake order for Friday. Can you confirm the pickup?" Caption: **"This call was placed by a database."**
- **0:08–0:22** — Hard rewind, then ONE CONTINUOUS SHOT with a visible wall clock: speak the commitment into the phone → doc appears in the feed *and* in Compass with entities + confidence (#5).
- **0:22–0:32** — Demo Clock pressed on camera: chatter rows visibly decay off, the commitment persists and surfaces; nudge fires with voice. Caption: **"The insert is the trigger — MongoDB change stream. No polling, no prompt-filling."** (#3's killing sentence, said out loud.)
- **0:32–0:46** — Approve → call excerpt where the agent cites the exact remembered detail, split-screen with the provenance panel highlighting that exact doc (#2's mitigation).
- **0:46–0:55** — Compass doc flips `open→closed` in the same frame as the UI loop closing.
- **0:55–1:00** — Card: "Recall wearables search your life. This one closes its loops. Consent-native: enrolled speakers only."

## 5. THE 3-MINUTE LIVE DEMO (R2)

- **0:00–0:15** — "My last project answered questions you asked. This one acts before you ask." (Names the dots ghost, #7.)
- **0:15–0:50** — **Judge injection, deterministic** (#9): judge reads freely from a prompt card ("tell it one errand — a person, a thing, a when") into a handheld mic held close. Within ~3s the memory card appears with entities + confidence + `source: judge-injection` badge. If entities come back empty: "give it one more" — framed as enrollment, retried once. Extractor runs in `DEMO_MODE` (biased to classify requests as commitments). Backstop: a seeded twin commitment already sits in the DB so every later beat proceeds even if the injection fully whiffs.
- **0:50–1:10** — Demo Clock forward: decay live, commitment surfaces, nudge speaks. If dead air: panic keybind, said out loud.
- **1:10–1:25** — The two-behaviors flex: point at a seeded low-confidence memory showing "confirm first" instead of a nudge — "confidence gates action" (#24 answered before it's asked).
- **1:25–2:25** — Approve → in-browser call over speakers (~50s), agent cites the judge's injected details verbatim; IVR raises its one scripted exception → warm-handoff card → tap → resume (flourish; if uncertain, the call completes autonomously).
- **2:25–2:45** — Compass + UI in one frame: `open→closed`. "The write-back is the point — the outcome becomes memory."
- **2:45–3:00** — Provenance tap: scoreDetails, timestamp, judge-injection source, delete button. Close: "They built search over your life. This closes loops."

---

## 6. HOUR-BY-HOUR (5.5 net hours, honest)

| Slot | Work | Gate |
|---|---|---|
| **9:30–10:30** | Schema; Vector+Search+TTL indexes FIRST; autoEmbed test **timeboxed 15 min** → Voyage fallback; laptop-Chrome capture → WS → Scribe → docs landing. | Speak → doc in Atlas. |
| **10:30–11:30** | Claude extraction (commitment/closure/chatter + confidence + two-path behavior); Demo Clock; memory feed w/ decay + consent banner. | "Confirm Priya's cake" → open doc; "already did it" → closes it. |
| **11:30–12:30** | Change stream → nudge card + flash-TTS + Approve; panic keybind; capture-gate-during-playback; seed script. **The full pre-call loop exists before leaving home.** | Inject → clock → nudge. |
| **12:30–1:45** | Transit + check-in + settling (budgeted honestly, #23). Take glasses if offered; **do not open the Mentra console.** Verify Atlas + ElevenLabs reachable on hotspot. | — |
| **1:45–2:45** | ElevenLabs WebRTC: caller agent (context = Mongo find at call start) + bakery IVR agent + `write_outcome` client tool. No Twilio, no ngrok. | Approve → call → doc flips closed. |
| **2:45–3:30** | `$rankFusion` Why? panel; iPhone/AirPods rung smoke tests; delete button; polish nudge copy. | Full loop + provenance, twice. |
| **3:30–4:15** | Rehearsal #1 (3:30), **video take #1 (3:45)**, rehearsal #2, video take #2 (4:05). Flourishes only if both rehearsals clean. | Video in the can by 4:10. |
| **4:15–5:00** | README (consent section, architecture, honest-labeling notes), repo push, submit early. | Submitted. |

**Standing cut order:** escalation → Twilio → `$rankFusion` panel (fall back to raw provenance fields) → second agent (builder voices the bakery live) → *never*: change-stream trigger, write-back, Demo Clock, two-path confidence behavior, consent banner.

---

## 7. SURVIVABILITY SCORE: **6/10**

The steelmanned version is genuinely strong on paper for this specific event: it occupies the one square the research confirms is empty (ambient context → autonomous call → outcome written back), it speaks the workshop's exact vocabulary with real mechanism rather than decoration (change stream causes behavior, confidence gates action, TTL is lifecycle, write-back compounds memory), the concessions convert the four fatal attacks (privacy flinch, pocket-capture impossibility, puppet theater, cron-job-in-a-trenchcoat) into demo beats, and the Demo Clock + panic ladder makes the falsifiability centerpiece deterministic instead of a five-stage lottery. What caps it at 6 rather than 8 is arithmetic and format, not concept: this is still roughly eight integrations across three vendors in 5.5 solo hours with the differentiating half (the call + write-back) scheduled after a mid-day venue relocation, and the gate that matters is a 60-second video where the concept's novelty is a negative-space claim about prior art that a tired judge on video #31 may never process even with the cold-open — meaning the most probable failure mode isn't refutation in Q&A (the steelman wins most Q&A exchanges now) but a quiet misfile at R1 that the builder never gets to argue with; conditional on reaching R2 with the loop working, the score is more like 8, and the plan's job is to buy that conditional with H1–H3 finishing the whole pre-call loop before the builder ever leaves the house.