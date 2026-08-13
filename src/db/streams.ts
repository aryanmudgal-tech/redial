/**
 * Change streams on nodes/paths/calls/gym_trees fan out to the UI over our own
 * WebSocket tier (Atlas App Services/Data API are dead — design §4 note).
 * The insert IS the trigger: no polling anywhere.
 * Restarts carry a resume token so a transient error never drops events, and
 * each collection has exactly one live stream (no double-registration).
 */
import { ChangeStream, ResumeToken } from "mongodb";
import { getDb } from "./client.js";
import { COLLECTIONS } from "./schema.js";

export interface StreamEvent {
  kind: "change";
  coll: string;
  op: string; // insert | update | replace | delete
  doc?: unknown; // fullDocument when available
  docId?: unknown;
}

type Listener = (ev: StreamEvent) => void;

const live = new Map<string, ChangeStream>();
const resumeTokens = new Map<string, ResumeToken>();
let stopped = false;

function startOne(coll: string, onEvent: Listener): void {
  if (stopped) return;
  const prior = live.get(coll);
  if (prior) {
    prior.close().catch(() => {});
    live.delete(coll);
  }
  const token = resumeTokens.get(coll);
  const cs = getDb()
    .collection(coll)
    .watch([], { fullDocument: "updateLookup", ...(token ? { resumeAfter: token } : {}) });
  live.set(coll, cs);
  cs.on("change", (change) => {
    const anyChange = change as unknown as {
      _id: ResumeToken;
      operationType: string;
      fullDocument?: unknown;
      documentKey?: { _id: unknown };
    };
    resumeTokens.set(coll, anyChange._id);
    onEvent({
      kind: "change",
      coll,
      op: anyChange.operationType,
      doc: anyChange.fullDocument,
      docId: anyChange.documentKey?._id,
    });
  });
  cs.on("error", (err) => {
    if (stopped) return;
    console.error(`[streams] ${coll} stream error: ${err.message} — resuming in 2s`);
    setTimeout(() => startOne(coll, onEvent), 2000);
  });
}

export function startChangeStreams(onEvent: Listener): void {
  stopped = false;
  for (const coll of Object.values(COLLECTIONS)) startOne(coll, onEvent);
  console.log(`[streams] watching ${Object.values(COLLECTIONS).join(", ")}`);
}

export async function stopChangeStreams(): Promise<void> {
  stopped = true;
  await Promise.allSettled([...live.values()].map((s) => s.close()));
  live.clear();
}
