import assert from "node:assert/strict";
import test from "node:test";
import {
  areGoogleCtasEnabled,
  getAppUrl,
  isDemoSandboxMode,
} from "./env.ts";

function withEnvironment(values, run) {
  const previous = Object.fromEntries(
    Object.keys(values).map((key) => [key, process.env[key]]),
  );
  try {
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    run();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("requires a canonical app origin in live mode", () => {
  withEnvironment(
    { DEMO_MODE: "false", BETTER_AUTH_URL: undefined },
    () => assert.throws(() => getAppUrl(), /is required/),
  );
  withEnvironment(
    {
      DEMO_MODE: "false",
      BETTER_AUTH_URL: "https://redakt-staging.up.railway.app/callback",
    },
    () => assert.throws(() => getAppUrl(), /without a path/),
  );
});

test("normalizes configured origins and keeps the demo-only local default", () => {
  withEnvironment(
    {
      DEMO_MODE: "false",
      BETTER_AUTH_URL: "https://redakt-staging.up.railway.app/",
    },
    () =>
      assert.equal(
        getAppUrl(),
        "https://redakt-staging.up.railway.app",
      ),
  );
  withEnvironment(
    { DEMO_MODE: undefined, BETTER_AUTH_URL: undefined },
    () => assert.equal(getAppUrl(), "http://localhost:3000"),
  );
});

test("gates production Google CTAs while retaining configured non-production flows", () => {
  const credentials = {
    DEMO_MODE: "false",
    GOOGLE_CLIENT_ID: "client-id",
    GOOGLE_CLIENT_SECRET: "client-secret",
  };

  withEnvironment(
    {
      ...credentials,
      BETTER_AUTH_URL: "https://redakt.app",
      GOOGLE_CTA_ENABLED: undefined,
    },
    () => assert.equal(areGoogleCtasEnabled(), false),
  );
  withEnvironment(
    {
      ...credentials,
      BETTER_AUTH_URL: "https://redakt.app",
      GOOGLE_CTA_ENABLED: "true",
    },
    () => assert.equal(areGoogleCtasEnabled(), true),
  );
  withEnvironment(
    {
      ...credentials,
      BETTER_AUTH_URL: "https://redakt-staging.up.railway.app",
    },
    () => assert.equal(areGoogleCtasEnabled(), true),
  );
  withEnvironment(
    {
      ...credentials,
      BETTER_AUTH_URL: "http://localhost:3000",
      GOOGLE_CLIENT_SECRET: undefined,
    },
    () => assert.equal(areGoogleCtasEnabled(), false),
  );
});

test("enables the disposable sandbox only inside demo mode", () => {
  withEnvironment(
    { DEMO_MODE: "true", DEMO_SANDBOX_MODE: "true" },
    () => assert.equal(isDemoSandboxMode(), true),
  );
  withEnvironment(
    { DEMO_MODE: "false", DEMO_SANDBOX_MODE: "true" },
    () => assert.equal(isDemoSandboxMode(), false),
  );
  withEnvironment(
    { DEMO_MODE: "true", DEMO_SANDBOX_MODE: undefined },
    () => assert.equal(isDemoSandboxMode(), false),
  );
});
