import { createMockPreparedReply } from "@redakt/core/ai/focus-mock";
import { isAiFeatureEnabled } from "@redakt/core/data/ai-settings";
import {
  getPreparedReply,
  isOfferable,
} from "@redakt/core/data/prepared-replies";
import { isDemoMode } from "@redakt/core/env";
import { threadFingerprint } from "@redakt/core/intelligence/fingerprint";
import {
  recordReplyDismissed,
  recordReplyInserted,
} from "@redakt/core/intelligence/record-reply";
import { createFileRoute } from "@tanstack/react-router";
import { getStartSessionUser } from "@/src/server/auth.server";
import { getStartMailProvider } from "@/src/server/mail-provider.server";

function json(body: unknown, status = 200) {
  return Response.json(body, {
    headers: { "Cache-Control": "private, no-store" },
    status,
  });
}

function target(request: Request) {
  const params = new URL(request.url).searchParams;
  const accountId = params.get("account");
  const threadId = params.get("thread");
  return accountId && threadId ? { accountId, threadId } : null;
}

export const Route = createFileRoute("/api/mail/prepared-replies")({
  server: {
    handlers: {
      // The user removed the prepared reply. It is not offered again unless
      // a new message arrives.
      DELETE: async ({ request }) => {
        const user = await getStartSessionUser();
        if (!user) {
          return json({ error: "Unauthorized" }, 401);
        }
        const params = target(request);
        if (!params) {
          return json({ error: "Choose a conversation." }, 400);
        }
        await recordReplyDismissed(user, params.accountId, params.threadId);
        return new Response(null, { status: 204 });
      },
      // The prepared reply for a conversation, if one is ready and still
      // matches the conversation as it is now.
      GET: async ({ request }) => {
        const user = await getStartSessionUser();
        if (!user) {
          return json({ error: "Unauthorized" }, 401);
        }
        const params = target(request);
        if (!params) {
          return json({ error: "Choose a conversation." }, 400);
        }
        if (isDemoMode()) {
          // The sample mailbox ships two drafted replies once Focus is on.
          if (!(await isAiFeatureEnabled(user, "focus"))) {
            return json({ reply: null });
          }
          const suggestion = createMockPreparedReply(params.threadId);
          return json({ reply: suggestion ? { suggestion } : null });
        }
        if (!(await isAiFeatureEnabled(user, "prepareReplies"))) {
          return json({ reply: null });
        }

        const reply = await getPreparedReply(
          user.id,
          params.accountId,
          params.threadId
        );
        if (!(reply && isOfferable(reply.status))) {
          return json({ reply: null });
        }
        const provider = await getStartMailProvider(user, params.accountId);
        const thread = await provider
          .getThread(params.threadId)
          .catch(() => null);
        if (!thread || threadFingerprint(thread) !== reply.fingerprint) {
          return json({ reply: null });
        }
        return json({ reply: { suggestion: reply.suggestion } });
      },

      // The composer filled in the prepared reply.
      POST: async ({ request }) => {
        const user = await getStartSessionUser();
        if (!user) {
          return json({ error: "Unauthorized" }, 401);
        }
        const params = target(request);
        if (!params) {
          return json({ error: "Choose a conversation." }, 400);
        }
        await recordReplyInserted(user, params.accountId, params.threadId);
        return new Response(null, { status: 204 });
      },
    },
  },
});
