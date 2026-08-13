# RUNBOOK — laptop bring-up (start here)

Everything below runs on the MacBook. The repo's core loop is already verified
end-to-end in CI-style smokes (`npm run smoke:e2e` — explore → replay(0 LLM) →
SHUFFLE → repair → replay(0 LLM), all green, including with the live Anthropic
API). What's left to prove on the laptop is the REAL phone leg: Twilio + tunnel
+ Scribe audio.

## 0. Pull + install (2 min)

```bash
git checkout claude/codebase-onboarding-context-r2nyg3 && git pull
npm install
cp .env.example .env
```

Fill `.env`:

| var | value |
|---|---|
| `MONGODB_URI` | the Atlas SRV string WITH password (`mongodb+srv://aryanmudgal4493_db_user:<pw>@cluster0.elzbgj.mongodb.net/?appName=Cluster0`) |
| `MONGODB_DB` | `redial` |
| `LOCAL_MODE` / `SIM_MODE` / `MOCK_LLM` | `0` / `0` / `0` |
| `ANTHROPIC_API_KEY`, `ELEVENLABS_API_KEY` | your keys |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` | from console.twilio.com (upgraded account) |
| `GYM_NUMBER` | the number you buy for the Gym IVR |
| `CALLER_NUMBER` | the second number (the agent dials FROM it) |
| `PUBLIC_BASE_URL` | your tunnel HTTPS URL (step 2) |

Then create Atlas collections + indexes (**do this first — the autoEmbed vector
index syncs in the background while you do everything else; replay never waits
on it**):

```bash
npm run setup
```

Expected: `standard indexes ok`, `vector search index 'nodes_prompt_vec'
creation requested`, `gym pools A–D seeded; active=A`.
⚠️ If connect fails: Atlas → Network Access → add current IP (or 0.0.0.0/0 for
the day; remove after).

## 1. Twilio (10 min, do in parallel with anything)

1. Upgrade the account (~$20) — trial accounts can't call arbitrary numbers.
2. Buy **2 voice numbers**: one Gym, one Caller. Put in `.env`.
3. Gym number → Voice Configuration → "A call comes in" →
   **Webhook, `{PUBLIC_BASE_URL}/gym/voice`, HTTP POST**. (Caller number needs
   no webhook — it only originates.)

## 2. Tunnel

```bash
ngrok http 3000          # or: cloudflared tunnel --url http://localhost:3000
```

Copy the `https://…` URL into `.env` `PUBLIC_BASE_URL` (no trailing slash) AND
into the Gym number's webhook (step 1.3). Restart the server after changing .env.

## 3. Run + gates (in order, from the design doc §9)

```bash
npm start          # serves UI at http://localhost:3000, webhooks, media WS
```

- **GATE 1 — the Gym answers.** Call `GYM_NUMBER` from your iPhone. You should
  hear pool A: "Thanks for calling Bayline Pharmacy…". Press 3 then 1 → "Pharmacy,
  this is Dana." If yes: Twilio + tunnel + DB all work.
- **GATE 2 — cold explore.** Open `http://localhost:3000`, then:
  ```bash
  npm run smoke:call -- --mode explore
  ```
  Watch: keypad flashes, tree grows, counter counts LLM calls, path saved.
- **GATE 3 — warm replay, 0 LLM.**
  ```bash
  npm run smoke:call -- --mode replay
  ```
  Counter shows **0** green; human in ~15–25s; ledger `calls` doc proves it.
- **GATE 4 — SHUFFLE + repair, twice in a row.** Click ⚡SHUFFLE in the UI, then
  replay again (button "CALL (auto)" or smoke:call). Watch divergence → decay →
  branch re-explore → merge. Then replay once more: 0 LLM through the healed
  graph. Repeat the whole cycle a second time (different random pool) before
  calling it rehearsed.
- **Second-agent beat:** press "AGENT B" (or a second browser profile) — a
  fresh session replays the shared graph with 0 LLM calls on its first try.

## 4. Real-IVR receipts (as soon as GATE 1 passes — highest-value 15 min)

1. Pick a public 1-800 that **announces "this call may be recorded"** (pharmacy
   refill line / airline flight status). Mutual consent, noted in README.
2. Record the laptop audio (QuickTime screen-record with mic on speaker, or
   Voice Memos next to speaker). **Uncut takes.**
3. Cold: `curl -s localhost:3000/api/call -H 'content-type: application/json' -d '{"tree":"+1800XXXXXXX","goal":"refill status","mode":"explore","sync":true}'`
4. Warm (same command, `"mode":"replay"`): the burst, the counter at 0.
5. Save both recordings to `docs/receipts/` (`cold-<line>.m4a`, `warm-<line>.m4a`), commit, push.
6. If a human answers, the agent's job is done (that's the goal); identify
   yourself and end politely.

## 5. Fallbacks (rehearse once)

- **SIM mode** (no Twilio/no audio, honest "SIMULATED LEG" badge on screen):
  `SIM_MODE=1 npm start` → everything else identical. This is the
  network-death stage insurance.
- **LOCAL mode** (no Atlas): `bash scripts/local-mongod.sh` (needs
  `brew install mongodb-community`, or set `MONGOD_BIN`), then `LOCAL_MODE=1
  npm run setup && LOCAL_MODE=1 SIM_MODE=1 npm start`. Change streams still
  live; vector scoring falls back to text (disclosed — it's the design).
- **Panic keybinds** (disclose if used): `r` = force next tripwire to diverge
  (fires a REAL repair), `n` = place next call.
- Reset to pristine demo state anytime: `npm run seed:demo`.

## 6. Troubleshooting

| symptom | fix |
|---|---|
| Twilio error 11200 on gym number | webhook URL stale — update to current tunnel URL |
| call connects, no transcripts | `PUBLIC_BASE_URL` must be the **https** tunnel URL (media stream derives `wss://` from it); restart server after edit |
| Scribe 4xx in logs | key wrong, or model id moved — override endpoint with `SCRIBE_WS_URL=` in `.env` (see ElevenLabs docs `/docs/eleven-agents/`) |
| `setup` vector index warning | fine — replay never gates on vectors; text tripwire carries it |
| Atlas connect fails at venue | hotspot IP not allowlisted → Network Access → add current IP |
| replay too fast to see | `BURST_GAP_MS=900 npm start` (default 700) |
| transcripts cut mid-menu | `TRANSCRIPT_TIMEOUT_MS=35000`, and check hotspot latency |

## 7. Post-event teardown (do not skip)

- Pause/terminate the M10 cluster (bills hourly); or downgrade.
- Atlas → service-account API access list: remove `172.58.112.0/20`.
- Rotate the Anthropic + ElevenLabs keys that were pasted into chat today.
- Remove `0.0.0.0/0` from Network Access if added.
