import assert from "node:assert/strict";
import test from "node:test";
import { isFocusNavigationVisible, parseAiSettingsInput } from "./settings.ts";

test("accepts consent-gated feature settings", () => {
  assert.deepEqual(
    parseAiSettingsInput({
      enabled: true,
      composerEnabled: true,
      consent: true,
    }),
    {
      enabled: true,
      composerEnabled: true,
      consent: true,
    },
  );
});

test("requires consent before an AI feature can be enabled", () => {
  for (const features of [
    { enabled: true, composerEnabled: false },
    { enabled: false, composerEnabled: true },
  ]) {
    assert.throws(
      () => parseAiSettingsInput({ ...features, consent: false }),
      /Agree to AI processing/,
    );
  }
});

test("keeps Focus discoverable until disabled settings have been reviewed", () => {
  assert.equal(
    isFocusNavigationVisible({
      enabled: false,
      focusSetupReviewedAt: null,
    }),
    true,
  );
  assert.equal(
    isFocusNavigationVisible({
      enabled: false,
      focusSetupReviewedAt: "2026-09-03T20:00:00.000Z",
    }),
    false,
  );
  assert.equal(
    isFocusNavigationVisible({
      enabled: true,
      focusSetupReviewedAt: "2026-09-03T20:00:00.000Z",
    }),
    true,
  );
});

test("rejects legacy provider credentials and unknown settings", () => {
  for (const input of [
    {
      enabled: false,
      composerEnabled: false,
      consent: false,
      provider: "openai",
    },
    {
      enabled: false,
      composerEnabled: false,
      consent: false,
      apiKey: "secret-key",
    },
    {
      enabled: false,
      composerEnabled: false,
      consent: false,
      baseUrl: "https://example.com",
    },
  ]) {
    assert.throws(() => parseAiSettingsInput(input));
  }
});
