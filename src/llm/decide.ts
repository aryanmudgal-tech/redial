/**
 * Explore-mode decision: {goal, transcript} -> {chosen, allOptions}.
 * THE ONLY PLACE AN LLM IS EVER CALLED. Replay never imports this module —
 * zero LLM on warm start is by construction, not by discipline.
 * The ledger increment happens at the call site in machine.ts.
 */
import Anthropic from "@anthropic-ai/sdk";
import { config } from "../config.js";
import { MenuOption } from "../db/schema.js";

export interface Decision {
  options: MenuOption[];
  chosenIndex: number; // -1 = no sensible option (dead-end)
  provider: "anthropic" | "mock";
}

let client: Anthropic | null = null;
const anthropic = () => (client ??= new Anthropic({ apiKey: config.anthropicApiKey }));

const DECIDE_TOOL = {
  name: "menu_decision",
  description: "Report every option this IVR menu announced and which one to take for the goal.",
  input_schema: {
    type: "object" as const,
    properties: {
      options: {
        type: "array",
        items: {
          type: "object",
          properties: {
            label: { type: "string", description: "short label, e.g. 'refills'" },
            actionType: { type: "string", enum: ["dtmf", "utterance"] },
            actionValue: { type: "string", description: "digit to press, or word to say" },
          },
          required: ["label", "actionType", "actionValue"],
        },
      },
      chosenIndex: {
        type: "number",
        description: "index into options of the best choice for the goal; -1 if none fits",
      },
    },
    required: ["options", "chosenIndex"],
  },
};

export async function decide(goal: string, transcript: string): Promise<Decision> {
  if (config.mockLlm || !config.anthropicApiKey) return mockDecide(goal, transcript);

  const msg = await anthropic().messages.create({
    model: config.anthropicModel,
    max_tokens: 700,
    tools: [DECIDE_TOOL],
    tool_choice: { type: "tool", name: "menu_decision" },
    messages: [
      {
        role: "user",
        content:
          `You are navigating a phone IVR menu. Goal: reach "${goal}".\n` +
          `The menu just said:\n"""${transcript}"""\n` +
          `List EVERY option the menu announced (a menu announces all its children — capture them all, ` +
          `including 'say X' speech options as actionType=utterance). Navigation options like ` +
          `"press 0 for the main menu" COUNT as options and must be listed too. ` +
          `Then pick the option that gets closest to the goal. ` +
          `If NO option leads toward the goal but one returns to the main menu, choose that navigation option. ` +
          `Only answer chosenIndex=-1 when there is no goal-ward option AND no way back.`,
      },
    ],
  });
  const tu = msg.content.find((b) => b.type === "tool_use");
  if (!tu || tu.type !== "tool_use") return mockDecide(goal, transcript);
  const input = tu.input as {
    options: unknown;
    chosenIndex: number;
  };
  // Defensive: models occasionally emit an object keyed by index instead of an array
  const rawOptions = Array.isArray(input.options)
    ? input.options
    : input.options && typeof input.options === "object"
      ? Object.values(input.options)
      : [];
  const options: MenuOption[] = rawOptions
    .filter((o): o is { label?: string; actionType?: string; actionValue?: unknown } => !!o && typeof o === "object")
    .map((o) => ({
      label: String(o.label ?? "").slice(0, 80),
      action: {
        type: (o.actionType === "utterance" ? "utterance" : "dtmf") as "dtmf" | "utterance",
        value: String(o.actionValue ?? ""),
      },
      leadsTo: null,
    }))
    .filter((o) => o.action.value);
  // Safety net: if the model listed nothing but the transcript plainly contains
  // pressable options, fall back to the deterministic parser (still one LLM call
  // in the ledger — the call was made; the decision credit goes to the parser).
  if (!options.length) {
    const parsed = mockDecide(goal, transcript);
    if (parsed.options.length) return parsed;
  }
  const chosenIndex =
    Number.isInteger(input.chosenIndex) && input.chosenIndex >= -1 && input.chosenIndex < options.length
      ? input.chosenIndex
      : options.length ? 0 : -1;
  return { options, chosenIndex, provider: "anthropic" };
}

/**
 * Deterministic menu parser for sim/testing (MOCK_LLM=1) — parses
 * "press N for/to X" and "say W" patterns, scores options against the goal.
 * Still counted in the ledger as a decision (labeled provider:"mock").
 */
export function mockDecide(goal: string, transcript: string): Decision {
  const options: MenuOption[] = [];
  const t = transcript.replace(/\s+/g, " ");

  // "Press 1 for refills" / "For refills, press 1" / "To talk to a pharmacist, press 3" / "press 4 for Hindi"
  const pressAfter = /press (\d)[,.]? (?:for|to|agar)? ?([^.]*)/gi;
  let m: RegExpExecArray | null;
  while ((m = pressAfter.exec(t))) {
    const label = (m[2] || "").trim().toLowerCase().replace(/[.,].*$/, "").slice(0, 60);
    if (label) options.push({ label, action: { type: "dtmf", value: m[1] }, leadsTo: null });
  }
  const pressBefore = /(?:for|to hear|to|hindi ke liye,?) ([^.,]{2,60})[,.]? press (\d)/gi;
  while ((m = pressBefore.exec(t))) {
    const label = m[1].trim().toLowerCase();
    if (!options.some((o) => o.action.value === m![2])) {
      options.push({ label, action: { type: "dtmf", value: m[2] }, leadsTo: null });
    }
  }
  // Hindi: "Refill ke liye ek dabaayen" (ek=1, do=2)
  const hindiDigits: Record<string, string> = { ek: "1", do: "2", teen: "3", chaar: "4" };
  const hindi = /([a-z ]{3,40}?) ke liye (ek|do|teen|chaar) dabaayen/gi;
  while ((m = hindi.exec(t))) {
    const d = hindiDigits[m[2].toLowerCase()];
    if (d && !options.some((o) => o.action.value === d)) {
      options.push({ label: m[1].trim().toLowerCase(), action: { type: "dtmf", value: d }, leadsTo: null });
    }
  }
  // "say refills at any time" / "just say refills"
  const sayKw = /say ([a-z]+)/gi;
  while ((m = sayKw.exec(t))) {
    const kw = m[1].toLowerCase();
    if (!["refills", "representative", "agent", "operator"].includes(kw)) continue;
    if (!options.some((o) => o.action.type === "utterance" && o.action.value === kw)) {
      options.push({ label: `say ${kw}`, action: { type: "utterance", value: kw }, leadsTo: null });
    }
  }

  // score against goal: word overlap + light synonyms
  const goalWords = new Set(goal.toLowerCase().split(/\W+/).filter(Boolean));
  const synonyms: Record<string, string[]> = {
    pharmacist: ["pharmacist", "pharmacy", "medication", "member"],
    refills: ["refill", "refills", "prescription", "prescriptions"],
    human: ["pharmacist", "representative", "agent", "member"],
  };
  const expand = new Set<string>(goalWords);
  for (const w of goalWords) for (const s of synonyms[w] ?? []) expand.add(s);
  let best = -1;
  let bestScore = 0;
  options.forEach((o, i) => {
    const words = o.label.toLowerCase().split(/\W+/);
    let score = words.filter((w) => expand.has(w)).length;
    if (o.action.type === "utterance") score -= 0.25; // prefer deterministic dtmf when tied
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  });
  // No goal-ward option: take a navigation option back to the main menu if one
  // exists (backtracking during repair on remapped trees); else give up (-1).
  if (best < 0) {
    best = options.findIndex((o) => /\b(main menu|go back|return|previous)\b/i.test(o.label));
  }
  return { options, chosenIndex: best, provider: "mock" };
}
