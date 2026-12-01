import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { isDemoSandboxMode } from "../env";
import type {
  DomainSetup,
  MailCollection,
  MailViewId,
  ThreadDetail,
} from "../mail/types";
import {
  defaultUserPreferences,
  normalizeUserPreferences,
  type UserPreferences,
} from "../preferences";
import { demoAccountIds, demoWorkspaceFor, type DemoWorkspace } from "./accounts.ts";
import { demoWorkspaceSeedVersion } from "./workspace-fixture";
import { selectSandboxUserIdsToEvict } from "./sandbox-retention";

export type DemoAccount = {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  mailboxSecret: string;
};

type DemoFile = {
  users: DemoAccount[];
  domains: Record<string, DomainSetup[]>;
  sent: Record<string, ThreadDetail[]>;
  collections: Record<string, MailCollection[]>;
  threadFolders: Record<string, Record<string, MailViewId>>;
  threadOverrides: Record<string, Record<string, ThreadDetail>>;
  preferences: Record<string, UserPreferences>;
  workspaceSeedVersions: Record<string, number>;
};

const FILE = path.join(process.cwd(), ".data", "demo.json");

type GlobalStore = {
  data: DemoFile;
  loaded: boolean;
  sandboxLastAccess: Map<string, number>;
};

const globalForStore = globalThis as typeof globalThis & {
  __redaktDemo?: GlobalStore;
};

function hashPassword(password: string, salt = randomBytes(16).toString("hex")) {
  const hash = scryptSync(password, salt, 32).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const next = scryptSync(password, salt, 32);
  const prev = Buffer.from(hash, "hex");
  return prev.length === next.length && timingSafeEqual(prev, next);
}

function emptyStore(): DemoFile {
  return {
    users: [],
    domains: {},
    sent: {},
    collections: {},
    threadFolders: {},
    threadOverrides: {},
    preferences: {},
    workspaceSeedVersions: {},
  };
}

/**
 * Per-account state is keyed by a scope: the bare user id for the hosted
 * mailbox, which keeps existing demo files valid, and `user@account` for
 * each connected Gmail account.
 */
export function demoScope(userId: string, accountId: string) {
  return accountId === "hosted" ? userId : `${userId}@${accountId}`;
}

function ownsScope(userId: string, scope: string) {
  return scope === userId || scope.startsWith(`${userId}@`);
}

function seedWorkspace(data: DemoFile, scope: string, workspace: DemoWorkspace) {
  if ((data.workspaceSeedVersions[scope] ?? 0) >= demoWorkspaceSeedVersion) {
    return;
  }

  const existingCollections = new Map(
    (data.collections[scope] ?? []).map((collection) => [
      collection.id,
      collection,
    ]),
  );
  data.collections[scope] = [
    ...workspace.collections.map((collection) => ({
      ...collection,
      ...existingCollections.get(collection.id),
    })),
    ...(data.collections[scope] ?? []).filter(
      (collection) =>
        !workspace.collections.some((seeded) => seeded.id === collection.id),
    ),
  ];
  data.threadFolders[scope] = {
    ...workspace.threadFolders,
    ...(data.threadFolders[scope] ?? {}),
  };
  data.workspaceSeedVersions[scope] = demoWorkspaceSeedVersion;
}

function seedUserWorkspaces(data: DemoFile, userId: string) {
  for (const accountId of demoAccountIds) {
    seedWorkspace(data, demoScope(userId, accountId), demoWorkspaceFor(accountId));
  }
}

function forgetUserScopes(data: DemoFile, userId: string) {
  for (const table of [
    data.sent,
    data.collections,
    data.threadFolders,
    data.threadOverrides,
    data.workspaceSeedVersions,
  ] as Record<string, unknown>[]) {
    for (const scope of Object.keys(table)) {
      if (ownsScope(userId, scope)) delete table[scope];
    }
  }
}

function seed(data: DemoFile) {
  let user = data.users.find((candidate) => candidate.email === "ada@redakt.local");
  if (!user) {
    user = {
      id: "demo",
      email: "ada@redakt.local",
      name: "Ada Meridian",
      passwordHash: hashPassword("demo"),
      mailboxSecret: "demo",
    };
    data.users.push(user);
  }
  for (const account of data.users) seedUserWorkspaces(data, account.id);
}

function getStoreSlot() {
  const slot = (globalForStore.__redaktDemo ??= {
    data: emptyStore(),
    loaded: false,
    sandboxLastAccess: new Map<string, number>(),
  });
  if (!slot.sandboxLastAccess) {
    const now = Date.now();
    slot.sandboxLastAccess = new Map(
      slot.data.users
        .filter((user) => user.id.startsWith("sandbox_"))
        .map((user) => [user.id, now]),
    );
  }
  return slot;
}

function load(): DemoFile {
  const slot = getStoreSlot();
  if (slot.loaded) {
    slot.data.preferences ??= {};
    slot.data.collections ??= {};
    slot.data.threadFolders ??= {};
    slot.data.threadOverrides ??= {};
    slot.data.workspaceSeedVersions ??= {};
    return slot.data;
  }
  try {
    const parsed = isDemoSandboxMode()
      ? emptyStore()
      : (JSON.parse(readFileSync(FILE, "utf8")) as DemoFile);
    slot.data = {
      users: parsed.users ?? [],
      domains: parsed.domains ?? {},
      sent: parsed.sent ?? {},
      collections: parsed.collections ?? {},
      threadFolders: parsed.threadFolders ?? {},
      threadOverrides: parsed.threadOverrides ?? {},
      preferences: parsed.preferences ?? {},
      workspaceSeedVersions: parsed.workspaceSeedVersions ?? {},
    };
  } catch {
    slot.data = emptyStore();
  }
  seed(slot.data);
  for (const user of slot.data.users) {
    if (user.id.startsWith("sandbox_")) {
      slot.sandboxLastAccess.set(user.id, Date.now());
    }
  }
  slot.loaded = true;
  persist();
  return slot.data;
}

function persist() {
  if (isDemoSandboxMode()) return;
  const data = load();
  try {
    mkdirSync(path.dirname(FILE), { recursive: true });
    writeFileSync(FILE, JSON.stringify(data, null, 2));
  } catch {
    // Read-only runtimes (Cloudflare Pages/Workers) keep the demo store in memory only.
  }
}

export function findDemoUser(id: string) {
  return load().users.find((user) => user.id === id) ?? null;
}

export function findDemoUserByEmail(email: string) {
  const needle = email.trim().toLowerCase();
  return load().users.find((user) => user.email === needle) ?? null;
}

function clearDemoUserState(data: DemoFile, id: string) {
  data.users = data.users.filter((user) => user.id !== id);
  delete data.domains[id];
  delete data.preferences[id];
  forgetUserScopes(data, id);

  const globals = globalThis as typeof globalThis & {
    __redaktDemoAiSettings?: Map<string, unknown>;
    __redaktDemoComposerRateLimits?: Map<string, unknown>;
    __redaktDemoFocusRateLimits?: Map<string, unknown>;
  };
  globals.__redaktDemoAiSettings?.delete(id);
  globals.__redaktDemoComposerRateLimits?.delete(id);
  globals.__redaktDemoFocusRateLimits?.delete(id);
}

export function ensureDemoSandboxUser(id: string) {
  const slot = getStoreSlot();
  const data = load();
  const now = Date.now();
  for (const evictedId of selectSandboxUserIdsToEvict(
    slot.sandboxLastAccess,
    id,
    now,
  )) {
    clearDemoUserState(data, evictedId);
    slot.sandboxLastAccess.delete(evictedId);
  }
  slot.sandboxLastAccess.set(id, now);
  const existing = data.users.find((user) => user.id === id);
  if (existing) {
    seedUserWorkspaces(data, id);
    return existing;
  }
  const demoUser = data.users.find((user) => user.id === "demo");
  const user: DemoAccount = {
    id,
    email: "ada@redakt.local",
    name: "Ada Meridian",
    passwordHash: demoUser?.passwordHash ?? hashPassword("demo"),
    mailboxSecret: "demo",
  };
  data.users.push(user);
  seedUserWorkspaces(data, id);
  return user;
}

export function resetDemoSandboxUser(id: string) {
  if (!id.startsWith("sandbox_")) return;
  const slot = getStoreSlot();
  const data = load();
  clearDemoUserState(data, id);
  slot.sandboxLastAccess.delete(id);
}

export function createDemoUser(input: { email: string; name: string; password: string }) {
  const data = load();
  const email = input.email.trim().toLowerCase();
  const existing = data.users.find((user) => user.email === email);
  if (existing) {
    if (!verifyPassword(input.password, existing.passwordHash)) return null;
    return existing;
  }
  const user: DemoAccount = {
    id: `usr_${randomBytes(8).toString("hex")}`,
    email,
    name: input.name.trim() || email.split("@")[0],
    passwordHash: hashPassword(input.password),
    mailboxSecret: input.password,
  };
  data.users.push(user);
  seedUserWorkspaces(data, user.id);
  persist();
  return user;
}

export function authenticateDemoUser(email: string, password: string) {
  const user = findDemoUserByEmail(email);
  if (!user || !verifyPassword(password, user.passwordHash)) return null;
  return user;
}

export function updateDemoUserName(id: string, name: string) {
  const user = findDemoUser(id);
  if (!user) return null;
  user.name = name.trim();
  persist();
  return user;
}

export function updateDemoMailboxSecret(id: string, secret: string) {
  const user = findDemoUser(id);
  if (!user) return null;
  user.mailboxSecret = secret;
  persist();
  return user;
}

export function changeDemoPassword(
  id: string,
  currentPassword: string,
  nextPassword: string,
) {
  const user = findDemoUser(id);
  if (!user || !verifyPassword(currentPassword, user.passwordHash)) return false;
  user.passwordHash = hashPassword(nextPassword);
  persist();
  return true;
}

export function deleteDemoUser(id: string, password: string) {
  const data = load();
  const index = data.users.findIndex((user) => user.id === id);
  const user = data.users[index];
  if (!user || !verifyPassword(password, user.passwordHash)) return false;
  data.users.splice(index, 1);
  delete data.domains[id];
  delete data.preferences[id];
  forgetUserScopes(data, id);
  persist();
  return true;
}

export function getDemoUserPreferences(id: string) {
  return normalizeUserPreferences(load().preferences[id] ?? defaultUserPreferences);
}

export function saveDemoUserPreferences(id: string, preferences: UserPreferences) {
  const data = load();
  data.preferences[id] = normalizeUserPreferences(preferences);
  persist();
  return data.preferences[id];
}

export function listDemoDomains(userId: string) {
  return load().domains[userId] ?? [];
}

export function saveDemoDomain(userId: string, domain: DomainSetup) {
  const data = load();
  const current = data.domains[userId] ?? [];
  const next = current.filter((item) => item.id !== domain.id);
  next.unshift(domain);
  data.domains[userId] = next;
  persist();
  return domain;
}

export function getDemoDomain(userId: string, id: string) {
  return listDemoDomains(userId).find((item) => item.id === id) ?? null;
}

export function listDemoSent(userId: string) {
  return load().sent[userId] ?? [];
}

export function saveDemoSent(userId: string, thread: ThreadDetail) {
  const data = load();
  const current = data.sent[userId] ?? [];
  data.sent[userId] = [thread, ...current.filter((item) => item.id !== thread.id)];
  persist();
  return thread;
}

export function listDemoCollections(userId: string) {
  return load().collections[userId] ?? [];
}

export function saveDemoCollection(
  userId: string,
  collection: MailCollection,
) {
  const data = load();
  const current = data.collections[userId] ?? [];
  data.collections[userId] = [
    ...current.filter((item) => item.id !== collection.id),
    collection,
  ];
  persist();
  return collection;
}

export function deleteDemoCollection(userId: string, collectionId: string) {
  const data = load();
  const current = data.collections[userId] ?? [];
  if (!current.some((collection) => collection.id === collectionId)) {
    return false;
  }
  data.collections[userId] = current.filter(
    (collection) => collection.id !== collectionId,
  );
  const deletedView = `collection:${collectionId}`;
  data.threadFolders[userId] = Object.fromEntries(
    Object.entries(data.threadFolders[userId] ?? {}).map(([threadId, folder]) => [
      threadId,
      folder === deletedView ? "inbox" : folder,
    ]),
  );
  persist();
  return true;
}

export function listDemoThreadFolders(userId: string) {
  return load().threadFolders[userId] ?? {};
}

export function saveDemoThreadFolder(
  userId: string,
  threadId: string,
  folder: MailViewId,
) {
  const data = load();
  data.threadFolders[userId] = {
    ...(data.threadFolders[userId] ?? {}),
    [threadId]: folder,
  };
  persist();
  return folder;
}

export function getDemoThreadOverride(userId: string, threadId: string) {
  return load().threadOverrides[userId]?.[threadId] ?? null;
}

export function saveDemoThreadOverride(userId: string, thread: ThreadDetail) {
  const data = load();
  data.threadOverrides[userId] = {
    ...(data.threadOverrides[userId] ?? {}),
    [thread.id]: thread,
  };
  persist();
  return thread;
}
