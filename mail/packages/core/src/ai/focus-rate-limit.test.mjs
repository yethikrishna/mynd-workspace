import assert from "node:assert/strict";
import test from "node:test";
import {
  consumeFocusRateLimitState,
  FOCUS_RATE_LIMIT,
  FOCUS_RATE_WINDOW_MS,
} from "./focus-rate-limit.ts";

test("allows ten Focus analyses within one fixed window", () => {
  let state = null;
  for (let request = 1; request <= FOCUS_RATE_LIMIT; request += 1) {
    const result = consumeFocusRateLimitState(state, 1_000);
    assert.equal(result.allowed, true);
    assert.equal(result.remaining, FOCUS_RATE_LIMIT - request);
    state = result.state;
  }

  const blocked = consumeFocusRateLimitState(state, 1_001);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.equal(blocked.state.count, FOCUS_RATE_LIMIT);
  assert.equal(blocked.retryAfterSeconds, 600);
});

test("starts a fresh allowance when the window expires", () => {
  const previous = {
    count: FOCUS_RATE_LIMIT,
    windowStartedAt: 1_000,
  };
  const result = consumeFocusRateLimitState(
    previous,
    1_000 + FOCUS_RATE_WINDOW_MS,
  );

  assert.equal(result.allowed, true);
  assert.equal(result.state.count, 1);
  assert.equal(result.remaining, FOCUS_RATE_LIMIT - 1);
  assert.equal(result.state.windowStartedAt, 1_000 + FOCUS_RATE_WINDOW_MS);
});
