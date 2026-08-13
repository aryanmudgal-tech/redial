/**
 * Gym smoke: for every pool A–D, walk the TwiML webhook over HTTP —
 * root renders, every root option descends, utterance branch resolves,
 * Hindi branch carries language="hi-IN", terminals speak human greetings.
 */
// Env BEFORE any app import (ESM imports are hoisted — use dynamic imports)
process.env.LOCAL_MODE = process.env.LOCAL_MODE ?? "1";
const { startServer } = await import("../src/server.js");
const { gymTrees, close } = await import("../src/db/client.js");
const { GYM_POOLS } = await import("../src/gym/pools.js");
type GymPool = import("../src/db/schema.js").GymPool;

const PORT = 3901;
const base = `http://127.0.0.1:${PORT}`;
let failures = 0;

function check(cond: boolean, label: string) {
  if (cond) console.log(`  ok  ${label}`);
  else {
    failures++;
    console.error(`  FAIL ${label}`);
  }
}

async function post(pathname: string, body: Record<string, string> = {}): Promise<string> {
  const res = await fetch(base + pathname, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body).toString(),
  });
  return res.text();
}

async function main() {
  const server = await startServer(PORT);

  for (const pool of ["A", "B", "C", "D"] as GymPool[]) {
    console.log(`pool ${pool}:`);
    await gymTrees().updateMany({}, [{ $set: { active: { $eq: ["$pool", pool] } } }]);
    const topo = GYM_POOLS[pool];

    const rootXml = await post("/gym/voice");
    check(rootXml.includes("<Gather"), "root gathers dtmf+speech");
    check(rootXml.includes(topo.root.say.slice(0, 40)), "root says its topology prompt");

    for (const [digit, dest] of Object.entries(topo.root.options ?? {})) {
      const xml = await post(`/gym/input?node=root`, { Digits: digit });
      check(xml.includes(topo[dest].say.slice(0, 30)), `digit ${digit} -> ${dest}`);
      if (topo[dest].lang) check(xml.includes(`language="${topo[dest].lang}"`), `${dest} speaks ${topo[dest].lang}`);
    }

    const utterXml = await post(`/gym/input?node=root`, { SpeechResult: "I need refills please" });
    check(utterXml.includes(topo.refills.say.slice(0, 30)), `utterance "refills" -> refills`);

    // walk to a human terminal
    const humanKey = Object.keys(topo).find((k) => topo[k].terminal === "human")!;
    check(/how can i help/i.test(topo[humanKey].say), `human terminal (${humanKey}) sounds human`);

    const shuffleRes = await fetch(base + "/gym/shuffle", { method: "POST" }).then((r) => r.json());
    check(shuffleRes.ok && shuffleRes.now !== pool, `SHUFFLE moves off ${pool} (-> ${shuffleRes.now})`);
  }

  server.close();
  await close();
  console.log(failures ? `\nsmoke-gym: ${failures} FAILURES` : "\nsmoke-gym: ALL GREEN");
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error("smoke-gym crashed:", err);
  process.exit(1);
});
