/**
 * The Gym (design §5): one Twilio number whose webhook renders the ACTIVE
 * gym_trees doc as TwiML. DB-driven: SHUFFLE flips which pool member is
 * active and the same webhook instantly serves the new tree. Terminal nodes
 * voice a human-style greeting the tripwire recognizes as outcome:"human".
 *
 * Branded honestly on-screen: "IVR Gym: synthetic phone trees, so you can
 * watch one change on command."
 */
import type { Request, Response, Router } from "express";
import express from "express";
import { gymTrees } from "../db/client.js";
import { GymNode, GymPool, GymTreeDoc } from "../db/schema.js";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export async function getActiveTree(): Promise<GymTreeDoc> {
  const doc = await gymTrees().findOne({ active: true });
  if (!doc) throw new Error("no active gym tree — run `npm run setup`");
  return doc;
}

/** Render one gym node as TwiML. Gather accepts BOTH dtmf and speech (utterance edges). */
export function renderNodeTwiml(node: GymNode, nodeKey: string): string {
  const lang = node.lang ?? "en-US";
  const say = `<Say language="${lang}">${esc(node.say)}</Say>`;
  if (node.terminal) {
    // Human-style terminal: speak the greeting, then keep the line open briefly
    // (a real human would wait); voicemail/dead-end just hang up after.
    if (node.terminal === "human") {
      return `<?xml version="1.0" encoding="UTF-8"?><Response>${say}<Pause length="15"/><Hangup/></Response>`;
    }
    return `<?xml version="1.0" encoding="UTF-8"?><Response>${say}<Hangup/></Response>`;
  }
  const hints = Object.keys(node.utterances ?? {}).join(", ");
  return (
    `<?xml version="1.0" encoding="UTF-8"?><Response>` +
    `<Gather input="dtmf speech" numDigits="1" timeout="6" speechTimeout="auto"` +
    ` action="/gym/input?node=${encodeURIComponent(nodeKey)}" method="POST"` +
    (hints ? ` hints="${esc(hints)}"` : "") +
    `>${say}</Gather>` +
    // no input -> repeat the same node
    `<Redirect method="POST">/gym/voice?node=${encodeURIComponent(nodeKey)}</Redirect>` +
    `</Response>`
  );
}

/** Resolve the next nodeKey for an input against a topology node. */
export function resolveInput(
  node: GymNode,
  digits: string | undefined,
  speech: string | undefined,
): string | null {
  if (digits && node.options?.[digits]) return node.options[digits];
  if (speech) {
    const lower = speech.toLowerCase();
    for (const [kw, dest] of Object.entries(node.utterances ?? {})) {
      if (lower.includes(kw.toLowerCase())) return dest;
    }
    // spoken digit ("one", "two"...) as a courtesy
    const words: Record<string, string> = {
      zero: "0", one: "1", two: "2", three: "3", four: "4",
      five: "5", six: "6", seven: "7", eight: "8", nine: "9",
      ek: "1", do: "2", // Hindi branch
    };
    for (const [w, d] of Object.entries(words)) {
      if (lower.includes(w) && node.options?.[d]) return node.options[d];
    }
  }
  return null;
}

export function gymRouter(onShuffle?: (pool: GymPool) => void): Router {
  const r = express.Router();
  r.use(express.urlencoded({ extended: false }));

  // Entry + repeat: render the requested node (default root) of the ACTIVE tree
  r.post("/voice", async (req: Request, res: Response) => {
    const nodeKey = (req.query.node as string) ?? "root";
    const tree = await getActiveTree();
    const node = tree.topology[nodeKey] ?? tree.topology.root;
    res.type("text/xml").send(renderNodeTwiml(node, nodeKey in tree.topology ? nodeKey : "root"));
  });

  // Gather result: digit or speech -> descend (re-reads ACTIVE tree so SHUFFLE
  // mid-call diverges exactly like a real menu change)
  r.post("/input", async (req: Request, res: Response) => {
    const fromKey = (req.query.node as string) ?? "root";
    const tree = await getActiveTree();
    const fromNode = tree.topology[fromKey] ?? tree.topology.root;
    const digits = (req.body?.Digits as string | undefined) ?? undefined;
    const speech = (req.body?.SpeechResult as string | undefined) ?? undefined;
    const nextKey = resolveInput(fromNode, digits, speech);
    if (nextKey && tree.topology[nextKey]) {
      res.type("text/xml").send(renderNodeTwiml(tree.topology[nextKey], nextKey));
    } else {
      const retry =
        `<?xml version="1.0" encoding="UTF-8"?><Response>` +
        `<Say language="en-US">Sorry, I didn't get that.</Say>` +
        `<Redirect method="POST">/gym/voice?node=${encodeURIComponent(fromKey)}</Redirect></Response>`;
      res.type("text/xml").send(retry);
    }
  });

  // SHUFFLE (design §5): pick a DIFFERENT pool member at random; bounded to
  // the pre-tested pool A–D. The builder cannot know which topology lands.
  r.post("/shuffle", async (_req: Request, res: Response) => {
    const current = await getActiveTree();
    const pools: GymPool[] = (["A", "B", "C", "D"] as GymPool[]).filter(
      (p) => p !== current.pool,
    );
    const next = pools[Math.floor(Math.random() * pools.length)];
    await gymTrees().updateMany({}, [
      { $set: { active: { $eq: ["$pool", next] } } },
    ]);
    onShuffle?.(next);
    res.json({ ok: true, was: current.pool, now: next });
  });

  return r;
}
