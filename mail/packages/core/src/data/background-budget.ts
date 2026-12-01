import "server-only";

import { eq } from "drizzle-orm";
import {
  consumeBackgroundUsage,
  type BackgroundUsage,
  type BackgroundWork,
} from "../ai/background-budget";
import { getDb } from "../db";
import { aiSettings } from "../db/schema";
import { isDemoMode } from "../env";

type DemoGlobals = typeof globalThis & {
  __redaktDemoBackgroundUsage?: Map<string, BackgroundUsage>;
};

const demoGlobals = globalThis as DemoGlobals;
const demoUsage =
  demoGlobals.__redaktDemoBackgroundUsage ?? new Map<string, BackgroundUsage>();
demoGlobals.__redaktDemoBackgroundUsage = demoUsage;

/**
 * Counts one unit of background AI work against the user's daily allowance.
 * Returns false when the allowance is spent, and nothing is counted.
 */
export async function consumeBackgroundBudget(
  userId: string,
  work: BackgroundWork,
): Promise<boolean> {
  if (isDemoMode()) {
    const result = consumeBackgroundUsage(
      demoUsage.get(userId) ?? { day: null, classify: 0, draft: 0 },
      work,
    );
    demoUsage.set(userId, result.usage);
    return result.allowed;
  }
  return getDb().transaction(async (tx) => {
    // Row lock: concurrent jobs for one user cannot both spend the last unit.
    const [row] = await tx
      .select({
        day: aiSettings.backgroundUsageDay,
        classify: aiSettings.backgroundClassifyCount,
        draft: aiSettings.backgroundDraftCount,
      })
      .from(aiSettings)
      .where(eq(aiSettings.userId, userId))
      .for("update");
    if (!row) return false;
    const result = consumeBackgroundUsage(row, work);
    if (result.allowed) {
      await tx
        .update(aiSettings)
        .set({
          backgroundUsageDay: result.usage.day,
          backgroundClassifyCount: result.usage.classify,
          backgroundDraftCount: result.usage.draft,
        })
        .where(eq(aiSettings.userId, userId));
    }
    return result.allowed;
  });
}

/** Whether a unit of background work would be allowed now, without spending it. */
export async function hasBackgroundBudget(
  userId: string,
  work: BackgroundWork,
): Promise<boolean> {
  if (isDemoMode()) {
    return consumeBackgroundUsage(
      demoUsage.get(userId) ?? { day: null, classify: 0, draft: 0 },
      work,
    ).allowed;
  }
  const [row] = await getDb()
    .select({
      day: aiSettings.backgroundUsageDay,
      classify: aiSettings.backgroundClassifyCount,
      draft: aiSettings.backgroundDraftCount,
    })
    .from(aiSettings)
    .where(eq(aiSettings.userId, userId));
  return Boolean(row) && consumeBackgroundUsage(row!, work).allowed;
}
