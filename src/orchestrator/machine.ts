/**
 * The three modes (design §4). One machine drives a call via a CallDriver.
 *
 *  explore: per menu -> decide (THE only LLM call site, counted) -> upsert node
 *           -> action -> descend; terminal -> outcome + distill paths doc.
 *  replay:  ONE paths.findOne -> greeting -> paced action burst -> per-hop
 *           tripwire (id+text primary, vector enrichment) -> 0 LLM calls.
 *  repair:  tripwire diverged -> decay that branch only -> explore FROM the
 *           divergence -> merge suffix, keep prefix. Memory heals.
 *
 * Node addresses are press-paths ("root", "root.3", "root.3.1") so a branch's
 * downstream is exactly an _id prefix match — decay touches only the broken limb.
 */
import { calls, nodes, paths } from "../db/client.js";
import {
  CallDoc,
  CallMode,
  CONFIDENCE,
  MenuAction,
  MenuOption,
  NodeDoc,
  PathAction,
  PathDoc,
  nodeId,
  ttlDate,
} from "../db/schema.js";
import { CallDriver, TranscriptEvent } from "./driver.js";
import { decide } from "../llm/decide.js";
import { tripwire, textScore, classify } from "./similarity.js";
import { bus } from "../bus.js";

const TRANSCRIPT_TIMEOUT_MS = Number(process.env.TRANSCRIPT_TIMEOUT_MS ?? 25000);
const BURST_GAP_MS = Number(process.env.BURST_GAP_MS ?? 700);

/** Panic keybind 'r' (disclosed if used): force next tripwire to diverge. */
export const panic = { forceDiverge: false };

// "this is X" alone overmatches automated greetings ("This is an automated
// refill line") — require the help-offer or name+speaking shape, and veto
// anything that still sounds like a machine (review finding).
const HUMAN_RE = /(how can i help|how may i help|this is [a-z]+ speaking|kaise madad)/i;
const AUTOMATED_VETO_RE = /\b(automated|recorded|press \d|main menu|para espa)/i;
const VOICEMAIL_RE = /(leave a message|after the tone|not available|voicemail)/i;

export interface RunResult {
  callId: string;
  mode: CallMode;
  llmCalls: number;
  seconds: number | null;
  outcome: string;
}

export class CallMachine {
  private callId = "";
  private llmCalls = 0;
  private greetingAt: Date | null = null;
  private startedAt = new Date();
  private queue: TranscriptEvent[] = [];
  private waiter: ((ev: TranscriptEvent | null) => void) | null = null;

  constructor(
    private driver: CallDriver,
    private tree: string,
    private goal: string,
    private agent: string = "A",
  ) {
    driver.on("transcript", (ev: TranscriptEvent) => {
      if (this.waiter) {
        const w = this.waiter;
        this.waiter = null;
        w(ev);
      } else {
        this.queue.push(ev);
      }
    });
  }

  // ---------- ledger (the honest counter lives here) ----------

  private async openLedger(mode: CallMode): Promise<void> {
    const n = (await calls().countDocuments()) + 1;
    this.callId = `call_${String(n).padStart(3, "0")}`;
    this.startedAt = new Date();
    const doc: CallDoc & { agent?: string } = {
      _id: this.callId,
      tree: this.tree,
      goal: this.goal,
      mode,
      llmCalls: 0,
      sim: this.driver.sim,
      startedAt: this.startedAt,
      events: [],
      agent: this.agent,
    };
    await calls().insertOne(doc);
  }

  private async event(kind: string, data?: unknown): Promise<void> {
    const t = new Date();
    await calls().updateOne({ _id: this.callId }, { $push: { events: { t, kind, data } } });
    bus.emitUi({ kind: "call_event", callId: this.callId, tree: this.tree, event: kind, data, t: t.toISOString() });
  }

  /** THE single LLM-decision call site. Nothing else may call decide(). */
  private async llmDecide(transcript: string) {
    const d = await decide(this.goal, transcript);
    this.llmCalls++;
    await calls().updateOne({ _id: this.callId }, { $inc: { llmCalls: 1 } });
    await this.event("llm_decision", {
      provider: d.provider,
      options: d.options.map((o) => `${o.action.type}:${o.action.value} ${o.label}`),
      chosenIndex: d.chosenIndex,
    });
    return d;
  }

  private nextTranscript(timeoutMs = TRANSCRIPT_TIMEOUT_MS): Promise<TranscriptEvent | null> {
    if (this.queue.length) return Promise.resolve(this.queue.shift()!);
    return new Promise((resolve) => {
      this.waiter = resolve;
      setTimeout(() => {
        if (this.waiter === resolve) {
          this.waiter = null;
          resolve(null);
        }
      }, timeoutMs);
    });
  }

  private terminalOf(ev: TranscriptEvent): "human" | "voicemail" | "dead-end" | null {
    if (ev.terminal) return ev.terminal; // sim knows the truth
    if (AUTOMATED_VETO_RE.test(ev.text)) return null;
    if (HUMAN_RE.test(ev.text)) return "human";
    if (VOICEMAIL_RE.test(ev.text)) return "voicemail";
    return null;
  }

  /**
   * A "diverged" verdict on a real call may just be a premature partial (the
   * Stabilizer fires on any ~1.2s intra-prompt pause). Before repairing, wait
   * briefly for the prompt's tail, merge, and re-score — bounded at 2 extra
   * fragments; zero latency when the first fragment already verifies.
   */
  private async settleDiverged(expectId: string, ev: TranscriptEvent) {
    let tw = await this.checkHop(expectId, ev);
    for (let i = 0; i < 2 && tw.verdict === "diverged"; i++) {
      const more = await this.nextTranscript(4000);
      if (!more) break;
      ev = { ...ev, text: `${ev.text} ${more.text}`.trim(), terminal: ev.terminal ?? more.terminal };
      tw = await this.checkHop(expectId, ev);
    }
    return { tw, ev };
  }

  private async markGreeting(): Promise<void> {
    if (!this.greetingAt) {
      this.greetingAt = new Date();
      await calls().updateOne({ _id: this.callId }, { $set: { greetingAt: this.greetingAt } });
      await this.event("greeting");
    }
  }

  private async finish(outcome: string, humanAt: Date | null): Promise<RunResult> {
    if (humanAt) {
      await calls().updateOne({ _id: this.callId }, { $set: { humanAt } });
    }
    await this.event("call_done", { outcome });
    await this.driver.hangup().catch(() => {});
    const seconds =
      humanAt && this.greetingAt ? (humanAt.getTime() - this.greetingAt.getTime()) / 1000 : null;
    const mode = (await calls().findOne({ _id: this.callId }))?.mode ?? "explore";
    return { callId: this.callId, mode, llmCalls: this.llmCalls, seconds, outcome };
  }

  // ---------- explore ----------

  async runExplore(): Promise<RunResult> {
    await this.openLedger("explore");
    await this.driver.dial();
    await this.event("dial", { tree: this.tree, mode: "explore" });
    const actions = await this.exploreFrom("root", []);
    return actions;
  }

  /**
   * Explore loop starting at `startKey`, with `prefix` actions already taken.
   * Used by both cold explore (root, []) and repair (divergence point, kept prefix).
   * Handles remapped trees: recognizes menus it already knows (cycle snap), and
   * backtracks via "main menu" options when the goal isn't under this limb.
   */
  private async exploreFrom(startKey: string, prefix: PathAction[]): Promise<RunResult> {
    let key = startKey;
    const taken: PathAction[] = [...prefix];
    const visits = new Map<string, number>();
    // last press we made: parent node + the child id we provisionally wrote
    let lastHop: { parentId: string; childId: string } | null = null;
    for (let depth = 0; depth < 14; depth++) {
      let ev = await this.nextTranscript();
      if (!ev) return this.finish("timeout", null);
      await this.markGreeting();

      // Cycle snap: if this transcript matches a menu we already know (~exactly),
      // we're THERE — canonical address, no duplicate nodes ("I've heard this before").
      const snapped = await this.snapToKnown(ev.text);
      if (snapped && snapped !== key) {
        await this.event("cycle_snap", { was: key, now: snapped });
        key = snapped;
        // Re-link: the parent edge we just wrote points at the provisional child
        // address; aim it at the recognized node instead (keeps BFS distillation
        // and replay expectNode canonical — no orphaned duplicates).
        if (lastHop) {
          const snappedId = nodeId(this.tree, snapped);
          await nodes().updateOne(
            { _id: lastHop.parentId, "options.leadsTo": lastHop.childId },
            { $set: { "options.$.leadsTo": snappedId } },
          );
          if (taken.length) taken[taken.length - 1].expectNode = snappedId;
        }
      }
      await this.event("transcript", { text: ev.text, key });

      const seen = (visits.get(key) ?? 0) + 1;
      visits.set(key, seen);
      if (seen > 2) return this.finish("loop-detected", null);

      const term = this.terminalOf(ev);
      if (term) {
        await this.writeNode(key, ev.text, [], term);
        if (term === "human") {
          const humanAt = new Date();
          await this.event("human", { text: ev.text });
          await this.distillPath(taken, humanAt);
          return this.finish("human", humanAt);
        }
        return this.finish(term, null);
      }

      let d = await this.llmDecide(ev.text);
      if (!d.options.length) {
        // possibly a premature partial (real STT stabilizes on intra-prompt
        // pauses) — wait briefly for the tail, merge, decide once more
        const more = await this.nextTranscript(4000);
        if (more) {
          ev = { ...ev, text: `${ev.text} ${more.text}`.trim(), terminal: ev.terminal ?? more.terminal };
          await this.event("transcript_merged", { text: ev.text });
          d = await this.llmDecide(ev.text);
        }
      }
      if (d.chosenIndex < 0 || !d.options.length) {
        await this.writeNode(key, ev.text, d.options, "dead-end");
        return this.finish("dead-end", null);
      }
      const chosen = d.options[d.chosenIndex];
      const nav = /\b(main menu|go back|return|previous menu)\b/i.test(chosen.label);
      const childKey = nav
        ? "root" // gym + most IVRs: the escape hatch returns to the top
        : `${key}.${chosen.action.type === "utterance" ? "u-" + chosen.action.value : chosen.action.value}`;
      const opts = d.options.map((o, i) =>
        i === d.chosenIndex ? { ...o, leadsTo: nodeId(this.tree, childKey) } : o,
      );
      await this.writeNode(key, ev.text, opts, null);
      taken.push({ ...chosen.action, expectNode: nodeId(this.tree, childKey) });
      await this.event(chosen.action.type, { value: chosen.action.value, from: key, label: chosen.label });
      await this.driver.sendAction(chosen.action);
      lastHop = { parentId: nodeId(this.tree, key), childId: nodeId(this.tree, childKey) };
      key = childKey;
    }
    return this.finish("too-deep", null);
  }

  /** Match a live transcript against every known node of this tree (they're few). */
  private async snapToKnown(text: string): Promise<string | null> {
    const known = await nodes()
      .find({ tree: this.tree }, { projection: { promptText: 1 } })
      .toArray();
    let bestKey: string | null = null;
    let bestScore = 0;
    for (const n of known) {
      const s = textScore(n.promptText, text);
      if (s > bestScore) {
        bestScore = s;
        bestKey = n._id.split(":")[1];
      }
    }
    return bestScore >= 0.9 ? bestKey : null;
  }

  private async writeNode(
    key: string,
    promptText: string,
    options: MenuOption[],
    outcome: NodeDoc["outcome"],
  ): Promise<void> {
    const _id = nodeId(this.tree, key);
    const now = new Date();
    await nodes().updateOne(
      { _id },
      {
        $set: {
          tree: this.tree,
          promptText,
          options,
          outcome,
          lastVerified: now,
          viaCall: this.callId,
          expireAt: ttlDate(CONFIDENCE.ttlDaysUnverified),
        },
        $setOnInsert: { learnedAt: now },
        // live re-observation restores at least initial confidence (a decayed
        // node we just heard again is fresh knowledge, not stale memory)
        $max: { confidence: CONFIDENCE.initial },
      },
      { upsert: true },
    );
    await this.event("node_write", { _id, key, outcome });
  }

  /**
   * Distill muscle memory FROM THE GRAPH (BFS root -> human over leadsTo edges),
   * not from the walk — a repair that detoured through dead limbs still yields
   * the direct path. Falls back to the actions actually taken.
   */
  private async graphPath(): Promise<PathAction[] | null> {
    const all = await nodes().find({ tree: this.tree }).toArray();
    const byId = new Map(all.map((n) => [n._id, n]));
    const rootId = nodeId(this.tree, "root");
    if (!byId.has(rootId)) return null;
    const queue: { id: string; actions: PathAction[] }[] = [{ id: rootId, actions: [] }];
    const seen = new Set<string>([rootId]);
    while (queue.length) {
      const { id, actions } = queue.shift()!;
      const node = byId.get(id)!;
      if (node.outcome === "human") return actions.length ? actions : null;
      for (const o of node.options) {
        if (o.leadsTo && byId.has(o.leadsTo) && !seen.has(o.leadsTo)) {
          seen.add(o.leadsTo);
          queue.push({
            id: o.leadsTo,
            actions: [...actions, { ...o.action, expectNode: o.leadsTo }],
          });
        }
      }
    }
    return null;
  }

  private async distillPath(taken: PathAction[], humanAt: Date): Promise<void> {
    const actions = (await this.graphPath()) ?? taken;
    if (!actions.length) {
      // human at the greeting itself — nothing to replay, never store it
      await this.event("path_skipped", { reason: "empty — human at root" });
      return;
    }
    const seconds = this.greetingAt ? (humanAt.getTime() - this.greetingAt.getTime()) / 1000 : 0;
    const now = new Date();
    const update: Partial<PathDoc> = {
      actions,
      confidence: CONFIDENCE.initial,
      stats: { llmCalls: this.llmCalls, seconds: Math.round(seconds * 10) / 10 },
      lastVerified: now,
      viaCall: this.callId,
    };
    await paths().updateOne(
      { tree: this.tree, goal: this.goal },
      { $set: update, $setOnInsert: { learnedAt: now } },
      { upsert: true },
    );
    await this.event("path_saved", { steps: actions.length, llmCalls: this.llmCalls });
  }

  // ---------- replay (+ repair on divergence) ----------

  /**
   * Score one arrived transcript against the node we expected at that hop.
   * Returns the verdict so the caller can stop the burst / trigger repair.
   */
  private async checkHop(expectId: string, ev: TranscriptEvent) {
    await this.event("transcript", { text: ev.text, expect: expectId });
    const expected = await nodes().findOne({ _id: expectId });
    let tw = await tripwire(expectId, this.tree, expected?.promptText ?? "", ev.text);
    if (panic.forceDiverge) {
      panic.forceDiverge = false;
      tw = { ...tw, score: Math.min(tw.score, 0.31), verdict: "diverged" };
      await this.event("panic_forced_divergence", { disclosed: true });
    }
    await this.event("tripwire", {
      node: expectId,
      score: Math.round(tw.score * 100) / 100,
      method: tw.method,
      verdict: tw.verdict,
      scoreDetails: tw.scoreDetails ?? null,
    });
    await nodes().updateOne(
      { _id: expectId },
      {
        $set: {
          lastCheck: {
            at: new Date(),
            score: tw.score,
            method: tw.method,
            verdict: tw.verdict,
            scoreDetails: tw.scoreDetails,
          },
        },
      },
    );
    if (tw.verdict === "reworded") {
      // same menu, new words: keep path, refresh memory, confidence holds
      await nodes().updateOne({ _id: expectId }, { $set: { promptText: ev.text } });
      await this.event("reworded_update", { node: expectId, score: tw.score });
    }
    return tw;
  }

  async runReplay(): Promise<RunResult> {
    // THE one read (design: "one Atlas read at greeting")
    const path = await paths().findOne({ tree: this.tree, goal: this.goal });
    if (!path) throw new Error(`no learned path for ${this.tree} goal="${this.goal}" — explore first`);
    if (!path.actions.length) return this.runExplore(); // unreplayable memory: relearn

    await this.openLedger("replay");
    await this.event("path_read", { steps: path.actions.length, reads: 1, confidence: path.confidence });
    await this.driver.dial();
    await this.event("dial", { tree: this.tree, mode: "replay" });

    // The greeting is the only hop that gates the burst: it confirms the call
    // answered AND that we're on the tree we remember. Everything after fires
    // on pacing; tripwires verify from transcripts as they trail in (a real
    // IVR accepts DTMF mid-prompt — replay does not politely listen).
    const rootId = nodeId(this.tree, "root");
    const greeting = await this.nextTranscript();
    if (!greeting) return this.finish("timeout", null);
    await this.markGreeting();
    const { tw: rootTw, ev: fullGreeting } = await this.settleDiverged(rootId, greeting);
    if (rootTw.verdict === "diverged") {
      return this.repairFrom(rootId, fullGreeting, [], 0);
    }
    const verifiedNodeIds: string[] = rootTw.verdict === "verified" ? [rootId] : [];

    let fired = 0; // actions sent
    let checked = 0; // hops accounted for (verified or skipped-unheard)

    // Cache remembered prompts for alignment (real STT delivers FEWER
    // transcripts than hops — the Stabilizer can't settle inside the burst).
    const expectDocs = await nodes()
      .find({ _id: { $in: path.actions.map((a) => a.expectNode) as unknown as string[] } })
      .toArray();
    const promptOf = new Map(expectDocs.map((d) => [d._id, d.promptText]));

    // Verify one arrived transcript. Alignment, not ordinal pairing: a real
    // burst outruns the prompts, so an arrival is matched to the best-scoring
    // remaining hop; unheard intermediates are skipped — neither bumped nor
    // decayed (honest: no evidence either way). Returns RunResult when over.
    const verifyNext = async (ev: TranscriptEvent): Promise<RunResult | null> => {
      // terminal fast-path: after the full burst, the human greeting pairs
      // with the FINAL hop no matter how many menus went unheard
      if (this.terminalOf(ev) === "human" && fired === path.actions.length) {
        const lastId = path.actions[path.actions.length - 1].expectNode;
        const tw = await this.checkHop(lastId, ev);
        if (tw.verdict === "diverged") {
          return this.repairFrom(lastId, ev, path.actions.slice(), fired - checked - 1);
        }
        if (tw.verdict === "verified") verifiedNodeIds.push(lastId);
        checked = path.actions.length;
        const humanAt = new Date();
        await this.event("human", { text: ev.text });
        await this.bumpVerified(verifiedNodeIds, path);
        return this.finish("human", humanAt);
      }
      // fragment guard: tiny non-terminal snippets carry no verdict
      if (ev.text.split(/\s+/).length < 4 && !ev.terminal) return null;
      // align to the best-matching remaining hop
      let bestIdx = checked;
      let bestScore = -1;
      for (let j = checked; j < Math.min(fired, path.actions.length); j++) {
        const s = textScore(promptOf.get(path.actions[j].expectNode) ?? "", ev.text);
        if (s > bestScore) {
          bestScore = s;
          bestIdx = j;
        }
      }
      const expectId = path.actions[bestIdx].expectNode;
      const { tw, ev: fullEv } = await this.settleDiverged(expectId, ev);
      if (tw.verdict === "diverged") {
        // diverged vs every remaining hop -> the earliest pending hop is stale
        const staleIdx = checked;
        return this.repairFrom(
          path.actions[staleIdx].expectNode,
          fullEv,
          path.actions.slice(0, staleIdx + 1),
          fired - staleIdx - 1,
        );
      }
      if (tw.verdict === "verified") verifiedNodeIds.push(expectId);
      checked = bestIdx + 1;
      return null;
    };

    while (fired < path.actions.length) {
      await new Promise((r) => setTimeout(r, BURST_GAP_MS));
      // verify-before-fire: drain arrivals BEFORE the next press so a caught
      // divergence stops the burst without stray extra presses (review finding)
      while (this.queue.length && checked < fired) {
        const done = await verifyNext(this.queue.shift()!);
        if (done) return done;
      }
      const action = path.actions[fired];
      await this.event(action.type, { value: action.value, burst: true });
      await this.driver.sendAction(action as MenuAction);
      fired++;
    }
    // Burst done. Await transcripts until the terminal settles.
    for (let waits = 0; waits < path.actions.length + 3; waits++) {
      const ev = await this.nextTranscript();
      if (!ev) return this.finish("timeout", null);
      const done = await verifyNext(ev);
      if (done) return done;
      if (checked >= path.actions.length) break;
    }
    // Everything accounted for but no human greeting — the terminal moved.
    const lastEv = await this.nextTranscript();
    if (lastEv) {
      return this.repairFrom(path.actions[path.actions.length - 1].expectNode, lastEv, path.actions.slice(), 0);
    }
    return this.finish("done", null);
  }

  /** Divergence: decay ONLY the broken limb, then explore from here. Cache invalidates; memory heals. */
  private async repairFrom(
    staleId: string,
    currentMenu: TranscriptEvent,
    keptPrefix: PathAction[],
    pendingFired = 0,
  ): Promise<RunResult> {
    await calls().updateOne({ _id: this.callId }, { $set: { mode: "repair" } });
    const esc = staleId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const decay = await nodes().updateMany(
      { tree: this.tree, _id: { $regex: `^${esc}(\\.|$)` } },
      [
        {
          $set: {
            confidence: { $round: [{ $multiply: ["$confidence", CONFIDENCE.decayFactor] }, 3] },
          },
        },
      ],
    );
    await this.event("divergence", {
      staleNode: staleId,
      decayed: decay.modifiedCount,
      factor: CONFIDENCE.decayFactor,
      keptPrefixSteps: keptPrefix.length,
    });
    // Quiesce: presses fired past the divergence have transcripts queued or in
    // flight — swallow them so exploreFrom never consumes a stale menu (review
    // finding: reproduced off-by-one under Atlas-like latency without this).
    for (let i = 0; i < pendingFired; i++) await this.nextTranscript(1500);
    this.queue.length = 0;
    // We are AT the changed menu; its address (press-path) is staleId's key.
    const staleKey = staleId.split(":")[1];
    this.queue.unshift(currentMenu); // hand the already-heard menu to the explore loop
    return this.exploreFrom(staleKey, keptPrefix);
  }

  private async bumpVerified(nodeIds: string[], path: PathDoc): Promise<void> {
    const now = new Date();
    await nodes().updateMany({ _id: { $in: nodeIds as unknown as string[] } }, [
      {
        $set: {
          confidence: { $min: [1, { $round: [{ $add: ["$confidence", CONFIDENCE.verifyBump] }, 3] }] },
          lastVerified: now,
          expireAt: ttlDate(CONFIDENCE.ttlDaysVerified),
        },
      },
    ]);
    await paths().updateOne(
      { tree: path.tree, goal: path.goal },
      [
        {
          $set: {
            confidence: { $min: [1, { $add: ["$confidence", CONFIDENCE.verifyBump] }] },
            lastVerified: now,
          },
        },
      ],
    );
    await this.event("verified_bump", { nodes: nodeIds.length, bump: CONFIDENCE.verifyBump });
  }
}
