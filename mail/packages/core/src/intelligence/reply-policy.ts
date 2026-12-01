import type { PreparedReplyState } from "../data/prepared-replies";

/** Draft only when the model is at least this sure a reply is owed. */
export const REPLY_PROBABILITY_THRESHOLD = 0.7;

export type ReplyPlan =
  | { draft: true }
  | {
      draft: false;
      reason:
        | "no_signal"
        | "unlikely"
        | "suppressed"
        | "prepared"
        | "dismissed"
        | "used";
    };

/**
 * Decides from stored data alone whether a conversation should get a
 * prepared reply. A reply the user dismissed or used is not redrafted until
 * a new message changes the conversation.
 */
export function planReply({
  replyProbability,
  fingerprint,
  existing,
  suppressed,
  threshold = REPLY_PROBABILITY_THRESHOLD,
}: {
  replyProbability: number | null;
  fingerprint: string;
  existing: PreparedReplyState | undefined;
  suppressed: boolean;
  threshold?: number;
}): ReplyPlan {
  if (replyProbability === null) return { draft: false, reason: "no_signal" };
  if (replyProbability < threshold) return { draft: false, reason: "unlikely" };
  if (existing?.fingerprint === fingerprint) {
    return {
      draft: false,
      reason:
        existing.status === "dismissed"
          ? "dismissed"
          : existing.status === "used"
            ? "used"
            : "prepared",
    };
  }
  if (suppressed) return { draft: false, reason: "suppressed" };
  return { draft: true };
}
