import { createFileRoute } from "@tanstack/react-router";
import { parseAiSettingsInput } from "@redakt/core/ai/settings";
import {
  deleteAiSettings,
  getAiSettings,
  markAiSettingsReviewed,
  saveAiSettings,
} from "@redakt/core/data/ai-settings";
import { getWorkerClientConfig } from "@redakt/core/env";
import { enqueueWorkerJob } from "@redakt/core/jobs/worker-client";
import { listMailAccounts } from "@redakt/core/mail/accounts";
import type { SessionUser } from "@redakt/core/session-user";
import { getStartSessionUser } from "@/src/server/auth.server";

async function prepareFocus(user: SessionUser) {
  const worker = getWorkerClientConfig();
  if (!worker) return;
  const accounts = await listMailAccounts(user).catch(() => []);
  await Promise.all(
    accounts
      .filter((account) => account.status === "connected")
      .map((account) =>
        enqueueWorkerJob(worker, "mail.ingest", {
          userId: user.id,
          accountId: account.id,
        }),
      ),
  );
}

function unauthorized() {
  return Response.json(
    { error: "Your session has expired. Sign in again." },
    { status: 401 },
  );
}

export const Route = createFileRoute("/api/settings/ai")({
  server: {
    handlers: {
      GET: async () => {
        const user = await getStartSessionUser();
        return user
          ? Response.json({ settings: await getAiSettings(user) })
          : unauthorized();
      },
      PUT: async ({ request }) => {
        const user = await getStartSessionUser();
        if (!user) return unauthorized();
        try {
          const input = parseAiSettingsInput(await request.json());
          const settings = await saveAiSettings(user, input);
          // Prepare Focus right away, so the first visit is already sorted.
          if (settings.enabled) await prepareFocus(user);
          return Response.json({ settings });
        } catch (error) {
          return Response.json(
            {
              error:
                error instanceof Error
                  ? error.message
                  : "Unable to save AI settings.",
            },
            { status: 400 },
          );
        }
      },
      PATCH: async () => {
        const user = await getStartSessionUser();
        return user
          ? Response.json({ settings: await markAiSettingsReviewed(user) })
          : unauthorized();
      },
      DELETE: async () => {
        const user = await getStartSessionUser();
        if (!user) return unauthorized();
        await deleteAiSettings(user);
        return Response.json({ settings: await getAiSettings(user) });
      },
    },
  },
});
