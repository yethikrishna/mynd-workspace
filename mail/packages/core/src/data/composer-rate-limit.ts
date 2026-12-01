import "server-only";

import { and, eq, isNull, lt, lte, or, sql } from "drizzle-orm";
import {
  COMPOSER_RATE_LIMIT,
  COMPOSER_RATE_WINDOW_MS,
  consumeComposerRateLimitState,
  type ComposerRateLimitResult,
  type ComposerRateLimitState,
} from "../ai/composer-rate-limit";
import { getDb } from "../db";
import { aiSettings } from "../db/schema";
import { isDemoMode } from "../env";
import type { SessionUser } from "../session-user";

type DemoGlobals = typeof globalThis & {
  __redaktDemoComposerRateLimits?: Map<string, ComposerRateLimitState>;
};

const demoGlobals = globalThis as DemoGlobals;
const demoRateLimits =
  demoGlobals.__redaktDemoComposerRateLimits ??
  new Map<string, ComposerRateLimitState>();
demoGlobals.__redaktDemoComposerRateLimits = demoRateLimits;

function resultFromStoredState(
  allowed: boolean,
  state: ComposerRateLimitState,
  now: number,
): ComposerRateLimitResult {
  const resetAt = new Date(state.windowStartedAt + COMPOSER_RATE_WINDOW_MS);
  return {
    allowed,
    limit: COMPOSER_RATE_LIMIT,
    remaining: Math.max(0, COMPOSER_RATE_LIMIT - state.count),
    retryAfterSeconds: Math.max(
      1,
      Math.ceil((resetAt.getTime() - now) / 1_000),
    ),
    resetAt,
    state,
  };
}

export async function consumeComposerRateLimit(
  user: SessionUser,
): Promise<ComposerRateLimitResult> {
  const now = Date.now();
  if (isDemoMode()) {
    const result = consumeComposerRateLimitState(
      demoRateLimits.get(user.id) ?? null,
      now,
    );
    demoRateLimits.set(user.id, result.state);
    return result;
  }

  const nowDate = new Date(now);
  const cutoff = new Date(now - COMPOSER_RATE_WINDOW_MS);
  const [updated] = await getDb()
    .update(aiSettings)
    .set({
      composerRequestCount: sql<number>`case
        when ${aiSettings.composerWindowStartedAt} is null
          or ${aiSettings.composerWindowStartedAt} <= ${cutoff}
        then 1
        else ${aiSettings.composerRequestCount} + 1
      end`,
      composerWindowStartedAt: sql<Date>`case
        when ${aiSettings.composerWindowStartedAt} is null
          or ${aiSettings.composerWindowStartedAt} <= ${cutoff}
        then ${nowDate}
        else ${aiSettings.composerWindowStartedAt}
      end`,
    })
    .where(
      and(
        eq(aiSettings.userId, user.id),
        or(
          isNull(aiSettings.composerWindowStartedAt),
          lte(aiSettings.composerWindowStartedAt, cutoff),
          lt(aiSettings.composerRequestCount, COMPOSER_RATE_LIMIT),
        ),
      ),
    )
    .returning({
      count: aiSettings.composerRequestCount,
      windowStartedAt: aiSettings.composerWindowStartedAt,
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
      count: aiSettings.composerRequestCount,
      windowStartedAt: aiSettings.composerWindowStartedAt,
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
    { count: COMPOSER_RATE_LIMIT, windowStartedAt: now },
    now,
  );
}
