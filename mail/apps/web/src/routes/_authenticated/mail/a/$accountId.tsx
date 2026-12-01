import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  Outlet,
  createFileRoute,
  notFound,
  redirect,
} from "@tanstack/react-router";
import { MailShellLoading } from "@/components/shell/mail-shell-loading";
import { AppShell } from "@/components/shell/app-shell";
import Link from "@/components/routing/navigation";
import { useEffect } from "react";
import type { MailAccount } from "@redakt/core/mail/types";
import {
  defaultMailAccountQueryOptions,
  mailShellQueryOptions,
} from "@/src/queries/mail";
import { rememberActiveMailAccount } from "@/src/server/mail.functions";

export const Route = createFileRoute(
  "/_authenticated/mail/a/$accountId",
)({
  loader: async ({ context, params }) => {
    const data = await context.queryClient.ensureQueryData(
      mailShellQueryOptions(params.accountId),
    );
    if (data.status === "not-found") throw notFound();
    if (data.status === "redirect") throw redirect({ href: data.href });
    return data;
  },
  pendingComponent: MailShellLoading,
  notFoundComponent: MailAccountNotFound,
  component: MailAccountLayout,
});

function MailAccountLayout() {
  const { accountId } = Route.useParams();
  const { data } = useSuspenseQuery(mailShellQueryOptions(accountId));
  useRememberMailAccount(data.status === "ready" ? data.account : null);
  if (data.status !== "ready") return null;

  return (
    <AppShell
      user={data.user}
      accounts={data.accounts}
      account={data.account}
      initialDomain={data.initialDomain}
      folderCounts={data.folderCounts}
      collections={data.collections}
      initialPreferences={data.initialPreferences}
      initialAiSettings={data.initialAiSettings}
      showDnsPendingBanner={data.showDnsPendingBanner}
      demoMode={data.demoMode}
      sandboxMode={data.sandboxMode}
    >
      <Outlet />
    </AppShell>
  );
}

/**
 * Saves the open inbox so /mail, settings, and other links without an
 * account return here instead of the first connected mailbox.
 */
function useRememberMailAccount(account: MailAccount | null) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!account) return;
    const { queryKey } = defaultMailAccountQueryOptions();
    if (queryClient.getQueryData(queryKey)?.id === account.id) return;
    queryClient.setQueryData(queryKey, account);
    void rememberActiveMailAccount({ data: { accountId: account.id } }).catch(
      () => queryClient.invalidateQueries({ queryKey }),
    );
  }, [account, queryClient]);
}

function MailAccountNotFound() {
  return (
    <main id="main">
      <h1>Mail account not found</h1>
      <Link href="/mail">Open your mailbox</Link>
    </main>
  );
}
