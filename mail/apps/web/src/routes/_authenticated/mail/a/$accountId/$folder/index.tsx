import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { FolderRoute, MailRouteNotFound } from "@/components/shell/app-shell";
import {
  threadQueryFromSearch,
  threadQueryToSearch,
} from "@redakt/core/mail/query-params";
import { folderQueryOptions } from "@/src/queries/mail";

type FolderSearch = {
  q?: string;
  unread?: "1";
  hasAttachment?: "1";
  sort?: "date" | "from" | "subject";
  order?: "asc";
  cursor?: string;
};

function validateFolderSearch(search: Record<string, unknown>): FolderSearch {
  const q = typeof search.q === "string" ? search.q : undefined;
  const sort =
    search.sort === "date" ||
    search.sort === "from" ||
    search.sort === "subject"
      ? search.sort
      : undefined;
  return {
    q: q?.trim() ? q : undefined,
    unread: search.unread === "1" ? "1" : undefined,
    hasAttachment: search.hasAttachment === "1" ? "1" : undefined,
    sort,
    order: search.order === "asc" ? "asc" : undefined,
    cursor:
      typeof search.cursor === "string" && search.cursor.length <= 2_048
        ? search.cursor
        : undefined,
  };
}

function folderQueryString(search: FolderSearch) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) {
    if (value !== undefined) params.set(key, value);
  }
  const query = threadQueryFromSearch(params);
  return threadQueryToSearch({
    ...query,
    limit: undefined,
    offset: 0,
  }).toString();
}

export const Route = createFileRoute(
  "/_authenticated/mail/a/$accountId/$folder/",
)({
  validateSearch: validateFolderSearch,
  loaderDeps: ({ search }) => ({ queryString: folderQueryString(search) }),
  loader: async ({ context, deps, params }) => {
    const data = await context.queryClient.ensureQueryData(
      folderQueryOptions(params.accountId, params.folder, deps.queryString),
    );
    if (data.status === "not-found") throw notFound();
    if (data.status === "redirect") throw redirect({ href: data.href });
    return data;
  },
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData?.status === "ready" ? loaderData.title : "Mail" }],
  }),
  notFoundComponent: MailRouteNotFound,
  component: AccountFolderPage,
});

function AccountFolderPage() {
  const { accountId, folder } = Route.useParams();
  const search = Route.useSearch();
  const { data } = useSuspenseQuery(
    folderQueryOptions(accountId, folder, folderQueryString(search)),
  );
  if (data.status !== "ready") return null;

  return (
    <FolderRoute
      key={`${accountId}:${data.folder}`}
      folder={data.folder}
      title={data.title}
      initialPage={data.initialPage}
      query={data.query}
    />
  );
}
