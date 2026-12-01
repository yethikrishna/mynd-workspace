import assert from "node:assert/strict";
import test from "node:test";
import {
  COMPOSER_RATE_LIMIT,
  COMPOSER_RATE_WINDOW_MS,
  consumeComposerRateLimitState,
} from "./composer-rate-limit.ts";

test("limits Smart Compose requests within a fixed window", () => {
  let state = null;
  for (let request = 1; request <= COMPOSER_RATE_LIMIT; request += 1) {
    const result = consumeComposerRateLimitState(state, 1_000);
    assert.equal(result.allowed, true);
    state = result.state;
  }

  const blocked = consumeComposerRateLimitState(state, 1_001);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.equal(blocked.retryAfterSeconds, 600);
});

test("refreshes the Smart Compose allowance after the window", () => {
  const result = consumeComposerRateLimitState(
    { count: COMPOSER_RATE_LIMIT, windowStartedAt: 1_000 },
    1_000 + COMPOSER_RATE_WINDOW_MS,
  );

  assert.equal(result.allowed, true);
  assert.equal(result.state.count, 1);
  assert.equal(result.remaining, COMPOSER_RATE_LIMIT - 1);
});
