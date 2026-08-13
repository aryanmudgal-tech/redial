/**
 * ElevenLabs Scribe v2 Realtime — the ears for explore + the tripwire feed
 * for replay. Twilio Media Streams deliver mulaw 8k; Scribe wants PCM16 16k,
 * so we decode + naive-upsample (linear interpolation) before sending.
 *
 * NOTE: verified on the laptop runtime (api.elevenlabs.io is not reachable
 * from the remote build container). Defensive parsing: any message with
 * transcript-ish text fields is accepted across minor protocol revisions.
 */
import WebSocket from "ws";
import { EventEmitter } from "node:events";
import { config } from "../config.js";

// ---- audio shims ----

const MULAW_BIAS = 0x84;

function mulawByteToPcm(mu: number): number {
  mu = ~mu & 0xff;
  const sign = mu & 0x80;
  const exponent = (mu >> 4) & 0x07;
  const mantissa = mu & 0x0f;
  let sample = ((mantissa << 3) + MULAW_BIAS) << exponent;
  sample -= MULAW_BIAS;
  return sign ? -sample : sample;
}

/** mulaw 8kHz buffer -> PCM16LE 16kHz buffer (linear-interp upsample) */
export function mulaw8kToPcm16k(mulaw: Buffer): Buffer {
  const n = mulaw.length;
  const out = Buffer.alloc(n * 2 * 2); // 2x samples, 2 bytes each
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const cur = mulawByteToPcm(mulaw[i]);
    const mid = (prev + cur) >> 1;
    out.writeInt16LE(mid, i * 4);
    out.writeInt16LE(cur, i * 4 + 2);
    prev = cur;
  }
  return out;
}

// ---- Scribe session ----

export interface ScribeSession extends EventEmitter {
  sendAudio(mulaw8k: Buffer): void;
  /** feed PCM16LE 16kHz mono directly (tests / non-Twilio sources) */
  sendPcm16k(pcm: Buffer): void;
  close(): void;
}

const SCRIBE_URL =
  process.env.SCRIBE_WS_URL ??
  "wss://api.elevenlabs.io/v1/speech-to-text/realtime?model_id=scribe_v2_realtime";

/** Emits "text" (string fragments, partial or final) and "error"/"closed". */
export function openScribeSession(): ScribeSession {
  const em = new EventEmitter() as ScribeSession;
  if (!config.elevenLabsApiKey) {
    // No key: degrade to silence; explore will time out with a clear ledger event.
    console.warn("[scribe] ELEVENLABS_API_KEY missing — STT disabled");
    em.sendAudio = () => {};
    em.sendPcm16k = () => {};
    em.close = () => {};
    return em;
  }
  const ws = new WebSocket(SCRIBE_URL, {
    headers: { "xi-api-key": config.elevenLabsApiKey },
  });
  let open = false;
  const backlog: Buffer[] = [];

  ws.on("open", () => {
    open = true;
    for (const b of backlog.splice(0)) {
      ws.send(JSON.stringify({ audio_chunk: b.toString("base64") }));
    }
  });
  ws.on("message", (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      const text: string | undefined =
        msg.text ?? msg.transcript ?? msg.partial_transcript ?? msg.delta ?? undefined;
      if (typeof text === "string" && text.trim()) em.emit("text", text);
    } catch {
      /* non-JSON frame */
    }
  });
  ws.on("error", (err) => em.emit("error", err));
  ws.on("close", () => em.emit("closed"));

  em.sendPcm16k = (pcm: Buffer) => {
    if (open && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ audio_chunk: pcm.toString("base64") }));
    } else {
      backlog.push(pcm);
      if (backlog.length > 400) backlog.shift(); // ~8s cap
    }
  };
  em.sendAudio = (mulaw8k: Buffer) => em.sendPcm16k(mulaw8kToPcm16k(mulaw8k));
  em.close = () => {
    try {
      ws.close();
    } catch {
      /* already closed */
    }
  };
  return em;
}

/**
 * Transcript stabilizer (design §4: "transcript stabilizes (~1.2s silence)").
 * Feed fragments; emits "stable" with the accumulated menu prompt text.
 */
export class Stabilizer extends EventEmitter {
  private buf = "";
  private timer: NodeJS.Timeout | null = null;
  constructor(private quietMs = 1200) {
    super();
  }
  feed(fragment: string): void {
    // Scribe partials may resend the running sentence; keep the longest view.
    this.buf = fragment.length >= this.buf.length ? fragment : `${this.buf} ${fragment}`.trim();
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const text = this.buf.trim();
      this.buf = "";
      if (text) this.emit("stable", text);
    }, this.quietMs);
  }
  reset(): void {
    if (this.timer) clearTimeout(this.timer);
    this.buf = "";
  }
}
