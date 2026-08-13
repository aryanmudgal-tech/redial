/**
 * `npm run setup` — idempotent DB provisioning. Creates collections, TTL +
 * lookup indexes, the autoEmbed vector search index (Atlas only; failure is
 * NON-FATAL by design — vectors never gate the replay path, design §4/§10),
 * and seeds the Gym topology pools A–D (pool A active).
 */
import { connect, close, nodes, paths, calls, gymTrees } from "./client.js";
import { COLLECTIONS, VECTOR_INDEX_NAME, GymPool } from "./schema.js";
import { GYM_POOLS } from "../gym/pools.js";
import { config } from "../config.js";

async function main() {
  const db = await connect();
  console.log(`[setup] connected: db=${config.mongoDb} localMode=${config.localMode}`);

  // Collections (explicit create so change streams can watch before first insert)
  const existing = new Set((await db.listCollections().toArray()).map((c) => c.name));
  for (const name of Object.values(COLLECTIONS)) {
    if (!existing.has(name)) {
      await db.createCollection(name);
      console.log(`[setup] created collection ${name}`);
    }
  }

  // Indexes
  await nodes().createIndex({ expireAt: 1 }, { expireAfterSeconds: 0, name: "ttl_expireAt" });
  await nodes().createIndex({ tree: 1 }, { name: "by_tree" });
  await paths().createIndex({ tree: 1, goal: 1 }, { unique: true, name: "by_tree_goal" });
  await calls().createIndex({ startedAt: -1 }, { name: "by_startedAt" });
  console.log("[setup] standard indexes ok (TTL on nodes.expireAt, unique paths tree+goal)");

  // autoEmbed vector search index — Atlas public preview; declared paths required.
  // Enrichment only: replay/repair carry the call on id+text when this is absent/lagging.
  if (!config.localMode) {
    try {
      const specs = await nodes().listSearchIndexes().toArray().catch(() => []);
      if (!specs.some((s: { name?: string }) => s.name === VECTOR_INDEX_NAME)) {
        await nodes().createSearchIndex({
          name: VECTOR_INDEX_NAME,
          type: "vectorSearch",
          definition: {
            fields: [
              // autoEmbed: server-side Voyage embeddings on insert AND on query
              { type: "autoEmbed", modality: "text", path: "promptText", model: "voyage-4-lite" },
              { type: "filter", path: "tree" },
              { type: "filter", path: "_id" },
            ],
          },
        });
        console.log(`[setup] vector search index '${VECTOR_INDEX_NAME}' creation requested (autoEmbed; sync takes minutes — replay never gates on it)`);
      } else {
        console.log(`[setup] vector search index '${VECTOR_INDEX_NAME}' already exists`);
      }
    } catch (err) {
      console.warn(`[setup] vector index creation FAILED (non-fatal, enrichment only): ${(err as Error).message}`);
    }
  } else {
    console.log("[setup] LOCAL_MODE: skipping vector index (text tripwire fallback active)");
  }

  // Seed Gym pools A–D; pool A active. Idempotent: keeps current active flag if already seeded.
  const current = await gymTrees().findOne({ active: true });
  const activePool = current?.pool ?? "A";
  for (const pool of ["A", "B", "C", "D"] as GymPool[]) {
    await gymTrees().updateOne(
      { _id: `gym${pool}` },
      { $set: { pool, topology: GYM_POOLS[pool], active: pool === activePool } },
      { upsert: true },
    );
  }
  console.log(`[setup] gym pools A–D seeded; active=${activePool}`);

  await close();
  console.log("[setup] done");
}

main().catch((err) => {
  console.error("[setup] FAILED:", err.message);
  process.exit(1);
});
