import { createFileRoute } from "@tanstack/react-router";
import { isMailView } from "@redakt/core/mail/routes";
import { getStartSessionUser } from "@/src/server/auth.server";
import { getStartMailProvider } from "@/src/server/mail-provider.server";

export const Route = createFileRoute("/api/mail/threads/$id")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const user = await getStartSessionUser();
        if (!user) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }
        const provider = await getStartMailProvider(
          user,
          new URL(request.url).searchParams.get("account"),
        );
        const thread = await provider.getThread(params.id);
        return thread
          ? Response.json({ thread })
          : Response.json({ error: "Not found" }, { status: 404 });
      },
      PATCH: async ({ request, params }) => {
        const user = await getStartSessionUser();
        if (!user) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }
        const body = (await request.json().catch(() => null)) as {
          unread?: unknown;
          action?: unknown;
          fromFolder?: unknown;
          starred?: unknown;
          destination?: unknown;
          collectionId?: unknown;
          selected?: unknown;
        } | null;
        const provider = await getStartMailProvider(
          user,
          new URL(request.url).searchParams.get("account"),
        );

        let updated = false;
        if (typeof body?.unread === "boolean") {
          updated = await provider.setThreadUnread(params.id, body.unread);
        } else if (
          body?.action === "archive" &&
          typeof body.fromFolder === "string" &&
          isMailView(body.fromFolder)
        ) {
          updated = await provider.archiveThread(params.id, body.fromFolder);
        } else if (
          body?.action === "star" &&
          typeof body.starred === "boolean"
        ) {
          updated = await provider.setThreadStarred(params.id, body.starred);
        } else if (
          body?.action === "move" &&
          (body.destination === "inbox" ||
            body.destination === "spam" ||
            body.destination === "trash") &&
          typeof body.fromFolder === "string" &&
          isMailView(body.fromFolder)
        ) {
          updated = await provider.moveThread(
            params.id,
            body.destination,
            body.fromFolder,
          );
        } else if (
          body?.action === "collection" &&
          typeof body.collectionId === "string" &&
          body.collectionId.length > 0 &&
          body.collectionId.length <= 512 &&
          typeof body.selected === "boolean" &&
          typeof body.fromFolder === "string" &&
          isMailView(body.fromFolder)
        ) {
          updated = await provider.setThreadCollection(
            params.id,
            body.collectionId,
            body.selected,
            body.fromFolder,
          );
        } else {
          return Response.json(
            { error: "Invalid thread update" },
            { status: 400 },
          );
        }

        return updated
          ? Response.json({ ok: true })
          : Response.json({ error: "Not found" }, { status: 404 });
      },
    },
  },
});
