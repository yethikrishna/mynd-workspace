export const FOCUS_RATE_LIMIT = 10;
export const FOCUS_RATE_WINDOW_MS = 10 * 60 * 1_000;

export type FocusRateLimitState = {
  count: number;
  windowStartedAt: number;
};

export type FocusRateLimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
  resetAt: Date;
  state: FocusRateLimitState;
};

export function consumeFocusRateLimitState(
  state: FocusRateLimitState | null,
  now = Date.now(),
): FocusRateLimitResult {
  const expired =
    !state || now - state.windowStartedAt >= FOCUS_RATE_WINDOW_MS;
  const current = expired
    ? { count: 0, windowStartedAt: now }
    : state;
  const allowed = current.count < FOCUS_RATE_LIMIT;
  const nextState = allowed
    ? { ...current, count: current.count + 1 }
    : current;
  const resetAt = new Date(current.windowStartedAt + FOCUS_RATE_WINDOW_MS);
  return {
    allowed,
    limit: FOCUS_RATE_LIMIT,
    remaining: Math.max(0, FOCUS_RATE_LIMIT - nextState.count),
    retryAfterSeconds: Math.max(
      1,
      Math.ceil((resetAt.getTime() - now) / 1_000),
    ),
    resetAt,
    state: nextState,
  };
}
