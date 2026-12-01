import type { FocusItem } from "../ai/focus";

/** A conversation waiting on someone else this long deserves a nudge. */
export const FOLLOW_UP_AFTER_DAYS = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Days a "waiting" conversation has gone without a reply, once that is long
 * enough to follow up. Null otherwise.
 */
export function followUpDays(
  item: Pick<FocusItem, "category" | "thread">,
  now = Date.now(),
): number | null {
  if (item.category !== "waiting") return null;
  const last = Date.parse(item.thread.date);
  if (!Number.isFinite(last)) return null;
  const days = Math.floor((now - last) / DAY_MS);
  return days >= FOLLOW_UP_AFTER_DAYS ? days : null;
}
