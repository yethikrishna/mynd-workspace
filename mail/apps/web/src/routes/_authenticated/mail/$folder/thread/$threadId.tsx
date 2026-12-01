import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { pageSearchToParams } from "@redakt/core/mail/query-params";
import { mailThreadHref, mailViewFromSegment } from "@redakt/core/mail/routes";
import { defaultMailAccountQueryOptions } from "@/src/queries/mail";

type LegacyThreadSearch = Record<string, string | string[] | undefined>;

export const Route = createFileRoute(
  "/_authenticated/mail/$folder/thread/$threadId",
)({
  validateSearch: (search: Record<string, unknown>): LegacyThreadSearch => {
    const validated: LegacyThreadSearch = {};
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
      href: mailThreadHref(
        folder,
        params.threadId,
        pageSearchToParams(deps),
        account.id,
      ),
    });
  },
});
