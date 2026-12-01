import { getMailHostname, isDemoSandboxMode } from "../env";
import { verifyRecords } from "../dns/doh";
import { parseZoneFile, synthesizeZone } from "../dns/parse-zone";
import { summarizeRequiredDnsChecks } from "../dns/records";
import {
  getUserDomain,
  listUserDomains,
  saveUserDomain,
  setMailboxSecret,
} from "../data/accounts";
import { demoMailboxFor } from "./accounts";
import {
  deleteDemoCollection,
  demoScope,
  getDemoThreadOverride,
  listDemoCollections,
  listDemoSent,
  listDemoThreadFolders,
  saveDemoCollection,
  saveDemoSent,
  saveDemoThreadFolder,
  saveDemoThreadOverride,
} from "./store";
import type { SessionUser } from "../session-user";
import { collectFolderCounts } from "../mail/folder-counts";
import { MailError } from "../mail/errors";
import { folderCollectionTransfer } from "../mail/collections";
import type { DomainProvider, MailProvider } from "../mail/provider";
import { collectRecipientSuggestions } from "../mail/recipients";
import type {
  Address,
  ComposeInput,
  DomainSetup,
  MailAccount,
  MailCollection,
  MailViewId,
  ThreadDetail,
} from "../mail/types";
import { pageThreads, toListItem } from "../mail/list-query";
import { collectionIdFromView, collectionViewId } from "../mail/routes";
import { threadsFromFixtures } from "./from-fixtures";
import { expandedDemoMailbox } from "./performance-fixture";

type DemoMailState = {
  /** Catalog threads per account, expanded for performance runs. */
  mailboxes: Record<string, ThreadDetail[]>;
  hydrated: Record<string, boolean>;
};

const globalForDemoMail = globalThis as typeof globalThis & {
  __redaktDemoMail?: DemoMailState;
};

const demoMailState: DemoMailState = (globalForDemoMail.__redaktDemoMail ??= {
  mailboxes: {},
  hydrated: {},
});

function mailboxThreads(accountId: string) {
  const mailbox = demoMailboxFor(accountId);
  return (demoMailState.mailboxes[mailbox.id] ??= expandedDemoMailbox(
    mailbox.threads,
    mailbox.fixtures ? process.env.REDAKT_DEMO_MAILBOX_SIZE : undefined,
  ));
}

/** One signed-in user reading one of the sample mailboxes. */
type DemoSession = {
  user: SessionUser;
  account: MailAccount;
  /** Store key for this user's state in this account. */
  scope: string;
  ownerEmail: string;
  incoming: ThreadDetail[];
};

async function hydrate(session: DemoSession) {
  const mailbox = demoMailboxFor(session.account.id);
  if (!mailbox.fixtures || demoMailState.hydrated[mailbox.id]) return;
  try {
    const fromDisk = await threadsFromFixtures();
    const seen = new Set(session.incoming.map((thread) => thread.subject));
    for (const thread of fromDisk) {
      if (seen.has(thread.subject)) continue;
      session.incoming.push(thread);
    }
  } catch {
    // catalog fallback
  }
  demoMailState.hydrated[mailbox.id] = true;
}

function incomingForUser({ incoming, scope }: DemoSession) {
  return incoming.map(
    (thread) => getDemoThreadOverride(scope, thread.id) ?? thread,
  );
}

async function mutableThread(session: DemoSession, id: string) {
  await hydrate(session);
  const sent = listDemoSent(session.scope);
  const sentThread = sent.find((thread) => thread.id === id);
  if (sentThread) return { thread: sentThread, sent: true };
  const source = session.incoming.find((thread) => thread.id === id);
  if (!source) return null;
  return {
    thread: structuredClone(
      getDemoThreadOverride(session.scope, id) ?? source,
    ),
    sent: false,
  };
}

function saveMutableThread(
  session: DemoSession,
  value: { thread: ThreadDetail; sent: boolean },
) {
  if (value.sent) return saveDemoSent(session.scope, value.thread);
  return saveDemoThreadOverride(session.scope, value.thread);
}

/**
 * Each catalog is written against a fixed placeholder address. Rewriting it
 * to the signed-in account is what lets the thread view say "to me".
 */
function asOwner<T extends ThreadDetail>(thread: T, session: DemoSession): T {
  const { scope, ownerEmail, user, account } = session;
  const folder = listDemoThreadFolders(scope)[thread.id] ?? thread.folder;
  const collectionId = collectionIdFromView(folder);
  const swap = (address: Address): Address =>
    address.email === ownerEmail
      ? { name: user.name, email: account.email }
      : address;
  return {
    ...thread,
    folder,
    collectionIds: collectionId ? [collectionId] : thread.collectionIds,
    from: swap(thread.from),
    messages: thread.messages.map((message) => ({
      ...message,
      from: swap(message.from),
      to: message.to.map(swap),
      cc: message.cc?.map(swap),
    })),
  };
}

export function createDemoProvider(
  user: SessionUser,
  account: MailAccount,
): MailProvider & DomainProvider {
  const session: DemoSession = {
    user,
    account,
    scope: demoScope(user.id, account.id),
    ownerEmail: demoMailboxFor(account.id).ownerEmail,
    incoming: mailboxThreads(account.id),
  };
  const { scope } = session;
  const provider: MailProvider & DomainProvider = {
    account,

    async getMailbox() {
      return {
        email: account.email,
        name: account.displayName,
        connector: account.connector,
      };
    },

    async listRecipientSuggestions() {
      await hydrate(session);
      const sent = listDemoSent(scope);
      const addresses = [...sent, ...incomingForUser(session)]
        .map((thread) => asOwner(thread, session))
        .flatMap((thread) => thread.messages)
        .sort((left, right) => right.date.localeCompare(left.date))
        .flatMap((message) => [
          message.from,
          ...message.to,
          ...(message.cc ?? []),
          ...(message.bcc ?? []),
        ]);
      return collectRecipientSuggestions(addresses, account.email);
    },

    async listThreads(folder, query) {
      await hydrate(session);
      const sent = listDemoSent(scope);
      const threads = [...incomingForUser(session), ...sent].map((thread) =>
        asOwner(thread, session),
      );
      const pool =
        folder === "smart"
          ? threads.filter(
              (thread) => thread.unread && thread.folder === "inbox",
            )
          : folder === "starred"
            ? threads.filter((thread) => thread.favorite)
          : threads.filter((thread) => thread.folder === folder);
      return pageThreads(
        pool.map(toListItem),
        { ...query, unread: folder === "smart" ? undefined : query?.unread },
      );
    },

    async getThread(id: string) {
      await hydrate(session);
      const sent = listDemoSent(scope);
      const found =
        incomingForUser(session).find((thread) => thread.id === id) ??
        sent.find((thread) => thread.id === id) ??
        null;
      return found ? asOwner(found, session) : null;
    },

    async getFolderCounts() {
      return collectFolderCounts(provider);
    },

    async listCollections() {
      await hydrate(session);
      const sent = listDemoSent(scope);
      const threads = [...incomingForUser(session), ...sent].map((thread) =>
        asOwner(thread, session),
      );
      return listDemoCollections(scope)
        .map((collection) => {
          const matchingThreads = threads.filter(
            (thread) => thread.folder === collectionViewId(collection.id),
          );
          return {
            ...collection,
            total: matchingThreads.length,
            unread: matchingThreads.filter((thread) => thread.unread).length,
          };
        })
        .sort((left, right) => left.name.localeCompare(right.name));
    },

    async createCollection(name: string) {
      const collections = listDemoCollections(scope);
      if (
        collections.some(
          (collection) =>
            collection.name.localeCompare(name, undefined, {
              sensitivity: "accent",
            }) === 0,
        )
      ) {
        throw new Error("A folder with this name already exists.");
      }
      const collection: MailCollection = {
        id: `demo_${Date.now().toString(36)}`,
        name,
        kind: "folder",
        total: 0,
        unread: 0,
      };
      return saveDemoCollection(scope, collection);
    },

    async renameCollection(id: string, name: string) {
      const collections = listDemoCollections(scope);
      const collection = collections.find((item) => item.id === id);
      if (!collection) throw new Error("Folder not found.");
      if (
        collections.some(
          (item) =>
            item.id !== id &&
            item.name.localeCompare(name, undefined, {
              sensitivity: "accent",
            }) === 0,
        )
      ) {
        throw new Error("A folder with this name already exists.");
      }
      return saveDemoCollection(scope, { ...collection, name });
    },

    async deleteCollection(id: string) {
      return deleteDemoCollection(scope, id);
    },

    async setThreadCollection(
      id: string,
      collectionId: string,
      selected: boolean,
      fromView: MailViewId,
    ) {
      const collection = listDemoCollections(scope).find(
        (item) => item.id === collectionId,
      );
      if (!collection) return false;
      await hydrate(session);
      const sent = listDemoSent(scope);
      const thread =
        incomingForUser(session).find((item) => item.id === id) ??
        sent.find((item) => item.id === id);
      if (!thread) return false;
      const transfer = folderCollectionTransfer(
        collection.id,
        selected,
        fromView,
      );
      const currentFolder = listDemoThreadFolders(scope)[id] ?? thread.folder;
      if (!selected && currentFolder !== transfer.source) return false;
      saveDemoThreadFolder(scope, id, transfer.destination);
      return true;
    },

    async getAttachment(id: string) {
      await hydrate(session);
      const sent = listDemoSent(scope);
      for (const thread of [...incomingForUser(session), ...sent]) {
        const file = thread.messages
          .flatMap((message) => message.attachments)
          .find((attachment) => attachment.id === id);
        if (!file?.content) continue;
        const bytes =
          typeof file.content === "string"
            ? Buffer.from(file.content, "base64")
            : Buffer.from(
                file.content instanceof ArrayBuffer
                  ? new Uint8Array(file.content)
                  : file.content,
              );
        return {
          bytes,
          mimeType: file.mimeType,
          filename: file.filename,
        };
      }
      return null;
    },

    async setThreadUnread(id: string, unread: boolean) {
      const value = await mutableThread(session, id);
      if (!value) return false;
      value.thread.unread = unread;
      saveMutableThread(session, value);
      return true;
    },

    async archiveThread(id: string, fromFolder: string) {
      const value = await mutableThread(session, id);
      if (!value) return false;
      const currentFolder =
        listDemoThreadFolders(scope)[id] ?? value.thread.folder;
      if (currentFolder === "archived" || fromFolder === "archived") return false;
      value.thread.folder = "archived";
      saveDemoThreadFolder(scope, id, "archived");
      saveMutableThread(session, value);
      return true;
    },

    async setThreadStarred(id: string, starred: boolean) {
      const value = await mutableThread(session, id);
      if (!value) return false;
      value.thread.favorite = starred;
      saveMutableThread(session, value);
      return true;
    },

    async moveThread(
      id: string,
      destination: "inbox" | "spam" | "trash",
      fromFolder: string,
    ) {
      const value = await mutableThread(session, id);
      if (!value) return false;
      const currentFolder =
        listDemoThreadFolders(scope)[id] ?? value.thread.folder;
      if (currentFolder === destination || fromFolder === destination) return false;
      value.thread.folder = destination;
      saveDemoThreadFolder(scope, id, destination);
      saveMutableThread(session, value);
      return true;
    },

    async send(input: ComposeInput) {
      const now = new Date().toISOString();
      const attachments = (input.attachments ?? []).map((file, index) => ({
        id: `att_${Date.now()}_${index}`,
        filename: file.filename,
        mimeType: file.mimeType,
        size: file.size,
        content: file.data,
      }));
      const message = {
        id: `msg_${Date.now()}`,
        threadId: "",
        from: { name: user.name, email: account.email },
        to: input.to.split(/[,;]+/).map((value) => ({ name: "", email: value.trim() })).filter((item) => item.email),
        cc: input.cc
          ? input.cc.split(/[,;]+/).map((value) => ({ name: "", email: value.trim() })).filter((item) => item.email)
          : undefined,
        date: now,
        subject: input.subject,
        snippet: input.text.slice(0, 80) || attachments[0]?.filename || "",
        text: input.text,
        html: input.html,
        attachments,
      };

      if (input.inReplyTo) {
        await hydrate(session);
        const sent = listDemoSent(scope);
        const source =
          incomingForUser(session).find((item) =>
            item.messages.some((row) => row.id === input.inReplyTo),
          ) ??
          sent.find((item) =>
            item.messages.some((row) => row.id === input.inReplyTo),
          );
        if (source) {
          const value = await mutableThread(session, source.id);
          if (!value) throw new Error("Thread not found");
          message.threadId = value.thread.id;
          value.thread.messages.push(message);
          value.thread.snippet = message.snippet;
          value.thread.date = now;
          value.thread.messageCount = value.thread.messages.length;
          saveMutableThread(session, value);
          return { id: message.id, threadId: value.thread.id, sentAt: now };
        }
      }

      const id = `thr_${Date.now()}`;
      message.threadId = id;
      const thread: ThreadDetail = {
        id,
        folder: "sent",
        subject: input.subject || "(no subject)",
        from: { name: user.name, email: account.email },
        snippet: message.snippet,
        date: now,
        unread: false,
        messageCount: 1,
        messages: [message],
      };
      saveDemoSent(scope, thread);
      return { id: message.id, threadId: id, sentAt: now };
    },

    async saveDraft() {
      throw new MailError("Drafts are not available for this account yet.");
    },

    async deleteDraft() {
      return false;
    },

    async listDomains() {
      return listUserDomains(user);
    },

    async addDomain(name: string, mailboxLocalPart: string, password?: string) {
      const id = `dom_${name.replace(/\W/g, "_")}`;
      const zone = synthesizeZone(name, getMailHostname());
      const records = parseZoneFile(zone);
      const setup: DomainSetup = {
        id,
        name,
        status: "pending",
        records,
        checks: records.map((record) => ({ ...record, ok: false })),
        mailbox: `${mailboxLocalPart}@${name}`,
      };
      if (password) await setMailboxSecret(user, setup.mailbox ?? user.email, password);
      return saveUserDomain(user, setup);
    },

    async verifyDomain(id: string) {
      const current = await getUserDomain(user, id);
      if (!current) throw new Error("Domain not found");
      const checks = isDemoSandboxMode()
        ? current.records.map((record) => ({ ...record, ok: true }))
        : await verifyRecords(current.records, current.name);
      const required = summarizeRequiredDnsChecks(checks, current.name);
      const status: DomainSetup["status"] =
        required.ready ? "ok" : required.okCount > 0 ? "partial" : "pending";
      return saveUserDomain(user, {
        ...current,
        checks,
        status,
        lastCheckedAt: new Date().toISOString(),
      });
    },
  };
  return provider;
}
