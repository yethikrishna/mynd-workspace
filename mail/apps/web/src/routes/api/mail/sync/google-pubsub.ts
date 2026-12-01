import { createFileRoute } from "@tanstack/react-router";
import { createRemoteJWKSet, jwtVerify } from "jose";
import {
  listStoredMailAccountsByEmail,
  updateMailAccountSyncState,
} from "@redakt/core/data/mail-accounts";
import {
  getGooglePubSubConfig,
  getWorkerClientConfig,
} from "@redakt/core/env";
import { GmailClient } from "@redakt/core/gmail/client";
import { enqueueWorkerJob } from "@redakt/core/jobs/worker-client";

const googleKeys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);

type PubSubEnvelope = {
  message?: { data?: string; messageId?: string };
  subscription?: string;
};

function parseNotification(data: string) {
  try {
    const decoded = JSON.parse(Buffer.from(data, "base64").toString("utf8")) as {
      emailAddress?: unknown;
      historyId?: unknown;
    };
    if (
      typeof decoded.emailAddress !== "string" ||
      (typeof decoded.historyId !== "string" &&
        typeof decoded.historyId !== "number")
    ) {
      return null;
    }
    return {
      emailAddress: decoded.emailAddress,
      historyId: String(decoded.historyId),
    };
  } catch {
    return null;
  }
}

export const Route = createFileRoute("/api/mail/sync/google-pubsub")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const config = getGooglePubSubConfig();
        if (!config) {
          return Response.json({ error: "Not configured" }, { status: 503 });
        }
        const authorization = request.headers.get("authorization") ?? "";
        const token = authorization.startsWith("Bearer ")
          ? authorization.slice(7)
          : "";
        if (!token) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }

        try {
          const { payload } = await jwtVerify(token, googleKeys, {
            issuer: ["https://accounts.google.com", "accounts.google.com"],
            audience: config.audience,
          });
          if (
            payload.email !== config.serviceAccountEmail ||
            payload.email_verified !== true
          ) {
            return Response.json({ error: "Unauthorized" }, { status: 401 });
          }
        } catch {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }

        const envelope = (await request.json().catch(() => null)) as
          | PubSubEnvelope
          | null;
        const data = envelope?.message?.data;
        if (!data) {
          return Response.json({ error: "Invalid message" }, { status: 400 });
        }

        const notification = parseNotification(data);
        if (!notification) {
          return Response.json({ error: "Invalid message" }, { status: 400 });
        }
        const accounts = await listStoredMailAccountsByEmail(
          "gmail",
          notification.emailAddress,
        );
        await Promise.all(
          accounts.map((account) =>
            updateMailAccountSyncState(account.id, { changed: true }),
          ),
        );
        for (const account of accounts) GmailClient.invalidateMailbox(account.id);
        // Mail arrives in bursts. The worker keeps one pending update per
        // mailbox, so a 30 s delay folds a burst into a single run.
        const worker = getWorkerClientConfig();
        await Promise.all(
          accounts.map((account) =>
            enqueueWorkerJob(
              worker,
              "mail.ingest",
              { userId: account.userId, accountId: account.id },
              { startAfterSeconds: 30 },
            ),
          ),
        );
        return new Response(null, { status: 204 });
      },
    },
  },
});
