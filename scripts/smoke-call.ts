/**
 * LAPTOP gate 1 (design §9): place a real Twilio-to-Twilio call at the Gym.
 * Requires .env telephony config + the tunnel up + `npm start` running.
 * Usage: npm run smoke:call [-- --goal pharmacist --mode auto]
 */
import { config, requireForTelephony } from "../src/config.js";

async function main() {
  requireForTelephony();
  const args = process.argv.slice(2);
  const goal = args.includes("--goal") ? args[args.indexOf("--goal") + 1] : "pharmacist";
  const mode = args.includes("--mode") ? args[args.indexOf("--mode") + 1] : "auto";
  const res = await fetch(`http://127.0.0.1:${config.port}/api/call`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ goal, mode, sim: false, sync: true }),
  }).then((r) => r.json());
  console.log(JSON.stringify(res, null, 2));
  if (!res.ok) process.exit(1);
  console.log(
    `\n${res.result.mode.toUpperCase()} done: outcome=${res.result.outcome} llmCalls=${res.result.llmCalls} seconds=${res.result.seconds}`,
  );
}

main().catch((err) => {
  console.error("smoke-call FAILED:", err.message);
  process.exit(1);
});
