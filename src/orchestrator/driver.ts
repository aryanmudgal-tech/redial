/**
 * Phone-leg abstraction. TwilioDriver drives a real call (laptop runtime);
 * SimDriver walks the ACTIVE gym_trees topology in-process — same code path
 * through the orchestrator, honestly labeled (calls.sim=true, UI badge).
 * SIM is also the stage-survives-anything fallback (design §10).
 */
import { EventEmitter } from "node:events";
import { MenuAction } from "../db/schema.js";
import { getActiveTree, resolveInput } from "../gym/gym.js";

export interface TranscriptEvent {
  text: string; // stabilized transcript of the menu prompt we just heard
  lang?: string;
  terminal?: "human" | "voicemail" | "dead-end"; // sim knows; real path infers via heuristics
}

export interface CallDriver extends EventEmitter {
  /** place the call; resolves when the leg is established */
  dial(): Promise<void>;
  /** press digits / speak an utterance */
  sendAction(action: MenuAction): Promise<void>;
  hangup(): Promise<void>;
  readonly sim: boolean;
}

/** Walks gym_trees directly. Emits "transcript" (TranscriptEvent) and "ended". */
export class SimDriver extends EventEmitter implements CallDriver {
  readonly sim = true;
  private nodeKey = "root";
  private alive = false;
  /** ms between action and the next menu's transcript (stage pacing) */
  constructor(private promptDelayMs = 250) {
    super();
  }

  async dial(): Promise<void> {
    this.alive = true;
    setTimeout(() => this.emitNode(), this.promptDelayMs);
  }

  private async emitNode(): Promise<void> {
    if (!this.alive) return;
    const tree = await getActiveTree(); // re-read: SHUFFLE mid-flight diverges like reality
    const node = tree.topology[this.nodeKey] ?? tree.topology.root;
    const ev: TranscriptEvent = { text: node.say, lang: node.lang, terminal: node.terminal };
    this.emit("transcript", ev);
    if (node.terminal && node.terminal !== "human") {
      this.alive = false;
      this.emit("ended");
    }
  }

  async sendAction(action: MenuAction): Promise<void> {
    if (!this.alive) return;
    const tree = await getActiveTree();
    const node = tree.topology[this.nodeKey] ?? tree.topology.root;
    const digits = action.type === "dtmf" ? action.value : undefined;
    const speech = action.type === "utterance" ? action.value : undefined;
    const next = resolveInput(node, digits, speech);
    if (next && tree.topology[next]) {
      this.nodeKey = next;
    } // unrecognized input: stay (gym re-prompts; transcript re-emits same node)
    setTimeout(() => this.emitNode(), this.promptDelayMs);
  }

  async hangup(): Promise<void> {
    this.alive = false;
    this.emit("ended");
  }
}
