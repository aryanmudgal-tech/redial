/**
 * Real phone leg (laptop runtime): originate the call, fork audio to us via
 * <Start><Stream>, send DTMF via REST call-update TwiML <Play digits> (design
 * §4). Each update restarts the media fork; sessions re-attach by session id.
 */
import twilio from "twilio";
import { EventEmitter } from "node:events";
import type WebSocket from "ws";
import { config } from "../config.js";
import { MenuAction } from "../db/schema.js";
import { CallDriver } from "../orchestrator/driver.js";
import { openScribeSession, ScribeSession, Stabilizer } from "../stt/scribe.js";

let client: twilio.Twilio | null = null;
const rest = () => (client ??= twilio(config.twilio.accountSid, config.twilio.authToken));

/** Live driver registry: media-stream WS connections attach by session id. */
const sessions = new Map<string, TwilioDriver>();

/**
 * TwiML for the agent leg. Review-verified against Twilio docs:
 * - <Stream url> does NOT support query strings — the session id rides a
 *   nested <Parameter> noun and arrives in the WS "start" event's
 *   customParameters, where the server attaches it to the driver.
 * - The fork <Start>s BEFORE any <Play digits>/<Say> prefix (Start is async)
 *   so the head of the next menu prompt is heard.
 * - Call updates <Stop> the prior fork by name first, so a surviving fork
 *   can never double-feed the single Scribe session.
 */
const streamTwiml = (sessionId: string, prefix = "", restart = false) =>
  `<?xml version="1.0" encoding="UTF-8"?><Response>` +
  (restart ? `<Stop><Stream name="fork"/></Stop>` : "") +
  `<Start><Stream name="fork" url="${config.publicBaseUrl.replace(/^http/, "ws")}/ws/media" track="inbound_track">` +
  `<Parameter name="session" value="${sessionId}"/></Stream></Start>` +
  `${prefix}<Pause length="600"/></Response>`;

export class TwilioDriver extends EventEmitter implements CallDriver {
  readonly sim = false;
  readonly sessionId = `s${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  private callSid = "";
  private scribe: ScribeSession | null = null;
  private stab = new Stabilizer(1200);

  constructor(private toNumber: string = config.twilio.gymNumber) {
    super();
    this.stab.on("stable", (text: string) => this.emit("transcript", { text }));
  }

  async dial(): Promise<void> {
    sessions.set(this.sessionId, this);
    this.scribe = openScribeSession();
    this.scribe.on("text", (t: string) => this.stab.feed(t));
    const call = await rest().calls.create({
      to: this.toNumber,
      from: config.twilio.callerNumber,
      twiml: streamTwiml(this.sessionId),
    });
    this.callSid = call.sid;
  }

  async sendAction(action: MenuAction): Promise<void> {
    this.stab.reset(); // new menu incoming; drop half-heard text
    const prefix =
      action.type === "dtmf"
        ? `<Play digits="${action.value}"/>`
        : `<Say>${action.value}</Say>`;
    await rest().calls(this.callSid).update({ twiml: streamTwiml(this.sessionId, prefix, true) });
  }

  async hangup(): Promise<void> {
    sessions.delete(this.sessionId);
    this.scribe?.close();
    if (this.callSid) {
      await rest()
        .calls(this.callSid)
        .update({ status: "completed" })
        .catch(() => {});
    }
    this.emit("ended");
  }

  /** wire one Twilio media-stream WS connection into this driver */
  attachMediaSocket(ws: WebSocket): void {
    ws.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.event === "media" && msg.media?.payload) {
          this.scribe?.sendAudio(Buffer.from(msg.media.payload, "base64"));
        }
      } catch {
        /* ignore non-JSON frames */
      }
    });
  }
}

export function attachMediaConnection(sessionId: string, ws: WebSocket): boolean {
  const driver = sessions.get(sessionId);
  if (!driver) return false;
  driver.attachMediaSocket(ws);
  return true;
}
