/**
 * LAPTOP-only: verify Scribe v2 Realtime STT in isolation — no Twilio, no call.
 * Uses macOS `say` + `afconvert` to synthesize a menu prompt, streams it to
 * Scribe in real-time-ish chunks, prints what comes back.
 * Run BEFORE the first real call: 30 seconds here pinpoints STT-vs-telephony.
 *   npm run smoke:scribe
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { openScribeSession, Stabilizer } = await import("../src/stt/scribe.js");

const PHRASE =
  "Thanks for calling Bayline Pharmacy. Press 1 for refills. Press 3 to speak with a pharmacist.";

const aiff = join(tmpdir(), "redial-stt-test.aiff");
const wav = join(tmpdir(), "redial-stt-test.wav");
execFileSync("say", ["-o", aiff, PHRASE]);
execFileSync("afconvert", ["-f", "WAVE", "-d", "LEI16@16000", "-c", "1", aiff, wav]);
const pcm = readFileSync(wav).subarray(44); // skip WAV header

const session = openScribeSession();
let received = "";
const stab = new Stabilizer(1500); // the production merge logic, verbatim
stab.on("stable", (t: string) => {
  received = `${received} ${t}`.trim();
  process.stdout.write(`\r[scribe] ${received.slice(0, 110)}`);
});
session.on("text", (t: string) => stab.feed(t));
session.on("error", (e: Error) => console.error("\n[scribe] WS error:", e.message));

// stream in 100ms chunks (3200 bytes @ 16kHz 16-bit mono)
const CHUNK = 3200;
for (let i = 0; i < pcm.length; i += CHUNK) {
  session.sendPcm16k(pcm.subarray(i, i + CHUNK));
  await new Promise((r) => setTimeout(r, 95));
}
await new Promise((r) => setTimeout(r, 2500));
session.close();

const ok = /pharmacy|refills|pharmacist/i.test(received);
console.log(`\n\nsmoke-scribe: ${ok ? "GREEN — Scribe hears the menu" : "FAIL — no usable transcript (check key / SCRIBE_WS_URL; see docs/RUNBOOK.md §6)"}`);
process.exit(ok ? 0 : 1);
