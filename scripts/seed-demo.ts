/** Reset to pristine pre-demo state: graphs cleared, pool A active, pools re-seeded. */
import { connect, close, nodes, paths, calls, gymTrees } from "../src/db/client.js";
import { GYM_POOLS } from "../src/gym/pools.js";
import { GymPool } from "../src/db/schema.js";

async function main() {
  await connect();
  await Promise.all([nodes().deleteMany({}), paths().deleteMany({}), calls().deleteMany({})]);
  for (const pool of ["A", "B", "C", "D"] as GymPool[]) {
    await gymTrees().updateOne(
      { _id: `gym${pool}` },
      { $set: { pool, topology: GYM_POOLS[pool], active: pool === "A" } },
      { upsert: true },
    );
  }
  console.log("[seed-demo] graphs cleared, gym pool A active — cold start ready");
  await close();
}

main().catch((err) => {
  console.error("[seed-demo] FAILED:", err.message);
  process.exit(1);
});
