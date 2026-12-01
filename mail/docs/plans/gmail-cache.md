# Plan: a shared Gmail cache

Status: proposed. A stopgap cache ships today (see "What exists today").
Scope: replace the per-process Gmail read cache with a shared, sync-driven
local store. Page loads should read Postgres, not Gmail, and Gmail calls
should come only from sync.

## Why

Gmail allows **15,000 quota units per user per minute**. Before the stopgap,
staging hit that limit often enough to log
`Quota exceeded for quota metric 'Total Query Cost'`. Each 403 also marked
the account for reconnection, which caused the "Reconnect needed" loop.

The costs that matter:

| Call | Units | Where it happens |
|---|---|---|
| `threads.list` | 10 | Every folder load, unread count, archived count |
| `threads.get` | 10 | Every row in a folder (20 per page), every thread open |
| `messages.get` / `drafts.get` | 5 | Replies, drafts list |
| `messages.attachments.get` | 5 | Inline images and large bodies, on every thread open |
| `labels.get` / `labels.list` | 1 | Folder counts (6 per shell load), collections |
| `history.list` | 2 | Sync poll, every 30 s per open tab |
| `watch` | 100 | Push subscription renewal |

A cold folder page costs about 220 units, and these multiply it:

- **Preloading:** hovering a sidebar folder or a thread row runs its route
  loader (`defaultPreload: "intent"` in `apps/web/src/router.tsx`).
- **Invalidation:** every star, archive, or move calls
  `invalidateMailAccount`, which refetches the shell, the folder, and the
  open thread.
- **Tabs:** each browser tab runs its own sync poll and loads its own data.
- **Worker:** each Focus ingest in `apps/worker` lists and reads the inbox
  again after every push.

## What exists today

All of this lives in `packages/core/src/gmail/`:

- `response-cache.ts`: an in-process LRU with a TTL and an optional
  version per entry.
- `request-gate.ts`: a per-mailbox concurrency cap (6 requests). After a
  rate limit (429, or a 403 with a rate-limit reason) it pauses the whole
  mailbox and retries with exponential backoff, following `Retry-After`
  when Google sends it.
- `client.ts`: `GmailClient(accessToken, mailboxId)` uses both:
  - Threads are cached by `historyId`. `threads.list` returns each thread's
    `historyId`, so an unchanged thread is never fetched twice. A read
    without a `historyId` reuses a copy only if it is less than 30 s old.
  - Lists are cached for 20 s, labels for 30 s, and attachments for 1 h,
    with attachments capped at 64 MB of memory.
  - Every write clears the mailbox's lists and labels, and the written
    thread, both before and after the request.
  - `GmailClient.invalidateMailbox(id)` runs when sync sees history
    changes and when a Pub/Sub push arrives.
- `sync.ts`: after a failed `watch`, it waits 15 minutes before trying
  again.

### Limits of the stopgap

1. **Per process.** The web app, the worker, and every replica each keep a
   cache and a gate of their own. The worker's Focus ingest never reuses
   the web app's reads. The concurrency cap also applies per process, not
   per mailbox.
2. **Lost on deploy.** Every deploy and restart starts cold, so the first
   load after a release pays full price.
3. **Invalidation only reaches one process.** The push handler clears only
   the web instance that received the push. Another replica can serve a
   list up to 20 s old.
4. **The page still waits on Gmail.** A cache hit still needs the
   `threads.list` call (10 units, one round trip) that supplies the
   `historyId`s, so page speed depends on Gmail latency.
5. **Counts are approximate.** Unread and archived counts come from
   `resultSizeEstimate`, which is cached briefly and is imprecise.
6. **No quota budget.** Nothing tracks units spent per mailbox, so the
   app cannot shed low-priority work (Focus, recipient suggestions) before
   it hits the limit.

## Target design: a local mirror driven by sync

Treat Gmail as a replication source. Sync writes into Postgres, and reads
come from Postgres.

### Storage

New tables, all keyed by `(mail_account_id, …)`, cascading on account
delete, and cleared by `deleteMailIntelligence` and account deletion:

| Table | Holds |
|---|---|
| `gmail_threads` | `thread_id`, `history_id`, subject, snippet, participants, last-message date, label ids, unread, starred, has-attachment |
| `gmail_messages` | Header metadata per message. Bodies are optional (see below). |
| `gmail_labels` | Label id, name, type, and thread totals and unread counts |
| `gmail_sync_state` | Can extend `mail_accounts`: `history_id`, `full_sync_completed_at`, `backfill_cursor` |

Bodies and attachments are large and rarely read twice, so they stay out
of Postgres at first:

- Keep an LRU for bodies, either the current in-process one or Redis once
  there is more than one replica. Key it by `(message_id)`, which is
  immutable in Gmail.
- Attachments: stream them from Gmail on demand, and cache small inline
  images by `(message_id, part_id)`, because Gmail's `attachmentId`
  changes between calls.

All thread and message rows are user mail content. They need the same
retention, export, and deletion treatment as `thread_insights`. Check the
privacy policy and the Google OAuth verification scope
(`docs/google-oauth-verification-demo.md`) before storing more than
metadata. Restricted-scope apps that store mail may need a security
assessment.

### Sync

1. **Initial backfill, in the worker.** `threads.list` pages through the
   most recent N threads (for example 2,000, or 90 days) and runs
   `threads.get?format=metadata` at a budgeted rate. Store the profile
   `historyId` when it starts.
2. **Incremental sync.** A push, or the fallback sweep, enqueues
   `gmail.sync`. That job reads `history.list` from the stored
   `historyId` with
   `historyTypes=messageAdded,messageDeleted,labelAdded,labelRemoved`,
   and re-fetches only the threads that changed. A 404 on the cursor
   starts a bounded resync.
3. **Write-through.** Actions (star, archive, move, label, send) call
   Gmail and then update the local rows at once, so the UI does not wait
   for the push to come back.
4. **Labels.** Keep `labels.list` counts in `gmail_labels`. Refresh them
   when history reports label changes, not on every shell load.

All Gmail calls move into the worker except user-initiated writes and
opening a thread that is not cached. That puts one gate in front of each
mailbox, instead of one per process.

### Reads

- Folder pages and counts query `gmail_threads` and `gmail_labels`, with
  exact counts and no Gmail call.
- Search: Postgres full-text search over subject, snippet, and
  participants covers most queries. Gmail-only operators (`has:drive`,
  `older_than:`, and so on) still go to `threads.list`, with the results
  hydrated from local rows.
- Opening a thread reads cached headers and bodies, and fetches from
  Gmail only on a miss.
- The client sync poll becomes a cheap check of `syncRevision` against
  Postgres, with no Gmail call. A server-sent events or WebSocket channel
  can replace polling later.

### Quota budget

Track units spent per mailbox in a rolling one-minute window, shared
through Postgres or Redis:

- Priority classes: **interactive** (the user is waiting), **sync**, and
  **background** (Focus, reply drafts, recipient suggestions).
- Background work stops at 50% of the budget, and sync slows at 80%.
- Emit a metric or log line per mailbox so quota trouble shows up before
  users see it.

### Cross-process invalidation

Once reads come from Postgres, most invalidation goes away. Whatever cache
is left (bodies, the quota window) should live in Redis or Postgres. The
Pub/Sub handler then invalidates it once for every process.

## Rollout

1. Add the tables, and a backfill and incremental sync job in the worker
   behind a flag. Compare the local list with a live `threads.list` in
   the logs.
2. Serve folder lists and counts from Postgres for flagged accounts, and
   keep Gmail as a fallback when the backfill is incomplete.
3. Make actions write-through, and move the client poll to
   `syncRevision`.
4. Add the quota budget and priority classes, and route the Focus ingest
   through local rows instead of `listThreads`.
5. Remove the per-process list and label caches. Keep the gate as a
   last line of defense.

## Open questions

- How much history do we mirror, and what happens with very large
  mailboxes (100k+ threads)?
- Do we store message bodies at all, given the privacy and verification
  cost, or keep them in a short-lived cache only?
- Redis (a new Railway service) or Postgres-only for the shared quota
  window and body cache?
- Hosted (Stalwart) accounts already read locally over JMAP. Should the
  mirror abstraction cover them, or stay Gmail-specific?
