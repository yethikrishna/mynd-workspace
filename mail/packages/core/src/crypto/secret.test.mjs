import assert from "node:assert/strict";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import test from "node:test";
import {
  decryptSecret,
  encryptSecret,
  storedSecretNeedsRotation,
} from "./secret.ts";

function withSecrets(values, run) {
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

function encryptLegacy(value, secret) {
  const key = createHash("sha256").update(secret).digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `${iv.toString("hex")}:${cipher.getAuthTag().toString("hex")}:${encrypted.toString("hex")}`;
}

test("requires a dedicated encryption key even when the auth secret exists", () => {
  withSecrets(
    {
      REDAKT_ENCRYPTION_KEYS: undefined,
      BETTER_AUTH_SECRET: "auth-secret-that-is-long-enough-for-testing",
    },
    () =>
      assert.throws(
        () => encryptSecret("mailbox-password"),
        /REDAKT_ENCRYPTION_KEYS is required/,
      ),
  );
});

test("round-trips secrets independently of the auth secret", () => {
  withSecrets(
    {
      REDAKT_ENCRYPTION_KEYS:
        "1:data-encryption-secret-that-is-long-enough",
      BETTER_AUTH_SECRET: "first-auth-secret-that-is-long-enough",
    },
    () => {
      const encrypted = encryptSecret("mailbox-password");
      process.env.BETTER_AUTH_SECRET =
        "different-auth-secret-that-is-long-enough";
      assert.match(encrypted, /^1:/);
      assert.notEqual(encrypted, "mailbox-password");
      assert.equal(decryptSecret(encrypted), "mailbox-password");
      assert.equal(storedSecretNeedsRotation(encrypted), false);
    },
  );
});

test("keeps older dedicated keys readable during rotation", () => {
  withSecrets(
    {
      REDAKT_ENCRYPTION_KEYS:
        "1:first-data-encryption-secret-that-is-long-enough",
    },
    () => {
      const encrypted = encryptSecret("provider-key");
      process.env.REDAKT_ENCRYPTION_KEYS =
        "2:second-data-encryption-secret-that-is-long-enough,1:first-data-encryption-secret-that-is-long-enough";
      assert.equal(decryptSecret(encrypted), "provider-key");
      assert.equal(storedSecretNeedsRotation(encrypted), true);
    },
  );
});

test("reads legacy auth-secret ciphertext for transparent migration", () => {
  const legacyAuthSecret = "legacy-auth-secret-that-is-long-enough";
  withSecrets(
    {
      REDAKT_ENCRYPTION_KEYS:
        "1:data-encryption-secret-that-is-long-enough",
      BETTER_AUTH_SECRET: legacyAuthSecret,
    },
    () => {
      const encrypted = encryptLegacy(
        "legacy-mailbox-password",
        legacyAuthSecret,
      );
      assert.equal(decryptSecret(encrypted), "legacy-mailbox-password");
      assert.equal(storedSecretNeedsRotation(encrypted), true);
    },
  );
});
