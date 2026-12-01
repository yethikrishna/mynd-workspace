import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

type EncryptionKey = {
  version: string;
  key: Buffer;
};

const VERSION_PATTERN = /^[1-9][0-9]*$/;

function deriveKey(secret: string) {
  return createHash("sha256").update(secret).digest();
}

function encryptionKeys(): EncryptionKey[] {
  const configured = process.env.REDAKT_ENCRYPTION_KEYS?.trim();
  if (!configured) {
    throw new Error(
      "REDAKT_ENCRYPTION_KEYS is required to encrypt stored secrets.",
    );
  }

  const seen = new Set<string>();
  return configured.split(",").map((entry) => {
    const separator = entry.indexOf(":");
    const version = entry.slice(0, separator).trim();
    const secret = entry.slice(separator + 1).trim();
    if (
      separator < 1 ||
      !VERSION_PATTERN.test(version) ||
      secret.length < 32 ||
      seen.has(version)
    ) {
      throw new Error(
        "REDAKT_ENCRYPTION_KEYS must contain unique version:key entries with keys of at least 32 characters.",
      );
    }
    seen.add(version);
    return { version, key: deriveKey(secret) };
  });
}

function legacyKey() {
  const secret = process.env.BETTER_AUTH_SECRET?.trim();
  if (!secret) {
    throw new Error(
      "BETTER_AUTH_SECRET is required to decrypt a legacy stored secret.",
    );
  }
  return deriveKey(secret);
}

function decryptWithKey(
  key: Buffer,
  ivHex: string,
  tagHex: string,
  dataHex: string,
) {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(ivHex, "hex"),
  );
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  return Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]).toString("utf8");
}

export function encryptSecret(value: string) {
  const current = encryptionKeys()[0];
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", current.key, iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${current.version}:${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptSecret(payload: string) {
  const parts = payload.split(":");
  if (parts.length === 4) {
    const [version, ivHex, tagHex, dataHex] = parts;
    const encryptionKey = encryptionKeys().find(
      (entry) => entry.version === version,
    );
    if (!encryptionKey) {
      throw new Error(
        `No stored-secret encryption key is configured for version ${version}.`,
      );
    }
    return decryptWithKey(encryptionKey.key, ivHex, tagHex, dataHex);
  }
  if (parts.length === 3) {
    const [ivHex, tagHex, dataHex] = parts;
    return decryptWithKey(legacyKey(), ivHex, tagHex, dataHex);
  }
  return payload;
}

export function storedSecretNeedsRotation(payload: string) {
  const [current] = encryptionKeys();
  const parts = payload.split(":");
  return parts.length !== 4 || parts[0] !== current.version;
}
