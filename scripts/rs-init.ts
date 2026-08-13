/** Initiate the local single-node replica set (idempotent). */
import { MongoClient } from "mongodb";

const port = process.env.LOCAL_MONGO_PORT ?? "27717";
const uri = `mongodb://127.0.0.1:${port}/?directConnection=true`;

async function main() {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 15000 });
  await client.connect();
  const admin = client.db("admin");
  try {
    const status = await admin.command({ replSetGetStatus: 1 });
    console.log(`[rs-init] replica set already initiated (${status.set})`);
  } catch {
    await admin.command({
      replSetInitiate: {
        _id: "rs0",
        members: [{ _id: 0, host: `127.0.0.1:${port}` }],
      },
    });
    console.log("[rs-init] replica set initiated");
    // wait for PRIMARY
    for (let i = 0; i < 30; i++) {
      try {
        const s = await admin.command({ replSetGetStatus: 1 });
        const primary = (s.members as Array<{ stateStr: string }>).some(
          (m) => m.stateStr === "PRIMARY",
        );
        if (primary) break;
      } catch {
        /* not ready yet */
      }
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  await client.close();
}

main().catch((err) => {
  console.error("[rs-init] FAILED:", err.message);
  process.exit(1);
});
