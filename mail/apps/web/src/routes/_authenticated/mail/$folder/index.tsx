import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { pageSearchToParams } from "@redakt/core/mail/query-params";
import { mailFolderHref, mailViewFromSegment } from "@redakt/core/mail/routes";
import { defaultMailAccountQueryOptions } from "@/src/queries/mail";

type LegacyFolderSearch = Record<string, string | string[] | undefined>;

export const Route = createFileRoute("/_authenticated/mail/$folder/")({
  validateSearch: (search: Record<string, unknown>): LegacyFolderSearch => {
    const validated: LegacyFolderSearch = {};
    for (const [key, value] of Object.entries(search)) {
      if (typeof value === "string") validated[key] = value;
      if (
        Array.isArray(value) &&
        value.every((item) => typeof item === "string")
      ) {
        validated[key] = value as string[];
      }
    }
    return validated;
  },
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps, params }) => {
    const folder = mailViewFromSegment(params.folder);
    if (!folder) throw notFound();
    const account = await context.queryClient.ensureQueryData(
      defaultMailAccountQueryOptions(),
    );
    throw redirect({
      href: mailFolderHref(
        folder,
        pageSearchToParams(deps),
        account.id,
      ),
    });
  },
});
