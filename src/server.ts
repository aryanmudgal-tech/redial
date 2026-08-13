/**
 * One Node server (design §2): Twilio webhooks (Gym TwiML + media stream),
 * the orchestrator API, and the stage UI (static + WebSocket fed by change
 * streams). No frameworks on the UI, no polling anywhere.
 */
import express from "express";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer, WebSocket } from "ws";
import { config, requireForTelephony } from "./config.js";
import { connect, calls, nodes, paths, gymTrees } from "./db/client.js";
import { startChangeStreams } from "./db/streams.js";
import { gymRouter } from "./gym/gym.js";
import { CallMachine, panic } from "./orchestrator/machine.js";
import { SimDriver, CallDriver } from "./orchestrator/driver.js";
import { TwilioDriver, attachMediaConnection } from "./telephony/twilio.js";
import { bus } from "./bus.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_TREE = config.twilio.gymNumber || "+14155550142";

export async function startServer(port = config.port): Promise<http.Server> {
  await connect();

  const app = express();
  app.use(express.json());

  // --- Gym (the synthetic, DB-driven IVR) ---
  app.use("/gym", gymRouter((pool) => bus.emitUi({ kind: "shuffle", pool })));

  // --- Orchestrator API ---
  app.post("/api/call", async (req, res) => {
    try {
      const goal: string = req.body?.goal ?? "pharmacist";
      const tree: string = req.body?.tree ?? DEFAULT_TREE;
      const agent: string = req.body?.agent ?? "A";
      const sim: boolean = config.simMode || req.body?.sim === true;
      let mode: string = req.body?.mode ?? "auto";
      if (mode === "auto") {
        mode = (await paths().findOne({ tree, goal })) ? "replay" : "explore";
      }
      if (!sim) {
        requireForTelephony(); // missing TWILIO_*/PUBLIC_BASE_URL -> clear 400 listing the vars
        // Prove the tunnel terminates at THIS process — a stale ngrok URL
        // otherwise means 25 silent seconds of no media fork (review finding)
        await fetch(`${config.publicBaseUrl}/api/state`, { signal: AbortSignal.timeout(4000) }).catch(
          () => {
            throw new Error(
              `PUBLIC_BASE_URL unreachable: "${config.publicBaseUrl}" — tunnel stale/down? Restart the tunnel, update .env + the Twilio gym webhook, restart the server.`,
            );
          },
        );
      }
      const driver: CallDriver = sim ? new SimDriver() : new TwilioDriver(tree);
      const machine = new CallMachine(driver, tree, goal, agent);
      // any throw mid-call must not leak a live phone call / Scribe WS
      const run = (mode === "replay" ? machine.runReplay() : machine.runExplore()).catch(
        async (err) => {
          await driver.hangup().catch(() => {});
          throw err;
        },
      );
      if (req.body?.sync) {
        res.json({ ok: true, result: await run });
      } else {
        run.catch((err) => bus.emitUi({ kind: "call_failed", error: String(err.message ?? err) }));
        res.json({ ok: true, started: true, mode, sim });
      }
    } catch (err) {
      res.status(400).json({ ok: false, error: String((err as Error).message) });
    }
  });

  app.get("/api/state", async (_req, res) => {
    const active = await gymTrees().findOne({ active: true });
    const lastCall = await calls().find().sort({ startedAt: -1 }).limit(1).next();
    res.json({
      tree: DEFAULT_TREE,
      simMode: config.simMode,
      localMode: config.localMode,
      gymPool: active?.pool ?? null,
      counts: {
        nodes: await nodes().countDocuments(),
        paths: await paths().countDocuments(),
        calls: await calls().countDocuments(),
      },
      lastCall,
    });
  });

  app.get("/api/tree/:tree", async (req, res) => {
    res.json(await nodes().find({ tree: req.params.tree }).toArray());
  });

  // Panic keybinds (design §7 — disclosed if used)
  app.post("/api/panic/repair", (_req, res) => {
    panic.forceDiverge = true;
    res.json({ ok: true, note: "next tripwire will diverge (disclosed)" });
  });

  // --- Stage UI ---
  app.use(express.static(path.join(__dirname, "..", "ui")));

  const server = http.createServer(app);

  // --- WebSockets: /ws/ui (stage feed) and /ws/media (Twilio audio) ---
  const uiWss = new WebSocketServer({ noServer: true });
  const mediaWss = new WebSocketServer({ noServer: true });
  const uiClients = new Set<WebSocket>();

  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "/", "http://x");
    if (url.pathname === "/ws/ui") {
      uiWss.handleUpgrade(req, socket, head, (ws) => {
        uiClients.add(ws);
        ws.on("close", () => uiClients.delete(ws));
      });
    } else if (url.pathname === "/ws/media") {
      // Twilio does not support query strings on <Stream url>: accept the
      // upgrade unconditionally and attach on the "start" event, which carries
      // the session id via <Parameter> customParameters (connected -> start ->
      // media in order, so no audio is lost).
      mediaWss.handleUpgrade(req, socket, head, (ws) => {
        const onFirst = (raw: Buffer) => {
          try {
            const msg = JSON.parse(raw.toString());
            if (msg.event !== "start") return; // skip the initial "connected" frame
            ws.off("message", onFirst);
            if (!attachMediaConnection(msg.start?.customParameters?.session ?? "", ws)) ws.close();
          } catch {
            /* ignore non-JSON */
          }
        };
        ws.on("message", onFirst);
      });
    } else {
      socket.destroy();
    }
  });

  const broadcast = (obj: unknown) => {
    const msg = JSON.stringify(obj);
    for (const ws of uiClients) if (ws.readyState === WebSocket.OPEN) ws.send(msg);
  };
  bus.onUi(broadcast);
  startChangeStreams(broadcast); // the insert IS the trigger — no polling

  await new Promise<void>((resolve) => server.listen(port, resolve));
  console.log(
    `[server] listening :${port}  sim=${config.simMode} local=${config.localMode} tree=${DEFAULT_TREE}`,
  );
  return server;
}

// Direct execution (`npm start` / `npm run dev`)
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  startServer().catch((err) => {
    console.error("[server] fatal:", err);
    process.exit(1);
  });
}
