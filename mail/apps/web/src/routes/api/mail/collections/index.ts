import { createFileRoute } from "@tanstack/react-router";
import { saveMailCollectionAppearance } from "@redakt/core/data/collection-appearances";
import {
  normalizeCollectionColor,
  normalizeCollectionIcon,
} from "@redakt/core/mail/collection-appearance";
import { normalizeCollectionName } from "@redakt/core/mail/collections";
import type { MailCollection } from "@redakt/core/mail/types";
import { getStartSessionUser } from "@/src/server/auth.server";
import { getStartMailProvider } from "@/src/server/mail-provider.server";

export const Route = createFileRoute("/api/mail/collections/")({
  server: {
    handlers: {
      POST: async ({ request }) => {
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
          collection = await provider.createCollection(name);
        } catch (error) {
          const message =
            error instanceof Error &&
            /^A (folder|label) with this name/.test(error.message)
              ? error.message
              : `Unable to create this ${provider.account.connector === "gmail" ? "label" : "folder"}. Try again.`;
          return Response.json({ error: message }, { status: 400 });
        }

        if (icon && color) {
          try {
            collection = await saveMailCollectionAppearance(
              user,
              provider.account.id,
              collection,
              { icon, color },
            );
          } catch (error) {
            console.error("Unable to save mail collection appearance", error);
            return Response.json(
              {
                collection,
                warning: "Folder created, but its appearance could not be saved.",
              },
              { status: 201 },
            );
          }
        }

        return Response.json({ collection }, { status: 201 });
      },
    },
  },
});
