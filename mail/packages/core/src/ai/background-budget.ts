export type BackgroundWork = "classify" | "draft";

/** Daily background AI allowance per user, separate from in-app rate limits. */
export const BACKGROUND_DAILY_LIMITS: Record<BackgroundWork, number> = {
  classify: 60,
  draft: 30,
};

export type BackgroundUsage = {
  day: string | null;
  classify: number;
  draft: number;
};

export function usageDay(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

/** Counts one unit of background work if today's allowance has room. */
export function consumeBackgroundUsage(
  usage: BackgroundUsage,
  work: BackgroundWork,
  now = new Date(),
): { allowed: boolean; usage: BackgroundUsage } {
  const today = usageDay(now);
  const current =
    usage.day === today ? usage : { day: today, classify: 0, draft: 0 };
  if (current[work] >= BACKGROUND_DAILY_LIMITS[work]) {
    return { allowed: false, usage: current };
  }
  return { allowed: true, usage: { ...current, [work]: current[work] + 1 } };
}
