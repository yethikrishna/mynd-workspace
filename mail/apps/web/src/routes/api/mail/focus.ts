import { createFileRoute } from "@tanstack/react-router";
import {
  createMockFocusCollections,
  createMockFocusResult,
} from "@redakt/core/ai/focus-mock";
import { AiProviderError } from "@redakt/core/ai/provider";
import { reconcileFocusSnapshot } from "@redakt/core/ai/focus-snapshot";
import { isAiFeatureEnabled } from "@redakt/core/data/ai-settings";
import { consumeFocusRateLimit } from "@redakt/core/data/focus-rate-limit";
import { hasBackgroundBudget } from "@redakt/core/data/background-budget";
import { getFocusSnapshot } from "@redakt/core/data/focus-snapshots";
import {
  getWorkerClientConfig,
  isAiGatewayConfigured,
  isDemoMode,
  isDemoSandboxMode,
} from "@redakt/core/env";
import { listFocusCandidates } from "@redakt/core/intelligence/focus";
import { ingestMailbox } from "@redakt/core/intelligence/ingest";
import { withReadyReplies } from "@redakt/core/intelligence/ready-replies";
import { enqueueWorkerJob } from "@redakt/core/jobs/worker-client";
import { resolveMailAccount } from "@redakt/core/mail/accounts";
import type { SessionUser } from "@redakt/core/session-user";
import { getStartSessionUser } from "@/src/server/auth.server";
import { getStartMailProvider } from "@/src/server/mail-provider.server";

function focusResponse(
  body: unknown,
  status = 200,
  headers: HeadersInit = {},
) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", ...headers },
  });
}

function rateLimitHeaders(
  limit: number,
  remaining: number,
  resetAt: Date,
): Record<string, string> {
  return {
    "X-RateLimit-Limit": String(limit),
    "X-RateLimit-Remaining": String(remaining),
    "X-RateLimit-Reset": String(Math.ceil(resetAt.getTime() / 1_000)),
  };
}

/**
 * Asks the worker to bring this mailbox up to date. Returns false when the
 * worker is not reachable, so the client classifies inline instead.
 */
async function requestWorkerRefresh(user: SessionUser, accountId: string) {
  const userId = user.id;
  // Only promise a refresh the worker will carry out: it skips accounts that
  // need reconnecting and users whose daily background budget is spent.
  const account = await resolveMailAccount(user, accountId).catch(() => null);
  if (account?.status !== "connected") return false;
  if (!(await hasBackgroundBudget(userId, "classify"))) return false;
  const outcome = await enqueueWorkerJob(
    getWorkerClientConfig(),
    "mail.ingest",
    { userId, accountId },
    { priority: 10 },
  );
  return outcome.status !== "unavailable";
}

function tooOften(headers: HeadersInit, retryAfterSeconds: number) {
  return focusResponse(
    { error: "Focus was refreshed too often. Try again in a few minutes." },
    429,
    { ...headers, "Retry-After": String(retryAfterSeconds) },
  );
}

async function focusRequestContext(request: Request) {
  const user = await getStartSessionUser();
  if (!user) {
    return focusResponse(
      { error: "Your session has expired. Sign in again." },
      401,
    );
  }

  const accountId = new URL(request.url).searchParams.get("account");
  if (!accountId) {
    return focusResponse({ error: "Choose a mailbox." }, 400);
  }

  // Demo servers have no AI gateway; they classify the sample mailbox with
  // the deterministic mock, exactly as the public sandbox does.
  const sandboxMode = isDemoMode();
  if (!(await isAiFeatureEnabled(user, "focus"))) {
    return focusResponse(
      { error: "Turn on Focus and agree to AI processing in AI settings." },
      409,
    );
  }
  if (!sandboxMode && !isAiGatewayConfigured()) {
    return focusResponse(
      { error: "Focus is not configured yet. Try again later." },
      503,
    );
  }
  return { user, accountId, sandboxMode };
}

export const Route = createFileRoute("/api/mail/focus")({
  server: {
    handlers: {
      // Returns the stored result at once, lined up with the current inbox.
      // `stale` tells the client to reclassify in the background with POST.
      GET: async ({ request }) => {
        const context = await focusRequestContext(request);
        if (context instanceof Response) return context;
        const { user, accountId, sandboxMode } = context;
        if (sandboxMode) return focusResponse({ snapshot: null, stale: true });

        // `refreshing` means the worker is updating it; poll instead of POST.
        const snapshot = await getFocusSnapshot(user, accountId);
        if (!snapshot) {
          return focusResponse({
            snapshot: null,
            stale: true,
            refreshing: await requestWorkerRefresh(user, accountId),
          });
        }
        let reconciled;
        try {
          const provider = await getStartMailProvider(user, accountId);
          const inbox = await listFocusCandidates(provider);
          reconciled = reconcileFocusSnapshot(snapshot, inbox);
        } catch {
          // The mailbox could not be read. Show the last result and let the
          // refresh report the problem.
          reconciled = {
            result: { ...snapshot, total: snapshot.items.length },
            stale: true,
          };
        }
        return focusResponse({
          snapshot: await withReadyReplies(user, accountId, reconciled.result),
          stale: reconciled.stale,
          refreshing:
            reconciled.stale &&
            (await requestWorkerRefresh(user, accountId)),
        });
      },

      POST: async ({ request }) => {
        const context = await focusRequestContext(request);
        if (context instanceof Response) return context;
        const { user, accountId, sandboxMode } = context;

        let responseHeaders: HeadersInit = {};
        let retryAfterSeconds = 0;
        // Spends one rate-limit unit, and only when AI is actually needed.
        const allowClassify = async () => {
          const rateLimit = await consumeFocusRateLimit(user);
          responseHeaders = rateLimitHeaders(
            rateLimit.limit,
            rateLimit.remaining,
            rateLimit.resetAt,
          );
          retryAfterSeconds = rateLimit.retryAfterSeconds;
          return rateLimit.allowed;
        };
        try {
          const provider = await getStartMailProvider(user, accountId);
          if (sandboxMode) {
            const summaries = await listFocusCandidates(provider);
            // The mock costs nothing; only the public sandbox meters it.
            if (
              isDemoSandboxMode() &&
              summaries.length > 0 &&
              !(await allowClassify())
            ) {
              return tooOften(responseHeaders, retryAfterSeconds);
            }
            const collections = provider.account.capabilities.includes(
              "collections",
            )
              ? await provider.listCollections().catch(() => [])
              : [];
            return focusResponse(
              createMockFocusResult(
                summaries,
                createMockFocusCollections(
                  provider.account.connector,
                  collections,
                ),
              ),
              200,
              responseHeaders,
            );
          }

          const outcome = await ingestMailbox({
            user,
            provider,
            allowClassify,
            signal: request.signal,
          });
          if (outcome.status === "not_allowed") {
            return tooOften(responseHeaders, retryAfterSeconds);
          }
          return focusResponse(
            await withReadyReplies(user, accountId, outcome.result),
            200,
            responseHeaders,
          );
        } catch (error) {
          if (error instanceof AiProviderError) {
            return focusResponse(
              { error: error.message },
              error.kind === "rate_limit" ? 429 : 502,
              responseHeaders,
            );
          }
          return focusResponse(
            { error: "Focus could not read this mailbox. Try again." },
            502,
            responseHeaders,
          );
        }
      },
    },
  },
});
