/**
 * Divergence tripwire (design §4). PRIMARY signal = expected-node id + text
 * match — this alone carries a warm call. The Atlas $vectorSearch/autoEmbed
 * layer ENRICHES (semantic tolerance + scoreDetails provenance) and degrades
 * gracefully: any vector failure -> text score. Vectors NEVER gate replay.
 */
import { nodes } from "../db/client.js";
import { config } from "../config.js";
import { THRESHOLDS, VECTOR_INDEX_NAME } from "../db/schema.js";

export type Verdict = "verified" | "reworded" | "diverged";

export interface TripwireResult {
  score: number;
  method: "vector" | "text";
  verdict: Verdict;
  scoreDetails?: unknown;
}

const normalize = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);

/** Sørensen–Dice over token multisets — robust to reorderings/fillers. */
export function textScore(a: string, b: string): number {
  const ta = normalize(a);
  const tb = normalize(b);
  if (!ta.length || !tb.length) return 0;
  const counts = new Map<string, number>();
  for (const w of ta) counts.set(w, (counts.get(w) ?? 0) + 1);
  let overlap = 0;
  for (const w of tb) {
    const c = counts.get(w) ?? 0;
    if (c > 0) {
      overlap++;
      counts.set(w, c - 1);
    }
  }
  return (2 * overlap) / (ta.length + tb.length);
}

export function classify(score: number): Verdict {
  if (score >= THRESHOLDS.verified) return "verified";
  if (score >= THRESHOLDS.reworded) return "reworded";
  return "diverged";
}

/** Atlas $vectorSearch with autoEmbed (raw-text query), filtered to the expected node. */
async function vectorScore(
  expectNodeId: string,
  tree: string,
  transcript: string,
): Promise<{ score: number; scoreDetails?: unknown } | null> {
  if (config.localMode) return null;
  try {
    const res = await nodes()
      .aggregate([
        {
          $vectorSearch: {
            index: VECTOR_INDEX_NAME,
            path: "promptText",
            query: transcript, // autoEmbed embeds the query server-side
            numCandidates: 10,
            limit: 1,
            filter: { tree, _id: expectNodeId },
          },
        },
        {
          $project: {
            score: { $meta: "vectorSearchScore" },
            details: { $meta: "scoreDetails" },
          },
        },
      ])
      .toArray();
    if (!res.length) return { score: 0 };
    return { score: res[0].score as number, scoreDetails: res[0].details };
  } catch {
    return null; // index absent/lagging/unsupported -> enrichment unavailable, never fatal
  }
}

/**
 * Score the live transcript against the remembered promptText of the node we
 * expect to be at. Text first (always available); vector refines when present.
 */
export async function tripwire(
  expectNodeId: string,
  tree: string,
  rememberedPrompt: string,
  transcript: string,
): Promise<TripwireResult> {
  const tScore = textScore(rememberedPrompt, transcript);
  // Strong text match needs no help — number+text carries the call (design §7.8)
  if (classify(tScore) === "verified") {
    return { score: tScore, method: "text", verdict: "verified" };
  }
  const v = await vectorScore(expectNodeId, tree, transcript);
  if (v !== null) {
    // The vector refines ambiguity but must CORROBORATE, never overrule, the
    // text layer: Atlas cosine scores are floored ~0.5+ for any same-domain
    // prompt, so a decisive structural mismatch (low Dice) stays diverged —
    // otherwise a generic similarity could suppress real divergence and let
    // "reworded" overwrite memory with the wrong menu (review finding).
    if (tScore >= 0.5) {
      const score = Math.max(tScore, v.score);
      return { score, method: "vector", verdict: classify(score), scoreDetails: v.scoreDetails };
    }
    return { score: tScore, method: "text", verdict: classify(tScore), scoreDetails: v.scoreDetails };
  }
  return { score: tScore, method: "text", verdict: classify(tScore) };
}
