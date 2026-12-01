export const COMPOSER_RATE_LIMIT = 100;
export const COMPOSER_RATE_WINDOW_MS = 10 * 60 * 1_000;

export type ComposerRateLimitState = {
  count: number;
  windowStartedAt: number;
};

export type ComposerRateLimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
  resetAt: Date;
  state: ComposerRateLimitState;
};

export function consumeComposerRateLimitState(
  state: ComposerRateLimitState | null,
  now = Date.now(),
): ComposerRateLimitResult {
  const expired =
    !state || now - state.windowStartedAt >= COMPOSER_RATE_WINDOW_MS;
  const current = expired ? { count: 0, windowStartedAt: now } : state;
  const allowed = current.count < COMPOSER_RATE_LIMIT;
  const nextState = allowed
    ? { ...current, count: current.count + 1 }
    : current;
  const resetAt = new Date(
    current.windowStartedAt + COMPOSER_RATE_WINDOW_MS,
  );
  return {
    allowed,
    limit: COMPOSER_RATE_LIMIT,
    remaining: Math.max(0, COMPOSER_RATE_LIMIT - nextState.count),
    retryAfterSeconds: Math.max(
      1,
      Math.ceil((resetAt.getTime() - now) / 1_000),
    ),
    resetAt,
    state: nextState,
  };
}
