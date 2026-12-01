import { createFileRoute } from "@tanstack/react-router";
import { parseComposeAssistInput } from "@redakt/core/ai/compose";
import { createMockComposeSuggestion } from "@redakt/core/ai/compose-mock";
import { AiProviderError, generateComposeText } from "@redakt/core/ai/provider";
import { isAiFeatureEnabled } from "@redakt/core/data/ai-settings";
import { consumeComposerRateLimit } from "@redakt/core/data/composer-rate-limit";
import { isAiGatewayConfigured, isDemoSandboxMode } from "@redakt/core/env";
import { composePromptMessages } from "@redakt/core/intelligence/prompt-context";
import { REDAKT_FOOTER_TEXT } from "@redakt/core/mail/composer-footer";
import { getStartSessionUser } from "@/src/server/auth.server";
import { getStartMailProvider } from "@/src/server/mail-provider.server";

function composeResponse(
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

function authoredDraft(text: string) {
  const footerIndex = text.lastIndexOf(REDAKT_FOOTER_TEXT);
  return footerIndex >= 0 ? text.slice(0, footerIndex).trimEnd() : text;
}

export const Route = createFileRoute("/api/mail/compose")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const user = await getStartSessionUser();
        if (!user) {
          return composeResponse(
            { error: "Your session has expired. Sign in again." },
            401,
          );
        }

        let input;
        try {
          input = parseComposeAssistInput(await request.json());
        } catch (error) {
          return composeResponse(
            {
              error:
                error instanceof Error
                  ? error.message
                  : "Enter a valid Smart Compose request.",
            },
            400,
          );
        }

        const sandboxMode = isDemoSandboxMode();
        if (!(await isAiFeatureEnabled(user, "composer"))) {
          return composeResponse(
            {
              error:
                "Turn on Smart Compose and agree to AI processing in AI settings.",
            },
            409,
          );
        }
        if (!sandboxMode && !isAiGatewayConfigured()) {
          return composeResponse(
            { error: "Smart Compose is not configured yet. Try again later." },
            503,
          );
        }

        const rateLimit = await consumeComposerRateLimit(user);
        const responseHeaders = rateLimitHeaders(
          rateLimit.limit,
          rateLimit.remaining,
          rateLimit.resetAt,
        );
        if (!rateLimit.allowed) {
          return composeResponse(
            {
              error:
                "Smart Compose was used too often. Try again in a few minutes.",
            },
            429,
            {
              ...responseHeaders,
              "Retry-After": String(rateLimit.retryAfterSeconds),
            },
          );
        }

        try {
          const provider = await getStartMailProvider(user, input.accountId);
          const detail = input.threadId
            ? await provider.getThread(input.threadId)
            : null;
          if (input.threadId && !detail) {
            return composeResponse(
              { error: "This conversation is no longer available." },
              404,
              responseHeaders,
            );
          }
          const context = {
            action: input.action,
            threadId: input.threadId,
            subject: input.subject || detail?.subject || "",
            recipients: input.recipients,
            draft: authoredDraft(input.draft),
            selection: input.selection,
            tone: input.tone,
            currentTime: new Date().toISOString(),
            mailboxOwner: {
              name: provider.account.displayName,
              email: provider.account.email,
            },
            messages: composePromptMessages(detail, provider.account.email),
          };
          if (sandboxMode) {
            return composeResponse(
              createMockComposeSuggestion(input),
              200,
              responseHeaders,
            );
          }
          const suggestion = await generateComposeText({
            userId: user.id,
            context,
            signal: request.signal,
          });
          return composeResponse(suggestion, 200, responseHeaders);
        } catch (error) {
          if (error instanceof AiProviderError) {
            return composeResponse(
              { error: error.message },
              error.kind === "rate_limit" ? 429 : 502,
              responseHeaders,
            );
          }
          return composeResponse(
            { error: "Smart Compose could not finish. Try again." },
            502,
            responseHeaders,
          );
        }
      },
    },
  },
});
