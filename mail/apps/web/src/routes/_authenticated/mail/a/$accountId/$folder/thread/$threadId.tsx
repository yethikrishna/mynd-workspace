import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { MailThreadLoading } from "@/components/mail/loading-state";
import {
  DraftRoute,
  MailRouteNotFound,
  ThreadRoute,
} from "@/components/shell/app-shell";
import {
  threadQueryFromSearch,
  threadQueryToSearch,
} from "@redakt/core/mail/query-params";
import { threadQueryOptions } from "@/src/queries/mail";

type ThreadSearch = {
  q?: string;
  unread?: "1";
  hasAttachment?: "1";
  sort?: "date" | "from" | "subject";
  order?: "asc";
  cursor?: string;
  reply?: "1";
};

function validateThreadSearch(search: Record<string, unknown>): ThreadSearch {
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
    reply: search.reply === "1" ? "1" : undefined,
  };
}

function threadQueryString(search: ThreadSearch) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) {
    if (value !== undefined) params.set(key, value);
  }
  const query = threadQueryFromSearch(params);
  const normalized = threadQueryToSearch({
    ...query,
    limit: undefined,
    offset: 0,
  });
  if (search.reply) normalized.set("reply", search.reply);
  return normalized.toString();
}

export const Route = createFileRoute(
  "/_authenticated/mail/a/$accountId/$folder/thread/$threadId",
)({
  validateSearch: validateThreadSearch,
  loaderDeps: ({ search }) => ({ queryString: threadQueryString(search) }),
  loader: async ({ context, deps, params }) => {
    const data = await context.queryClient.ensureQueryData(
      threadQueryOptions(
        params.accountId,
        params.folder,
        params.threadId,
        deps.queryString,
      ),
    );
    if (data.status === "not-found") throw notFound();
    if (data.status === "redirect") throw redirect({ href: data.href });
    return data;
  },
  head: ({ loaderData }) => ({
    meta: [
      {
        title:
          loaderData?.status === "ready"
            ? loaderData.detail.subject || "Conversation"
            : "Conversation",
      },
    ],
  }),
  pendingComponent: MailThreadLoading,
  notFoundComponent: MailRouteNotFound,
  component: AccountThreadPage,
});

function AccountThreadPage() {
  const { accountId, folder, threadId } = Route.useParams();
  const search = Route.useSearch();
  const { data } = useSuspenseQuery(
    threadQueryOptions(
      accountId,
      folder,
      threadId,
      threadQueryString(search),
    ),
  );
  if (data.status !== "ready") return null;
  if (data.detail.draftId) return <DraftRoute detail={data.detail} />;

  return (
    <ThreadRoute
      folder={data.folder}
      detail={data.detail}
      query={data.query}
      initialReplyMode={data.initialReplyMode}
    />
  );
}
