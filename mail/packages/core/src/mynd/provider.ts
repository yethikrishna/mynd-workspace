import { MailError } from "../mail/errors";
import { pageThreads } from "../mail/list-query";
import { collectFolderCounts } from "../mail/folder-counts";
import { collectRecipientSuggestions } from "../mail/recipients";
import type { MailProvider } from "../mail/provider";
import type {
  Address,
  MailAccount,
  MailViewId,
  Message,
  Thread,
  ThreadDetail,
} from "../mail/types";

/**
 * Mynd Mail provider. Reads and writes the Mynd Workspace mail API
 * (https://apps.mynd.web.id/api/mail) with the signed-in user's Mynd ID
 * access token. Redakt's UI is unchanged; only the data source differs.
 */
type Row = {
  id: string;
  thread: string;
  folder: string;
  frm: string;
  to: string;
  subject: string;
  body: string;
  ts: number;
  read: number;
  star: number;
};

const FOLDER_MAP: Record<string, string> = {
  inbox: "inbox",
  smart: "inbox",
  starred: "starred",
  sent: "sent",
  drafts: "drafts",
  trash: "trash",
  archived: "archive",
  spam: "spam",
};

function parseAddress(raw: string): Address {
  const m = raw.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  if (m) return { name: m[1].trim() || m[2].trim(), email: m[2].trim() };
  const email = raw.trim();
  return { name: email, email };
}

function parseList(raw: string): Address[] {
  return String(raw || "")
    .split(/[,;]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map(parseAddress);
}

function toMessage(row: Row): Message {
  return {
    id: row.id,
    threadId: row.thread,
    from: parseAddress(row.frm),
    to: parseList(row.to),
    date: new Date(row.ts).toISOString(),
    subject: row.subject,
    snippet: row.body.replace(/\s+/g, " ").slice(0, 140),
    text: row.body,
    attachments: [],
  };
}

function toThread(rows: Row[], folder: string): ThreadDetail {
  const sorted = [...rows].sort((a, b) => a.ts - b.ts);
  const last = sorted[sorted.length - 1];
  return {
    id: last.thread,
    folder,
    subject: sorted[0].subject,
    from: parseAddress(last.frm),
    snippet: last.body.replace(/\s+/g, " ").slice(0, 140),
    date: new Date(last.ts).toISOString(),
    unread: sorted.some((r) => !r.read),
    favorite: sorted.some((r) => !!r.star),
    hasAttachment: false,
    messageCount: sorted.length,
    messages: sorted.map(toMessage),
  };
}

export function createMyndProvider(
  account: MailAccount,
  base: string,
  token: string,
): MailProvider {
  async function call(path: string, init?: RequestInit) {
    const res = await fetch(base + path, {
      ...init,
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        ...(init?.headers ?? {}),
      },
    });
    if (!res.ok) {
      throw new MailError(`Mynd mail API returned ${res.status}`);
    }
    return (await res.json()) as any;
  }

  async function rowsFor(view: string): Promise<Row[]> {
    const folder = FOLDER_MAP[view] ?? "inbox";
    const data = await call(`/api/mail?folder=${encodeURIComponent(folder)}`);
    return data.items as Row[];
  }

  function group(rows: Row[], folder: string): Thread[] {
    const by = new Map<string, Row[]>();
    for (const r of rows) by.set(r.thread, [...(by.get(r.thread) ?? []), r]);
    return [...by.values()].map((g) => {
      const { messages: _m, ...t } = toThread(g, folder);
      return t;
    });
  }

  const provider: MailProvider = {
    account,
    async getMailbox() {
      return { email: account.email, name: account.displayName, connector: account.connector };
    },
    async listRecipientSuggestions() {
      const rows = await rowsFor("sent").catch(() => [] as Row[]);
      const addrs = rows.flatMap((r) => parseList(r.to));
      return collectRecipientSuggestions(addrs, account.email);
    },
    async listThreads(folder, query) {
      const rows = await rowsFor(folder as string);
      let threads = group(rows, folder as string);
      if (folder === "smart") threads = threads.filter((t) => t.unread);
      return pageThreads(threads, query);
    },
    async getThread(id) {
      const data = await call(`/api/mail?thread=${encodeURIComponent(id)}`);
      const rows = data.items as Row[];
      if (!rows?.length) return null;
      return toThread(rows, rows[rows.length - 1].folder);
    },
    async getFolderCounts() {
      return collectFolderCounts(provider);
    },
    async listCollections() {
      return [];
    },
    async createCollection() {
      throw new MailError("Labels are not available yet.");
    },
    async renameCollection() {
      throw new MailError("Labels are not available yet.");
    },
    async deleteCollection() {
      return false;
    },
    async setThreadCollection() {
      return false;
    },
    async getAttachment() {
      return null;
    },
    async setThreadUnread(id, unread) {
      await patchThread(id, { read: unread ? 0 : 1 });
      return true;
    },
    async setThreadStarred(id, starred) {
      await patchThread(id, { star: starred ? 1 : 0 });
      return true;
    },
    async archiveThread(id) {
      await patchThread(id, { folder: "archive" });
      return true;
    },
    async moveThread(id, destination) {
      await patchThread(id, { folder: destination === "spam" ? "trash" : destination });
      return true;
    },
    async send(input) {
      let out: any;
      try {
      out = await call(`/api/mail`, {
        method: "POST",
        body: JSON.stringify({
          to: input.to,
          subject: input.subject,
          body: input.text,
          thread: input.threadId,
        }),
      });
      } catch (e: any) {
        throw new MailError("Mynd send failed: " + String(e?.message ?? e).slice(0, 200));
      }
      return { id: out.id, threadId: input.threadId ?? out.id, sentAt: new Date().toISOString() };
    },
    async saveDraft(input) {
      return { id: input.id ?? "draft-" + Date.now() };
    },
    async deleteDraft() {
      return true;
    },
  };

  async function patchThread(threadId: string, body: Record<string, unknown>) {
    const data = await call(`/api/mail?thread=${encodeURIComponent(threadId)}`);
    for (const r of data.items as Row[]) {
      await call(`/api/mail/${r.id}`, { method: "PATCH", body: JSON.stringify(body) });
    }
  }

  return provider;
}

export type { MailViewId };
