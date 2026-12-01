import type { ComposeSuggestion } from "../ai/compose";

export const replyOutcomes = [
  "sent_as_is",
  "sent_edited",
  "discarded",
  "ignored",
  "manual_reply",
] as const;
export type ReplyOutcome = (typeof replyOutcomes)[number];

/** A sent reply this similar to the prepared one counts as used as is. */
export const SENT_AS_IS_SIMILARITY = 0.9;

/** Consecutive unused drafts for one sender before drafting stops. */
export const SUPPRESS_AFTER_UNUSED = 3;

export function suggestionText(suggestion: ComposeSuggestion) {
  return suggestion.blocks
    .map((block) => block.runs.map((run) => run.text).join(""))
    .join("\n");
}

function words(text: string) {
  return text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];
}

/** Word-overlap similarity (Dice coefficient over word counts), 0 to 1. */
export function replySimilarity(prepared: string, sent: string) {
  const left = words(prepared);
  const right = words(sent);
  if (left.length === 0 && right.length === 0) return 1;
  if (left.length === 0 || right.length === 0) return 0;
  const counts = new Map<string, number>();
  for (const word of left) counts.set(word, (counts.get(word) ?? 0) + 1);
  let shared = 0;
  for (const word of right) {
    const count = counts.get(word) ?? 0;
    if (count > 0) {
      shared += 1;
      counts.set(word, count - 1);
    }
  }
  return (2 * shared) / (left.length + right.length);
}

export function sentOutcome(similarity: number): ReplyOutcome {
  return similarity >= SENT_AS_IS_SIMILARITY ? "sent_as_is" : "sent_edited";
}

/**
 * Stops drafting for a sender after several unused drafts in a row. Any
 * reply the owner sends to them, drafted or not, starts the count over.
 * `outcomes` is newest first.
 */
export function isSenderSuppressed(outcomes: readonly ReplyOutcome[]) {
  let unused = 0;
  for (const outcome of outcomes) {
    if (outcome === "discarded" || outcome === "ignored") unused += 1;
    else break;
    if (unused >= SUPPRESS_AFTER_UNUSED) return true;
  }
  return false;
}

export type ReplyOutcomeCounts = Record<ReplyOutcome, number>;

/** Share of prepared replies the owner sent, edited or not. */
export function usedReplyRate(counts: ReplyOutcomeCounts) {
  const used = counts.sent_as_is + counts.sent_edited;
  const prepared = used + counts.discarded + counts.ignored;
  return prepared === 0 ? null : used / prepared;
}
