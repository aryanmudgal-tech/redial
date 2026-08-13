/**
 * Pre-generate ElevenLabs voices for every Gym prompt -> ui/audio/<hash>.mp3.
 * The UI plays them on transcript events (keyed by the same text hash), so the
 * sim demo is AUDIBLE: the IVR speaks with ElevenLabs voices. Cached on disk —
 * safe to re-run; only missing files are generated.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GYM_POOLS } from "../src/gym/pools.js";
import { config } from "../src/config.js";

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "ui", "audio");

// same tiny hash as the UI (djb2, hex)
export function textHash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(16);
}

async function pickVoices(): Promise<{ menu: string; human: string }> {
  const res = await fetch("https://api.elevenlabs.io/v1/voices", {
    headers: { "xi-api-key": config.elevenLabsApiKey },
  });
  if (!res.ok) throw new Error(`voices list ${res.status}`);
  const { voices } = (await res.json()) as { voices: { voice_id: string; name: string }[] };
  if (!voices?.length) throw new Error("no voices on this account");
  // deterministic: first voice for menus, a different one for humans
  const menu = voices[0].voice_id;
  const human = (voices.find((v) => v.voice_id !== menu) ?? voices[0]).voice_id;
  console.log(`[voices] menu=${voices[0].name} human=${voices.find((v) => v.voice_id === human)?.name}`);
  return { menu, human };
}

async function tts(voiceId: string, text: string, langHint?: string): Promise<Buffer> {
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": config.elevenLabsApiKey, "content-type": "application/json" },
    body: JSON.stringify({
      text,
      model_id: "eleven_multilingual_v2", // stable + handles the Hindi branch
      ...(langHint ? {} : {}),
    }),
  });
  if (!res.ok) throw new Error(`tts ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return Buffer.from(await res.arrayBuffer());
}

async function main() {
  if (!config.elevenLabsApiKey) throw new Error("ELEVENLABS_API_KEY missing");
  fs.mkdirSync(OUT, { recursive: true });
  const { menu, human } = await pickVoices();

  // unique prompts across all pools; humans get the second voice
  const jobs = new Map<string, { text: string; voice: string }>();
  for (const pool of Object.values(GYM_POOLS)) {
    for (const node of Object.values(pool)) {
      const h = textHash(node.say);
      if (!jobs.has(h)) jobs.set(h, { text: node.say, voice: node.terminal === "human" ? human : menu });
    }
  }
  let made = 0, cached = 0;
  for (const [h, job] of jobs) {
    const file = path.join(OUT, `${h}.mp3`);
    if (fs.existsSync(file)) { cached++; continue; }
    process.stdout.write(`[tts] ${job.text.slice(0, 46)}... `);
    fs.writeFileSync(file, await tts(job.voice, job.text));
    console.log("ok");
    made++;
  }
  console.log(`[gen-voices] done: ${made} generated, ${cached} cached -> ui/audio/`);
}

main().catch((err) => { console.error("[gen-voices] FAILED:", err.message); process.exit(1); });
