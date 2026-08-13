/**
 * FROZEN SCHEMA — design doc §3 (docs/superpowers/specs/2026-08-13-redial-design.md).
 * Do not change shapes after hour 1. Every subsystem reads these.
 */

export type ActionType = "dtmf" | "utterance";

export interface MenuAction {
  type: ActionType;
  value: string; // digit(s) for dtmf, keyword for utterance ("representative")
}

export interface MenuOption {
  label: string;
  action: MenuAction;
  leadsTo: string | null; // node _id, or null until descended
}

export type Outcome = null | "human" | "voicemail" | "dead-end";

/** nodes — one doc per IVR menu state. _id = `${treeKey}:${nodeKey}` e.g. "t14155550142:root" */
export interface NodeDoc {
  _id: string;
  tree: string; // phone number IS the tree id, e.g. "+14155550142"
  promptText: string;
  options: MenuOption[];
  outcome: Outcome;
  confidence: number; // rises on verified replay (+0.05 cap 1), decays on mismatch (*0.4)
  learnedAt: Date;
  lastVerified: Date;
  viaCall: string;
  expireAt: Date; // TTL: unverified/stale nodes rot; pushed out on verify
  /** provenance of the most recent tripwire check (UI provenance card) */
  lastCheck?: {
    at: Date;
    score: number;
    method: "vector" | "text";
    verdict: "verified" | "reworded" | "diverged";
    scoreDetails?: unknown;
  };
}

export interface PathAction extends MenuAction {
  expectNode: string; // node _id we expect to be at after firing this action
}

/** paths — the muscle memory. Replay reads exactly ONE of these. */
export interface PathDoc {
  _id?: unknown;
  tree: string;
  goal: string;
  actions: PathAction[];
  confidence: number;
  stats: { llmCalls: number; seconds: number };
  learnedAt: Date;
  lastVerified: Date;
  viaCall: string;
}

export type CallMode = "explore" | "replay" | "repair";

export interface CallEvent {
  t: Date;
  kind: string; // greeting|transcript|llm_decision|dtmf|utterance|node_write|tripwire|divergence|human|path_saved|...
  data?: unknown;
}

/** calls — instrumentation ledger. The honest LLM counter lives here. */
export interface CallDoc {
  _id: string; // call_001, call_002, ...
  tree: string;
  goal: string;
  mode: CallMode;
  llmCalls: number; // REAL instrumentation — incremented at the single LLM call site only
  sim: boolean; // honest labeling: true when the phone leg was simulated
  startedAt: Date;
  greetingAt?: Date;
  humanAt?: Date;
  events: CallEvent[];
}

/** Gym topology node (the synthetic IVR the demo calls) */
export interface GymNode {
  say: string;
  lang?: string; // e.g. "hi-IN" for the Hindi branch
  options?: Record<string, string>; // DTMF digit -> nodeKey
  utterances?: Record<string, string>; // spoken keyword -> nodeKey ("refills")
  terminal?: "human" | "voicemail" | "dead-end";
}

export type GymPool = "A" | "B" | "C" | "D";

/** gym_trees — the Gym's own DB-driven topology (SHUFFLE flips `active`) */
export interface GymTreeDoc {
  _id: string; // gymA..gymD
  pool: GymPool;
  active: boolean;
  topology: Record<string, GymNode>; // keyed by nodeKey, "root" is entry
}

export const COLLECTIONS = {
  nodes: "nodes",
  paths: "paths",
  calls: "calls",
  gymTrees: "gym_trees",
} as const;

export const VECTOR_INDEX_NAME = "nodes_prompt_vec";

/** Tripwire thresholds — design §4. Tuned against Gym rewordings. */
export const THRESHOLDS = {
  verified: 0.9, // >= : same menu
  reworded: 0.75, // [0.75, 0.9): reworded same menu — keep path, update promptText, confidence holds
  // < 0.75: structural change -> repair
} as const;

export const CONFIDENCE = {
  verifyBump: 0.05,
  decayFactor: 0.4,
  initial: 0.6,
  ttlDaysUnverified: 3,
  ttlDaysVerified: 14,
} as const;

export const nodeId = (tree: string, nodeKey: string) =>
  `t${tree.replace(/^\+/, "")}:${nodeKey}`;

export const ttlDate = (days: number) =>
  new Date(Date.now() + days * 24 * 60 * 60 * 1000);
