import { createFileRoute } from "@tanstack/react-router";
import { threadQueryFromSearch } from "@redakt/core/mail/query-params";
import {
  isKnownMailView,
  isMailFolder,
  isMailView,
} from "@redakt/core/mail/routes";
import { getStartSessionUser } from "@/src/server/auth.server";
import { getStartMailProvider } from "@/src/server/mail-provider.server";

export const Route = createFileRoute("/api/mail/threads/")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const startedAt = performance.now();
        const user = await getStartSessionUser();
        if (!user) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }

        const params = new URL(request.url).searchParams;
        const folder = params.get("folder") ?? "inbox";
        if (!isMailView(folder)) {
          return Response.json({ error: "Invalid folder" }, { status: 400 });
        }
        const provider = await getStartMailProvider(user, params.get("account"));
        if (!isMailFolder(folder)) {
          const collections = await provider.listCollections();
          if (!isKnownMailView(folder, collections)) {
            return Response.json({ error: "Invalid folder" }, { status: 400 });
          }
        }
        const page = await provider.listThreads(
          folder,
          threadQueryFromSearch(params),
        );
        return Response.json(page, {
          headers: {
            "Server-Timing": `mail-list;dur=${(performance.now() - startedAt).toFixed(1)}`,
          },
        });
      },
    },
  },
});
