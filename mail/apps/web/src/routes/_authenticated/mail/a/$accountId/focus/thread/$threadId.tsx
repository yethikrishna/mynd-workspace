import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { MailThreadLoading } from "@/components/mail/loading-state";
import { MailRouteNotFound, ThreadRoute } from "@/components/shell/app-shell";
import { threadQueryOptions } from "@/src/queries/mail";

type FocusThreadSearch = { reply?: "1" };

function queryString(search: FocusThreadSearch) {
  return search.reply ? "reply=1" : "";
}

export const Route = createFileRoute(
  "/_authenticated/mail/a/$accountId/focus/thread/$threadId",
)({
  validateSearch: (search: Record<string, unknown>): FocusThreadSearch => ({
    reply: search.reply === "1" ? "1" : undefined,
  }),
  loaderDeps: ({ search }) => ({ queryString: queryString(search) }),
  loader: async ({ context, deps, params }) => {
    const data = await context.queryClient.ensureQueryData(
      threadQueryOptions(
        params.accountId,
        "inbox",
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
  component: FocusThreadPage,
});

function FocusThreadPage() {
  const { accountId, threadId } = Route.useParams();
  const search = Route.useSearch();
  const { data } = useSuspenseQuery(
    threadQueryOptions(accountId, "inbox", threadId, queryString(search)),
  );
  if (data.status !== "ready") return null;
  return (
    <ThreadRoute
      folder="inbox"
      detail={data.detail}
      query={{}}
      sourceView="focus"
      initialReplyMode={data.initialReplyMode}
    />
  );
}
