import { createFileRoute } from "@tanstack/react-router";
import {
  deleteMailCollectionAppearance,
  saveMailCollectionAppearance,
} from "@redakt/core/data/collection-appearances";
import {
  normalizeCollectionColor,
  normalizeCollectionIcon,
} from "@redakt/core/mail/collection-appearance";
import { normalizeCollectionName } from "@redakt/core/mail/collections";
import type { MailCollection } from "@redakt/core/mail/types";
import { getStartSessionUser } from "@/src/server/auth.server";
import { getStartMailProvider } from "@/src/server/mail-provider.server";

function mutationError(error: unknown, fallback: string) {
  return error instanceof Error &&
    /^(A (folder|label) with this name already exists\.|(Folder|Label) not found\.|Mailbox isn’t ready\. Finish domain setup first\.|Unable to open this mailbox\.|Inbox is unavailable\.)$/.test(
      error.message,
    )
    ? error.message
    : fallback;
}

export const Route = createFileRoute("/api/mail/collections/$id")({
  server: {
    handlers: {
      PATCH: async ({ request, params }) => {
        const user = await getStartSessionUser();
        if (!user) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }
        const body = (await request.json().catch(() => null)) as {
          name?: unknown;
          icon?: unknown;
          color?: unknown;
        } | null;
        const name = normalizeCollectionName(body?.name);
        if (!name) {
          return Response.json(
            { error: "Enter a name between 1 and 64 characters." },
            { status: 400 },
          );
        }

        const appearanceRequested =
          body?.icon !== undefined || body?.color !== undefined;
        const icon = normalizeCollectionIcon(body?.icon);
        const color = normalizeCollectionColor(body?.color);
        if (appearanceRequested && (!icon || !color)) {
          return Response.json(
            { error: "Choose a valid folder icon and color." },
            { status: 400 },
          );
        }

        const accountId = new URL(request.url).searchParams.get("account");
        const provider = await getStartMailProvider(user, accountId);
        let collection: MailCollection;
        try {
          collection = await provider.renameCollection(params.id, name);
        } catch (error) {
          return Response.json(
            {
              error: mutationError(
                error,
                `Unable to rename this ${provider.account.connector === "gmail" ? "label" : "folder"}. Try again.`,
              ),
            },
            { status: 400 },
          );
        }

        if (icon && color && collection.kind === "folder") {
          try {
            collection = await saveMailCollectionAppearance(
              user,
              provider.account.id,
              collection,
              { icon, color },
            );
          } catch (error) {
            console.error("Unable to save mail collection appearance", error);
            return Response.json({
              collection,
              warning: "Folder renamed, but its appearance could not be saved.",
            });
          }
        }

        return Response.json({ collection });
      },
      DELETE: async ({ request, params }) => {
        const user = await getStartSessionUser();
        if (!user) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }
        const accountId = new URL(request.url).searchParams.get("account");
        const provider = await getStartMailProvider(user, accountId);
        const term = provider.account.connector === "gmail" ? "label" : "folder";
        try {
          const deleted = await provider.deleteCollection(params.id);
          if (!deleted) {
            return Response.json(
              { error: term === "label" ? "Label not found." : "Folder not found." },
              { status: 404 },
            );
          }
        } catch (error) {
          return Response.json(
            {
              error: mutationError(
                error,
                `Unable to delete this ${term}. Try again.`,
              ),
            },
            { status: 400 },
          );
        }

        try {
          await deleteMailCollectionAppearance(
            user,
            provider.account.id,
            params.id,
          );
        } catch (error) {
          console.error("Unable to delete mail collection appearance", error);
        }
        return Response.json({ deleted: true });
      },
    },
  },
});
