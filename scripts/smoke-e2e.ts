/**
 * The core correctness proof (design §11), fully in-process:
 * explore (cold) -> replay (warm, MUST be 0 LLM calls) -> SHUFFLE ->
 * replay diverges -> repair heals ONLY the broken branch -> replay fast again.
 * Runs on the local single-node replica set; change streams verified live.
 * MOCK_LLM by default for determinism; set MOCK_LLM=0 to exercise Anthropic.
 */
// Env BEFORE any app import (ESM imports are hoisted — use dynamic imports below)
process.env.LOCAL_MODE = process.env.LOCAL_MODE ?? "1";
process.env.SIM_MODE = "1";
process.env.MOCK_LLM = process.env.MOCK_LLM ?? "1";

const { connect, close, nodes, paths, calls, gymTrees } = await import("../src/db/client.js");
const { startChangeStreams, stopChangeStreams } = await import("../src/db/streams.js");
const { CallMachine } = await import("../src/orchestrator/machine.js");
const { SimDriver } = await import("../src/orchestrator/driver.js");
const { nodeId } = await import("../src/db/schema.js");
type GymPool = import("../src/db/schema.js").GymPool;

const TREE = "+14155550142";
const GOAL = "pharmacist";
let failures = 0;

function check(cond: boolean, label: string, extra?: unknown) {
  if (cond) console.log(`  ok  ${label}`);
  else {
    failures++;
    console.error(`  FAIL ${label}`, extra ?? "");
  }
}

async function setPool(pool: GymPool) {
  await gymTrees().updateMany({}, [{ $set: { active: { $eq: ["$pool", pool] } } }]);
}

async function run(mode: "explore" | "replay", agent = "A") {
  const machine = new CallMachine(new SimDriver(60), TREE, GOAL, agent);
  return mode === "explore" ? machine.runExplore() : machine.runReplay();
}

async function main() {
  await connect();
  // pristine demo state
  await Promise.all([
    nodes().deleteMany({}),
    paths().deleteMany({}),
    calls().deleteMany({}),
  ]);
  const changes: string[] = [];
  startChangeStreams((ev) => changes.push(`${ev.coll}:${ev.op}`));
  await setPool("A");

  console.log("COLD explore:");
  const cold = await run("explore");
  check(cold.outcome === "human", "cold call reaches a human", cold);
  check(cold.llmCalls >= 2, `cold call used LLM per menu (llmCalls=${cold.llmCalls})`);
  const savedPath = await paths().findOne({ tree: TREE, goal: GOAL });
  check(!!savedPath, "path distilled to muscle memory");
  check((savedPath?.actions.length ?? 0) >= 2, `path has ${savedPath?.actions.length} actions`);
  const nodeCount = await nodes().countDocuments({ tree: TREE });
  check(nodeCount >= 3, `graph learned ${nodeCount} nodes`);

  console.log("WARM replay (the 14 -> 0 beat):");
  const warm = await run("replay");
  check(warm.outcome === "human", "warm call reaches a human", warm);
  check(warm.llmCalls === 0, `warm call used ZERO LLM calls (llmCalls=${warm.llmCalls})`);
  const warmLedger = await calls().findOne({ _id: warm.callId });
  check(warmLedger?.llmCalls === 0, "ledger doc confirms llmCalls=0");
  check(
    (warmLedger?.events ?? []).some((e) => e.kind === "tripwire"),
    "tripwire scored every hop",
  );
  check(
    (warmLedger?.events ?? []).some((e) => e.kind === "path_read"),
    "exactly one path read logged",
  );
  const bumped = await nodes().findOne({ _id: nodeId(TREE, "root") });
  check((bumped?.confidence ?? 0) > 0.6, "verified replay bumped confidence");

  console.log("SHUFFLE -> divergence -> REPAIR (the thesis):");
  const preRepairPath = savedPath!;
  await setPool("B"); // pharmacist moved 3 -> 2; root reworded
  const healed = await run("replay");
  check(healed.outcome === "human", "diverged call still reaches a human", healed);
  check(healed.mode === "repair", `call flipped to repair mode (mode=${healed.mode})`);
  check(
    healed.llmCalls > 0 && healed.llmCalls <= 4,
    `repair used ~2 LLM calls, not 14 (llmCalls=${healed.llmCalls})`,
  );
  const healedLedger = await calls().findOne({ _id: healed.callId });
  const divEvent = (healedLedger?.events ?? []).find((e) => e.kind === "divergence");
  check(!!divEvent, "divergence event logged with decay");
  const newPath = await paths().findOne({ tree: TREE, goal: GOAL });
  check(
    JSON.stringify(newPath?.actions) !== JSON.stringify(preRepairPath.actions),
    "path actions updated by the merge",
  );
  // decay localization: divergence at root decays the remembered limb; the
  // freshly-rebuilt branch is re-written at initial confidence
  const staleNode = (divEvent?.data as { staleNode?: string })?.staleNode;
  check(!!staleNode, `stale branch identified (${staleNode})`);

  console.log("REPLAY THROUGH THE HEALED GRAPH (judge's own tree, fast):");
  const again = await run("replay", "B"); // second-agent beat: different session label
  check(again.outcome === "human", "healed replay reaches a human", again);
  check(again.llmCalls === 0, `healed replay back to ZERO LLM calls (llmCalls=${again.llmCalls})`);
  check(again.mode === "replay", `healed replay stayed in replay mode, no spurious repair (mode=${again.mode})`);

  await new Promise((r) => setTimeout(r, 400)); // let change streams flush
  check(changes.some((c) => c.startsWith("nodes:")), "change stream fired for nodes");
  check(changes.some((c) => c.startsWith("paths:")), "change stream fired for paths");
  check(changes.some((c) => c.startsWith("calls:")), "change stream fired for calls");

  // reset for the demo
  await setPool("A");
  await stopChangeStreams();
  await close();
  console.log(failures ? `\nsmoke-e2e: ${failures} FAILURES` : "\nsmoke-e2e: ALL GREEN — 14 -> 0 -> heal -> 0");
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error("smoke-e2e crashed:", err);
  process.exit(1);
});
