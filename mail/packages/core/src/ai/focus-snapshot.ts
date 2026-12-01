import type { FocusItem, FocusResult } from "./focus";
import type { Thread } from "../mail/types";

/** Deadlines and "waiting" judgments age, so reclassify at least this often. */
export const FOCUS_SNAPSHOT_MAX_AGE_MS = 6 * 60 * 60 * 1000;

export type StoredFocusSnapshot = {
  items: FocusItem[];
  analyzedAt: string;
};

export type ReconciledFocusSnapshot = {
  result: FocusResult;
  /** New mail arrived, a conversation changed, or the result is old. */
  stale: boolean;
};

function sameConversation(stored: Thread, current: Thread) {
  return (
    stored.date === current.date && stored.messageCount === current.messageCount
  );
}

/**
 * Lines up a stored Focus result with the inbox as it is now, without AI.
 * Conversations that left the inbox are dropped and the rest pick up their
 * current read, star and collection state. Anything new or changed marks the
 * result stale so the caller can reclassify in the background.
 */
export function reconcileFocusSnapshot(
  snapshot: StoredFocusSnapshot,
  inbox: readonly Thread[],
  now = Date.now(),
): ReconciledFocusSnapshot {
  const current = new Map(inbox.map((thread) => [thread.id, thread]));
  const stored = new Map(snapshot.items.map((item) => [item.thread.id, item]));

  const items = snapshot.items.flatMap((item) => {
    const thread = current.get(item.thread.id);
    return thread ? [{ ...item, thread }] : [];
  });

  const analyzedAt = Date.parse(snapshot.analyzedAt);
  const stale =
    !Number.isFinite(analyzedAt) ||
    now - analyzedAt > FOCUS_SNAPSHOT_MAX_AGE_MS ||
    inbox.some((thread) => {
      const item = stored.get(thread.id);
      return !item || !sameConversation(item.thread, thread);
    });

  return {
    result: { items, analyzedAt: snapshot.analyzedAt, total: items.length },
    stale,
  };
}

/** Reads a stored snapshot, rejecting anything that is not the expected shape. */
export function parseStoredFocusSnapshot(json: string): StoredFocusSnapshot | null {
  try {
    const value = JSON.parse(json) as Partial<StoredFocusSnapshot> & {
      version?: number;
    };
    if (
      value.version !== 1 ||
      typeof value.analyzedAt !== "string" ||
      !Array.isArray(value.items) ||
      !value.items.every(
        (item) =>
          item &&
          typeof item.category === "string" &&
          typeof item.thread?.id === "string",
      )
    ) {
      return null;
    }
    return { items: value.items, analyzedAt: value.analyzedAt };
  } catch {
    return null;
  }
}

export function serializeFocusSnapshot(result: FocusResult) {
  return JSON.stringify({
    version: 1,
    analyzedAt: result.analyzedAt,
    items: result.items,
  });
}
