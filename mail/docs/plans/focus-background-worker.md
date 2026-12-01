# Plan: mail intelligence worker

Status: implemented through stage 8 (see Rollout)
Scope: a new `redakt-worker` Railway service that runs one pipeline over
the user's mail. It understands every conversation as it arrives, decides
what is worth doing, and prepares that work in advance. Focus becomes the
first screen built on top of the pipeline, not a pipeline of its own.

## Goal

Redakt should be ahead of the user:

- Focus is already sorted when the user opens it.
- Every conversation that calls for a reply already has a draft in the
  user's voice.
- Redakt decides when a draft is worth writing, and it gets better at that
  decision from what the user keeps, edits, or throws away.

This worker is also where later smart features plug in: follow-up nudges,
deadline extraction, and auto-filing.

## Decisions

| # | Question | Decision |
|---|---|---|
| 1 | Cadence | Gmail updates as soon as a push arrives, with a 30 s debounce. Everything else, including hosted (Stalwart) accounts, is swept every 15 min. |
| 2 | Reply scope | Draft for **every conversation that calls for a reply**, whatever its Focus category. The reply decision is separate from the category (see "The reply decision"). |
| 3 | Consent | A new opt-in, **"Draft replies in advance"**, sits on top of the Smart Compose consent. It bumps `AI_CONSENT_VERSION`. |
| — | Queue | pg-boss on the existing Railway Postgres, with no Redis. |
| — | Hosting | The worker is its own app, `apps/worker`, in the pnpm and Turborepo monorepo. It is a Hono server with its own Dockerfile and Railway service. It owns the queue, and the web app reaches it only through its authenticated internal API. |

## How it works today

- `POST /api/mail/focus` (`src/routes/api/mail/focus.ts`) runs while the
  request is open. It lists 20 inbox threads, classifies them with
  `classifyFocusThreads` in a summary pass, runs a detail pass on
  low-confidence threads, and stores nothing. `components/focus/focus-view.tsx`
  calls it every time the page mounts.
- Replies exist only when the user asks for one through `POST /api/mail/compose`.
- Gmail push (`/api/mail/sync/google-pubsub`) only raises
  `mail_accounts.sync_revision`. `readGmailHistory`
  (`packages/core/src/gmail/sync-core.ts`) reports `changed: true/false`, even though the
  history pages already list the IDs of the threads that changed.
- `.railway/railway.ts` defines one app service and one Postgres. There is
  no queue.

## The pipeline

```
 signal ──▶ ingest ──▶ understand ──▶ decide ──▶ prepare ──▶ surface
 (push,     (which     (per-thread    (policies   (drafts,    (Focus, inbox
  sweep,     threads    insight,       over the    snapshots,  badges, thread
  open,      changed)   cached by      insight)    reminders)  view, composer)
  feedback)             fingerprint)
```

Every stage is a pg-boss queue. Every stage is keyed by mail account (or by
thread) and is idempotent, so retries and duplicate signals are safe.

### 1. Signals

| Signal | Source | Enqueues |
|---|---|---|
| Gmail push | `google-pubsub.ts` | `mail.ingest` (debounce 30 s, one job per account) |
| Sweep | cron `*/15 * * * *` → `mail.sweep` | `mail.ingest` for each eligible account that has no push, or whose last ingest was more than 6 h ago |
| User opens Focus or presses Refresh | `/api/mail/focus` | `mail.ingest` with high priority |
| User turns the feature on | AI settings save | a first full `mail.ingest` |
| User sends, discards, or edits a draft | send and compose routes | `mail.feedback` |

### 2. Ingest: find exactly what changed

- **Gmail.** Extend `readGmailHistory` to return the thread IDs it saw
  (`messagesAdded`, `labelsAdded`, `labelsRemoved`), not only a boolean.
  Ingest then touches only those threads, plus the top 20 inbox threads for
  the Focus snapshot.
- **Hosted (Stalwart).** Store the JMAP `Email/changes` state per account
  and read the changed thread IDs from it. Until that exists, fall back to
  the top 20 inbox threads.
- Each thread gets a **fingerprint**:
  `hash(threadId, last message id, last sender, unread, labels)`. If the
  fingerprint is unchanged, all downstream work for that thread is skipped.

### 3. Understand: one insight per thread

Replace the Focus-only classification with one `thread_insights` row per
thread. A single `evaluate` call, the existing `classifyFocusThreads`
mechanism extended with more questions, fills these fields:

| Field | Values | Used by |
|---|---|---|
| `category` | the existing five Focus categories | Focus |
| `replyExpected` | `yes` / `no` / `owner_replied` + probability | Reply policy |
| `replyKind` | `answer` / `decision` / `schedule` / `acknowledge` / `decline` | Reply prompt |
| `deadline` | ISO date or null | Focus, badges, reminders later |
| `asks` | up to 3 short strings, e.g. "confirm Thursday" | Draft prompt, thread header |
| `confidence` | 0–1 | every policy |

The model is only needed when cheap signals don't settle the question.
Before any model call, **cheap signals** decide what they can:

- `List-Unsubscribe` or `Precedence: bulk` headers, or a `noreply@` sender →
  `replyExpected=no` with no AI call.
- The mailbox owner sent the last message → `owner_replied`.
- The owner is only on CC → the probability of `yes` is lowered.
- A sender in the owner's own domain, or someone the owner has written to
  before → the probability of `yes` is raised.

### 4. Decide: policies instead of hard-coded rules

A policy is a pure function `(insight, context) => Action[]`. It is easy to
unit test and easy to add to. Context covers user settings, per-sender
history, and budget. The first release ships these policies:

| Policy | Fires when | Action |
|---|---|---|
| `focusSnapshot` | an insight changed for a top-20 inbox thread | rebuild `focus_snapshots` from cached insights |
| `draftReply` | see "The reply decision" | enqueue `reply.draft` |
| `invalidateDraft` | the fingerprint changed and a prepared draft exists | mark the draft `stale` and re-run `draftReply` |

The next batch uses the same interface and needs no new infrastructure:
`followUpNudge` (a `waiting` thread with no reply after N days),
`deadlineReminder`, and `autoFile` (suggest a collection).

### The reply decision

`draftReply` fires when **all** of these hold:

1. "Draft replies in advance" is on and the consent version is current.
2. `replyExpected = yes` with probability ≥ **0.7**. This applies to every
   category, not only `needs_reply`.
3. No draft for the thread already exists in the mailbox. Redakt never
   overwrites a draft the user wrote.
4. The sender is not suppressed. See "Feedback" below.
5. The account has budget left today. Drafts are ranked by deadline, then
   recency.

Drafts are written by the existing `generateComposeText` with action
`draft`. Two things are added to the prompt: `replyKind` and `asks`, so the
draft answers what was actually asked. The tone comes from per-sender
history when there is enough of it, and otherwise the default.

Prepared drafts are **suggestions stored in Redakt**. They are not provider
drafts, so nothing shows up in Gmail until the user acts on one.

### 5. Feedback: learning when to draft

Every prepared draft records what happened to it in `ai_draft_outcomes`:

| Outcome | How it's detected |
|---|---|
| `sent_as_is` | sent text is at least 90% similar to the suggestion |
| `sent_edited` | sent, with a larger difference |
| `discarded` | the user cleared the suggestion or wrote from scratch |
| `ignored` | the thread was archived, or the draft expired unused |

These outcomes feed two things:

- **Per-sender suppression.** After 3 `discarded` or `ignored` drafts in a
  row for a sender or domain, and no sends, `draftReply` stops firing for
  that sender. It starts again as soon as the user replies to them by hand.
- **The global threshold.** Tracked as a metric: if fewer than 40% of
  drafts are used, raise the 0.7 threshold. It begins as a manual setting in
  config and can become automatic later.

### 6. Surface

- **Focus.** `GET /api/mail/focus` returns the snapshot at once, together
  with its prepared drafts. The page shows "Updated 4 min ago" and a quiet
  spinner while a rebuild is running, and no blocking loader.
- **Thread view and composer.** When a prepared draft exists, the reply
  composer opens with it filled in and labelled as a prepared draft. It is
  editable, and one action dismisses it, which is recorded as `discarded`.
  Stale drafts are never shown.
- **Inbox list.** A small "Reply ready" marker appears on threads that have
  a prepared draft.
- **AI settings.** The new "Draft replies in advance" toggle, with a
  one-line explanation that it processes mail before the user opens it.

All UI work follows `.agents/skills` and uses StyleX tokens and existing
components.

## Storage (one migration)

```ts
threadInsights    // PK (mailAccountId, threadId); fingerprint, category,
                  // replyExpected, replyProbability, replyKind, deadline,
                  // asks (encrypted), confidence, analyzedAt
focusSnapshots    // PK mailAccountId; sourceRevision, items (encrypted),
                  // status, analyzedAt, lastError
preparedDrafts    // PK (mailAccountId, threadId); fingerprint, status
                  // (ready|stale|failed|used|dismissed), suggestion
                  // (encrypted ComposeSuggestion), createdAt, expiresAt (+7d)
aiDraftOutcomes   // id, userId, mailAccountId, threadId, senderAddress,
                  // senderDomain, outcome, similarity, createdAt
mailAccounts      // + ingestState (Gmail historyId / JMAP state),
                  //   lastIngestedAt
aiSettings        // + prepareRepliesEnabled, backgroundUsageCount,
                  //   backgroundWindowStartedAt
```

- Mail content and anything derived from it is encrypted with
  `REDAKT_ENCRYPTION_KEYS` (`packages/core/src/crypto/secret.ts`).
- All tables cascade from `user` and `mail_accounts`.
- `deleteAiSettings` and `packages/core/src/account-deletion.ts` purge insights,
  snapshots, and drafts. Turning a feature off deletes its stored output.
- `ai_draft_outcomes` keeps only addresses and outcomes, never content, and
  is removed after 180 days.

## Worker service

The repository is a pnpm and Turborepo monorepo:

```
apps/web/          # the mail app (TanStack Start)
apps/worker/       # the job server (Hono + pg-boss)
  src/index.ts     #   boot, HTTP server, graceful shutdown
  src/app.ts       #   /healthz, /readyz, and the /v1 internal API
  src/queue.ts     #   queue registry: retries, dead-letter, schedules, workers
  src/jobs/        #   one file per job family, declared with defineJob()
packages/core/     # shared code, imported as @redakt/core/*
  src/intelligence/  src/mail/  src/ai/  src/db/  src/jobs/worker-client.ts
```

**Server.**
- `GET /healthz`: liveness.
- `GET /readyz`: 200 only while jobs are running and Postgres answers. It
  is Railway's healthcheck.
- `POST /v1/jobs/:name`: enqueues a job. It needs the bearer token
  `WORKER_API_TOKEN`, validates the job's data against its schema, and
  returns `{ id, deduplicated }`.
- `GET /v1/queues`: queue depth, active, and failed counts, including the
  dead-letter queue.
- The server listens on `::` for Railway's IPv6 private network. Logs are
  JSON lines with `level` and `message`, and they carry IDs, never mail
  content. Configuration is validated at boot, and the error names the bad
  variables without printing their values.

**Queue contract.** Each job declares:
- a zod data schema
- a pg-boss policy, plus a singleton key for dedupe
- a retry limit and a backoff range
- a timeout
- local concurrency
- an optional UTC cron schedule
- whether the API may enqueue it

At boot the worker creates new queues and updates retry and timeout
settings on existing ones. It registers schedules and removes schedules for
jobs that no longer exist.

**Outcomes.**
- A thrown error is retried with exponential backoff.
- `PermanentJobError`, or data that no longer validates, skips the
  remaining retries.
- Every exhausted job lands in `dead-letter`, which is kept for 30 days.

**Web to worker.** `enqueueWorkerJob()` in
`@redakt/core/jobs/worker-client` posts to the worker with a 3 s timeout and
never throws. Scheduled sweeps pick up anything a failed enqueue missed, so
a user's request never waits on the worker.

**Shutdown.** On SIGTERM the worker stops taking jobs, gives active ones
`SHUTDOWN_TIMEOUT_MS` (45 s) to finish, closes HTTP and the database pools,
and exits. Railway's `drainingSeconds` is 60.

**Build.** `apps/worker/build.mjs` bundles the worker together with
`@redakt/core` and leaves npm packages external. It fails when the bundle
imports a package the worker does not declare, or declares at a different
version than `@redakt/core`. The Dockerfile then runs `pnpm deploy --prod`
for a minimal `node_modules`, and runs `--self-check` in the final image, so
a missing module fails the build instead of production.

**Jobs so far.** `gmail.watch-sweep` runs every 6 h and fans out one
`gmail.watch-renew` job per account whose watch expires within 36 h. The
renew jobs are keyed per account, and an account that needs reconnecting
is skipped instead of retried.

**Planned jobs.**

| Queue | Policy / key | Concurrency |
|---|---|---|
| `mail.sweep` | exclusive | 1 |
| `mail.ingest` | stately / account | 4 |
| `thread.understand` | stately / account, at most 20 threads per call | 4 |
| `reply.draft` | stately / account:thread | 2 |
| `mail.feedback` | standard | 2 |

- **AI budget.** Each user has a daily background budget, separate from the
  interactive limits: 60 understanding calls and 30 drafts. Gateway calls
  are tagged `trigger:background`.
- **Eligibility.** Focus is on, consent is current, the account is
  `connected`, and the user has had a session in the last 14 days.

## Railway

The `redakt-worker` service in `.railway/railway.ts`:

- builds `apps/worker/Dockerfile`
- uses `/readyz` as its healthcheck
- restarts `ALWAYS`, with `drainingSeconds: 60`
- takes its env from `DATABASE_URL`, `BETTER_AUTH_*`,
  `REDAKT_ENCRYPTION_KEYS`, `GOOGLE_*`, `AI_GATEWAY_API_KEY`, `STALWART_*`,
  and `WORKER_API_TOKEN` (set once, by an operator)

The web service:

- builds `apps/web/Dockerfile`, as does `redakt-demo`
- gets `WORKER_URL=http://${{redakt-worker.RAILWAY_PRIVATE_DOMAIN}}:8080`
- gets `WORKER_API_TOKEN` as a reference to the worker's variable
- declares `AI_GATEWAY_API_KEY`, which it was missing

Migrations stay on the web service's `preDeployCommand`. pg-boss manages
its own `pgboss` schema.

**Before the first deploy:**

1. Apply the IaC, which creates the service.
2. Set `WORKER_API_TOKEN` on `redakt-worker`, with at least 32 random
   characters.
3. Add the worker's service ID to the Trylle deploy workflow.

Staging and production have all three. Each worker references its web
service's auth, encryption, Google, and AI gateway variables (and, in
production, the Stalwart admin credentials). `deploy-staging` and
`deploy-production` deploy the worker after the web app.

Once renewal runs in the worker, the external cron that calls
`/api/mail/sync/renew`, and `MAIL_SYNC_CRON_SECRET`, can be removed.

## Rollout

1. **Refactor.** ✅ Done. Shared auth, the provider factory, and the Focus
   and compose prompt code moved out of the route handlers.
2. **Monorepo and worker foundation.** ✅ Done.
   - `apps/web`, `apps/worker`, and `packages/core`, run with Turborepo
   - the Hono server, the queue contract, dead-letter handling, and graceful
     shutdown
   - Gmail watch renewal jobs
   - the web-to-worker client
   - the Railway service
3. **Storage and snapshot API.** ✅ Done.
   - `focus_snapshots` stores the last result per user and mailbox,
     encrypted, and is purged when Focus is turned off or a mailbox is
     removed.
   - `GET /api/mail/focus` returns it checked against the live inbox,
     without AI: conversations that left are dropped, read and star state is
     current, and `stale` is set when mail arrived or the result is older
     than 6 h.
   - The Focus view shows the stored result at once and reclassifies in the
     background when it is stale.
4. **Ingest and understand.** ✅ Done.
   - `ingestMailbox()` in `@redakt/core/intelligence/ingest` lists the top 20
     inbox conversations and fingerprints each one (id, latest message,
     message count).
   - It sends only new, changed, or day-old conversations to AI, stores a
     `thread_insights` row per conversation (category, confidence, reply
     probability, sender), and rebuilds the stored Focus result.
   - The worker's `mail.ingest` and the web Refresh button both use it, each
     behind its own limit: the daily background budget or the in-app rate
     limit.
   - `mail.sweep` runs every 15 min over users with Focus on and a session in
     the last 14 days.
   - Triggers: Gmail push (30 s delay, merged per mailbox), a stale Focus
     visit (the page polls, and after 45 s falls back to classifying
     inline), and turning Focus on.
   - **Changed from the plan:**
     - Ingest and understand are one job, since both work on the same 20
       conversations.
     - Gmail history thread IDs are not needed: fingerprints already skip
       unchanged conversations.
     - `deadline`, `asks`, and `replyKind` are not extracted. The evaluation
       model answers choice, score, and boolean questions only, so the reply
       question is a boolean probability. The draft prompt reads the thread
       itself.
5. **Reply preparation.** ✅ Done.
   - **Setting:** "Draft replies in advance" (`ai_settings.prepare_replies_enabled`).
     It is off by default and needs Focus and Smart Compose. Turning it off
     deletes prepared replies.
   - **Policy:** `planReply()` drafts when the reply probability is at least
     0.7, and never redrafts a reply that was prepared, dismissed, or used
     until a new message arrives.
   - **Job:** `reply.draft` re-reads the thread first, and skips it if the
     owner answered, started a draft, or the thread changed. It then
     charges the daily draft budget and writes the reply with Smart
     Compose. The reply is stored encrypted in `prepared_replies` for 7 days.
   - **Surface:**
     - Focus shows a "Reply ready" link.
     - The reply composer fills itself in only when it is empty, with a
       "Remove prepared reply" action that records the dismissal.
     - The AI settings switch.
   - **Changed from the plan:**
     - `AI_CONSENT_VERSION` is now 4. Users who agreed to version 3 have
       AI turned off until they agree again, and AI settings shows them
       what changed. The privacy policy and terms (effective September 26,
       2026) describe background processing, storage, retention, and
       prepared replies.
     - The "Reply ready" marker is in Focus, not in the inbox list.
6. **Feedback loop.** ✅ Done.
   - Every prepared reply ends in `reply_outcomes`: `sent_as_is` (at least
     90% word overlap with what was sent, footer excluded), `sent_edited`,
     `discarded` (removed in the composer), or `ignored` (expired unused).
     Replies the owner writes without a prepared one record `manual_reply`.
   - Three `discarded` or `ignored` in a row for a sender stops drafting
     for that sender. Any reply to them resets it.
   - `GET /v1/stats/replies?days=30` on the worker reports counts and the
     used rate. `REPLY_PROBABILITY_THRESHOLD` (default 0.7) is the knob to
     raise when the rate falls below about 40%. It is set by hand, not tuned
     automatically.
   - Suppression is per sender, not per domain.
7. **Maintenance.** ✅ Done.
   - `maintenance.cleanup` runs daily at 03:41 UTC. It deletes prepared
     replies past their 7 days (recording unused ones as `ignored`),
     insights for conversations not seen in 30 days, and outcomes older than
     180 days. These are the limits the privacy policy states.
   - `/api/mail/sync/renew` and `MAIL_SYNC_CRON_SECRET` stay until the
     worker's renewal is confirmed in production. Remove them in a
     follow-up: removing them first would stop Gmail push if the worker was
     not yet deployed.
8. **Next policies.** Partly done.
   - `followUpDays()`: a Focus conversation in `waiting` for 3 or more days
     shows "No reply for N days". It is derived from existing data, with no
     AI call.
   - Deadline reminders and auto-filing are not built. They need extraction
     (dates, a suggested collection), which the evaluation model does not
     provide. A separate structured-output call would add per-thread AI
     cost, so it is left as its own decision.

## Risks

| Risk | Mitigation |
|---|---|
| AI cost grows with mail volume | Cheap signals first, fingerprint caching, 14-day activity window, daily background budget, `trigger:background` tag |
| Drafts the user doesn't want | 0.7 threshold, per-sender suppression driven by outcomes, one-click dismiss, opt-in toggle |
| Email-derived content stored at rest | Encryption, 7-day TTL on drafts, purge when turned off or on account deletion, outcomes store no content |
| A stale draft goes out | Fingerprint check at display time; stale drafts are never shown |
| Prompt injection from mail content | Mail stays untrusted data in prompts, as it is today; the worker never sends mail or changes the mailbox by itself |
| The worker is down | GET serves the last snapshot, POST falls back to building inline, jobs are retried |
