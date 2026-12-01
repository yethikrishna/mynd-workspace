import { createHash } from "node:crypto";
import type { Thread } from "../mail/types";

/** Reclassify a conversation at least this often, even when it is unchanged. */
export const INSIGHT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * Identifies the state of a conversation that classification depends on: a
 * new message changes it, reading or starring does not.
 */
export function threadFingerprint(thread: Pick<Thread, "id" | "date" | "messageCount">) {
  return createHash("sha256")
    .update(`${thread.id}\n${thread.date}\n${thread.messageCount}`)
    .digest("base64url")
    .slice(0, 22);
}

export function needsUnderstanding(
  thread: Pick<Thread, "id" | "date" | "messageCount">,
  insight: { fingerprint: string; analyzedAt: Date } | undefined,
  now = Date.now(),
) {
  return (
    !insight ||
    insight.fingerprint !== threadFingerprint(thread) ||
    now - insight.analyzedAt.getTime() > INSIGHT_MAX_AGE_MS
  );
}
