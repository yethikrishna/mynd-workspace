import "server-only";

import { and, eq, isNull, lt, lte, or, sql } from "drizzle-orm";
import {
  consumeFocusRateLimitState,
  FOCUS_RATE_LIMIT,
  FOCUS_RATE_WINDOW_MS,
  type FocusRateLimitResult,
  type FocusRateLimitState,
} from "../ai/focus-rate-limit";
import { getDb } from "../db";
import { aiSettings } from "../db/schema";
import { isDemoMode } from "../env";
import type { SessionUser } from "../session-user";

type DemoGlobals = typeof globalThis & {
  __redaktDemoFocusRateLimits?: Map<string, FocusRateLimitState>;
};

const demoGlobals = globalThis as DemoGlobals;
const demoRateLimits =
  demoGlobals.__redaktDemoFocusRateLimits ??
  new Map<string, FocusRateLimitState>();
demoGlobals.__redaktDemoFocusRateLimits = demoRateLimits;

function resultFromStoredState(
  allowed: boolean,
  state: FocusRateLimitState,
  now: number,
): FocusRateLimitResult {
  const resetAt = new Date(state.windowStartedAt + FOCUS_RATE_WINDOW_MS);
  return {
    allowed,
    limit: FOCUS_RATE_LIMIT,
    remaining: Math.max(0, FOCUS_RATE_LIMIT - state.count),
    retryAfterSeconds: Math.max(
      1,
      Math.ceil((resetAt.getTime() - now) / 1_000),
    ),
    resetAt,
    state,
  };
}

export async function consumeFocusRateLimit(
  user: SessionUser,
): Promise<FocusRateLimitResult> {
  const now = Date.now();
  if (isDemoMode()) {
    const result = consumeFocusRateLimitState(
      demoRateLimits.get(user.id) ?? null,
      now,
    );
    demoRateLimits.set(user.id, result.state);
    return result;
  }

  const nowDate = new Date(now);
  const cutoff = new Date(now - FOCUS_RATE_WINDOW_MS);
  const [updated] = await getDb()
    .update(aiSettings)
    .set({
      focusRequestCount: sql<number>`case
        when ${aiSettings.focusWindowStartedAt} is null
          or ${aiSettings.focusWindowStartedAt} <= ${cutoff}
        then 1
        else ${aiSettings.focusRequestCount} + 1
      end`,
      focusWindowStartedAt: sql<Date>`case
        when ${aiSettings.focusWindowStartedAt} is null
          or ${aiSettings.focusWindowStartedAt} <= ${cutoff}
        then ${nowDate}
        else ${aiSettings.focusWindowStartedAt}
      end`,
    })
    .where(
      and(
        eq(aiSettings.userId, user.id),
        or(
          isNull(aiSettings.focusWindowStartedAt),
          lte(aiSettings.focusWindowStartedAt, cutoff),
          lt(aiSettings.focusRequestCount, FOCUS_RATE_LIMIT),
        ),
      ),
    )
    .returning({
      count: aiSettings.focusRequestCount,
      windowStartedAt: aiSettings.focusWindowStartedAt,
    });

  if (updated?.windowStartedAt) {
    return resultFromStoredState(
      true,
      {
        count: updated.count,
        windowStartedAt: updated.windowStartedAt.getTime(),
      },
      now,
    );
  }

  const [current] = await getDb()
    .select({
      count: aiSettings.focusRequestCount,
      windowStartedAt: aiSettings.focusWindowStartedAt,
    })
    .from(aiSettings)
    .where(eq(aiSettings.userId, user.id));
  if (current?.windowStartedAt) {
    return resultFromStoredState(
      false,
      {
        count: current.count,
        windowStartedAt: current.windowStartedAt.getTime(),
      },
      now,
    );
  }

  return resultFromStoredState(
    false,
    { count: FOCUS_RATE_LIMIT, windowStartedAt: now },
    now,
  );
}
