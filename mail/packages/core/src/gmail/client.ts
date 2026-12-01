import "server-only";

import { googleApiRequest } from "../google/api";
import { RequestGate } from "./request-gate";
import { ResponseCache } from "./response-cache";

export type GmailHeader = { name?: string; value?: string };

export type GmailMessagePart = {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: GmailHeader[];
  body?: {
    attachmentId?: string;
    size?: number;
    data?: string;
  };
  parts?: GmailMessagePart[];
};

export type GmailMessage = {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: GmailMessagePart;
  sizeEstimate?: number;
};

export type GmailThread = {
  id: string;
  historyId?: string;
  messages?: GmailMessage[];
};

export type GmailDraft = {
  id: string;
  message: GmailMessage;
};

export type GmailLabel = {
  id: string;
  name: string;
  type?: "system" | "user";
  labelListVisibility?: "labelShow" | "labelShowIfUnread" | "labelHide";
  messageListVisibility?: "show" | "hide";
  messagesTotal?: number;
  messagesUnread?: number;
  threadsTotal?: number;
  threadsUnread?: number;
};

type GmailList<T> = {
  threads?: T[];
  drafts?: T[];
  nextPageToken?: string;
  resultSizeEstimate?: number;
};

const GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me";

// Lists and labels change with every new message, so they only absorb bursts:
// a page load, its preloads, and the refetch after an action.
const LIST_TTL_MS = 20_000;
const LABEL_TTL_MS = 30_000;
// A thread whose historyId matches the one Gmail just listed is unchanged.
const VERSIONED_THREAD_TTL_MS = 30 * 60_000;
// Without a historyId to compare, reuse a thread only briefly.
const UNVERSIONED_THREAD_MAX_AGE_MS = 30_000;
const ATTACHMENT_TTL_MS = 60 * 60_000;

type CachedThread = { thread: GmailThread; fetchedAt: number };

// Shared by every client in this process, so page loads, preloads, sync, and
// background jobs for one mailbox reuse each other's reads.
const gates = new Map<string, RequestGate>();
const listCache = new ResponseCache({ maxEntries: 2000 });
const threadCache = new ResponseCache<CachedThread>({ maxEntries: 5000 });
const attachmentCache = new ResponseCache<{ size: number; data: string }>({
  maxSize: 64 * 1024 * 1024,
});

function gateFor(key: string) {
  let gate = gates.get(key);
  if (!gate) {
    gate = new RequestGate();
    gates.set(key, gate);
  }
  return gate;
}

export class GmailClient {
  /**
   * @param mailboxId Keys the shared cache and rate gate. Without it the
   *   client neither caches nor shares a gate with other clients.
   */
  constructor(
    private readonly accessToken: string,
    private readonly mailboxId?: string,
  ) {}

  /** Drops cached lists and labels after Gmail reports a change. */
  static invalidateMailbox(mailboxId: string) {
    listCache.deletePrefix(`${mailboxId}:`);
  }

  getProfile() {
    return this.request<{
      emailAddress: string;
      messagesTotal: number;
      threadsTotal: number;
      historyId: string;
    }>("/profile");
  }

  listThreads(input: {
    q?: string;
    labelIds?: string[];
    maxResults?: number;
    pageToken?: string;
  }) {
    const params = new URLSearchParams();
    if (input.q) params.set("q", input.q);
    for (const labelId of input.labelIds ?? []) {
      params.append("labelIds", labelId);
    }
    if (input.maxResults) params.set("maxResults", String(input.maxResults));
    if (input.pageToken) params.set("pageToken", input.pageToken);
    return this.cachedList<
      GmailList<{ id: string; threadId?: string; historyId?: string }>
    >(`/threads?${params}`, LIST_TTL_MS);
  }

  /**
   * @param historyId The thread's historyId from a fresh list. A cached copy
   *   with the same historyId is reused instead of fetching again.
   */
  async getThread(
    id: string,
    format: "full" | "metadata" | "minimal" = "full",
    historyId?: string,
  ) {
    const params = new URLSearchParams({ format });
    if (format === "metadata") {
      for (const header of ["From", "To", "Cc", "Bcc", "Subject", "Date"]) {
        params.append("metadataHeaders", header);
      }
    }
    const key = this.mailboxId
      ? `${this.mailboxId}:thread:${id}:${format}`
      : null;
    if (key) {
      const cached = threadCache.get(key, historyId);
      if (
        cached &&
        (historyId !== undefined ||
          Date.now() - cached.fetchedAt < UNVERSIONED_THREAD_MAX_AGE_MS)
      ) {
        // Callers fill in bodies in place; keep the cached copy untouched.
        return structuredClone(cached.thread);
      }
    }
    const thread = await this.request<GmailThread>(
      `/threads/${encodeURIComponent(id)}?${params}`,
    );
    if (key) {
      threadCache.set(
        key,
        { thread: structuredClone(thread), fetchedAt: Date.now() },
        { ttlMs: VERSIONED_THREAD_TTL_MS, version: thread.historyId },
      );
    }
    return thread;
  }

  getMessage(
    id: string,
    format: "full" | "metadata" | "minimal" = "metadata",
  ) {
    const params = new URLSearchParams({ format });
    for (const header of ["Message-ID", "References", "In-Reply-To"]) {
      params.append("metadataHeaders", header);
    }
    return this.request<GmailMessage>(
      `/messages/${encodeURIComponent(id)}?${params}`,
    );
  }

  listDrafts(input: {
    q?: string;
    maxResults?: number;
    pageToken?: string;
  }) {
    const params = new URLSearchParams();
    if (input.q) params.set("q", input.q);
    if (input.maxResults) params.set("maxResults", String(input.maxResults));
    if (input.pageToken) params.set("pageToken", input.pageToken);
    return this.cachedList<
      GmailList<{ id: string; message: { id: string; threadId: string } }>
    >(`/drafts?${params}`, LIST_TTL_MS);
  }

  getDraft(id: string, format: "full" | "metadata" = "full") {
    const params = new URLSearchParams({ format });
    if (format === "metadata") {
      for (const header of ["From", "To", "Cc", "Bcc", "Subject", "Date"]) {
        params.append("metadataHeaders", header);
      }
    }
    return this.request<GmailDraft>(
      `/drafts/${encodeURIComponent(id)}?${params}`,
    );
  }

  getLabel(id: string) {
    return this.cachedList<GmailLabel>(
      `/labels/${encodeURIComponent(id)}`,
      LABEL_TTL_MS,
    );
  }

  listLabels() {
    return this.cachedList<{ labels?: GmailLabel[] }>("/labels", LABEL_TTL_MS);
  }

  createLabel(name: string) {
    this.invalidateLists();
    return this.request<GmailLabel>("/labels", {
      method: "POST",
      body: JSON.stringify({
        name,
        labelListVisibility: "labelShow",
        messageListVisibility: "show",
      }),
    });
  }

  updateLabel(id: string, name: string) {
    this.invalidateLists();
    return this.request<GmailLabel>(`/labels/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ name }),
    });
  }

  deleteLabel(id: string) {
    this.invalidateLists();
    return this.request<void>(`/labels/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  }

  async getAttachment(messageId: string, attachmentId: string) {
    const key = this.mailboxId
      ? `${this.mailboxId}:attachment:${messageId}:${attachmentId}`
      : null;
    const cached = key ? attachmentCache.get(key) : undefined;
    if (cached) return cached;
    const attachment = await this.request<{ size: number; data: string }>(
      `/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}`,
    );
    if (key) {
      attachmentCache.set(key, attachment, {
        ttlMs: ATTACHMENT_TTL_MS,
        size: attachment.data.length,
      });
    }
    return attachment;
  }

  modifyThread(
    id: string,
    input: { addLabelIds?: string[]; removeLabelIds?: string[] },
  ) {
    this.invalidateThread(id);
    return this.request<GmailThread>(`/threads/${encodeURIComponent(id)}/modify`, {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  trashThread(id: string) {
    this.invalidateThread(id);
    return this.request<GmailThread>(`/threads/${encodeURIComponent(id)}/trash`, {
      method: "POST",
    });
  }

  untrashThread(id: string) {
    this.invalidateThread(id);
    return this.request<GmailThread>(
      `/threads/${encodeURIComponent(id)}/untrash`,
      { method: "POST" },
    );
  }

  sendRaw(raw: string, threadId?: string) {
    this.invalidateLists();
    return this.request<GmailMessage>("/messages/send", {
      method: "POST",
      body: JSON.stringify({ raw, threadId }),
    });
  }

  createDraft(raw: string, threadId?: string) {
    this.invalidateLists();
    return this.request<GmailDraft>("/drafts", {
      method: "POST",
      body: JSON.stringify({ message: { raw, threadId } }),
    });
  }

  updateDraft(id: string, raw: string, threadId?: string) {
    this.invalidateLists();
    return this.request<GmailDraft>(`/drafts/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify({ message: { raw, threadId } }),
    });
  }

  sendDraft(id: string) {
    this.invalidateLists();
    return this.request<GmailMessage>("/drafts/send", {
      method: "POST",
      body: JSON.stringify({ id }),
    });
  }

  deleteDraft(id: string) {
    this.invalidateLists();
    return this.request<void>(`/drafts/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  }

  listHistory(startHistoryId: string, pageToken?: string) {
    const params = new URLSearchParams({
      startHistoryId,
      maxResults: "100",
    });
    if (pageToken) params.set("pageToken", pageToken);
    return this.request<{
      history?: Array<{ id: string }>;
      historyId?: string;
      nextPageToken?: string;
    }>(`/history?${params}`);
  }

  watch(topicName: string) {
    return this.request<{ historyId: string; expiration: string }>("/watch", {
      method: "POST",
      body: JSON.stringify({ topicName }),
    });
  }

  stopWatch() {
    return this.request<void>("/stop", { method: "POST" });
  }

  private async cachedList<T>(path: string, ttlMs: number) {
    const key = this.mailboxId ? `${this.mailboxId}:${path}` : null;
    const cached = key ? (listCache.get(key) as T | undefined) : undefined;
    if (cached) return structuredClone(cached);
    const value = await this.request<T>(path);
    if (key) listCache.set(key, structuredClone(value), { ttlMs });
    return value;
  }

  private invalidateLists() {
    if (this.mailboxId) GmailClient.invalidateMailbox(this.mailboxId);
  }

  private invalidateThread(id: string) {
    this.invalidateLists();
    if (this.mailboxId) threadCache.deletePrefix(`${this.mailboxId}:thread:${id}:`);
  }

  private request<T>(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    if (init.body) headers.set("Content-Type", "application/json");
    const write = Boolean(init.method && init.method !== "GET");
    const response = gateFor(this.mailboxId ?? this.accessToken).run(() =>
      googleApiRequest<T>(this.accessToken, `${GMAIL_API}${path}`, {
        ...init,
        headers,
      }),
    );
    if (!write) return response;
    // Clear again once the write lands, so a read that raced it cannot
    // leave the old state cached.
    const threadId = /^\/threads\/([^/]+)\//.exec(path)?.[1];
    return response.finally(() => {
      if (threadId) this.invalidateThread(decodeURIComponent(threadId));
      else this.invalidateLists();
    });
  }
}
