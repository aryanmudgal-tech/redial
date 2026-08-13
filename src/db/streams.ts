/**
 * Change streams on nodes/paths/calls/gym_trees fan out to the UI over our own
 * WebSocket tier (Atlas App Services/Data API are dead — design §4 note).
 * The insert IS the trigger: no polling anywhere.
 */
import { ChangeStream } from "mongodb";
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

const streams: ChangeStream[] = [];

export function startChangeStreams(onEvent: Listener): void {
  for (const coll of Object.values(COLLECTIONS)) {
    const cs = getDb()
      .collection(coll)
      .watch([], { fullDocument: "updateLookup" });
    cs.on("change", (change) => {
      const anyChange = change as unknown as {
        operationType: string;
        fullDocument?: unknown;
        documentKey?: { _id: unknown };
      };
      onEvent({
        kind: "change",
        coll,
        op: anyChange.operationType,
        doc: anyChange.fullDocument,
        docId: anyChange.documentKey?._id,
      });
    });
    cs.on("error", (err) => {
      console.error(`[streams] ${coll} stream error: ${err.message} — restarting in 2s`);
      setTimeout(() => {
        try {
          cs.close().catch(() => {});
        } finally {
          startSingle(coll, onEvent);
        }
      }, 2000);
    });
    streams.push(cs);
  }
  console.log(`[streams] watching ${Object.values(COLLECTIONS).join(", ")}`);
}

function startSingle(coll: string, onEvent: Listener): void {
  const cs = getDb().collection(coll).watch([], { fullDocument: "updateLookup" });
  cs.on("change", (change) => {
    const anyChange = change as unknown as {
      operationType: string;
      fullDocument?: unknown;
      documentKey?: { _id: unknown };
    };
    onEvent({
      kind: "change",
      coll,
      op: anyChange.operationType,
      doc: anyChange.fullDocument,
      docId: anyChange.documentKey?._id,
    });
  });
  cs.on("error", () => setTimeout(() => startSingle(coll, onEvent), 2000));
  streams.push(cs);
}

export async function stopChangeStreams(): Promise<void> {
  await Promise.allSettled(streams.map((s) => s.close()));
  streams.length = 0;
}
