import { useSuspenseQuery } from "@tanstack/react-query";
import {
  Outlet,
  createFileRoute,
  notFound,
  redirect,
} from "@tanstack/react-router";
import { SettingsShell } from "@/components/settings/settings-shell";
import { AppShell } from "@/components/shell/app-shell";
import { MailShellLoading } from "@/components/shell/mail-shell-loading";
import {
  defaultMailAccountQueryOptions,
  mailShellQueryOptions,
} from "@/src/queries/mail";

const hostedAccountId = "hosted";

export const Route = createFileRoute("/_authenticated/mail/settings")({
  loader: async ({ context }) => {
    // Keep the inbox the user was in, so "Mail" leads back to it.
    const account = await context.queryClient.ensureQueryData(
      defaultMailAccountQueryOptions(),
    );
    let accountId = account.id;
    let data = await context.queryClient.ensureQueryData(
      mailShellQueryOptions(accountId),
    );
    // A mailbox that needs reconnecting redirects here; show the hosted
    // shell instead of looping.
    if (data.status !== "ready" && accountId !== hostedAccountId) {
      accountId = hostedAccountId;
      data = await context.queryClient.ensureQueryData(
        mailShellQueryOptions(accountId),
      );
    }
    if (data.status === "not-found") throw notFound();
    if (data.status === "redirect") throw redirect({ href: data.href });
    return { accountId };
  },
  pendingComponent: MailShellLoading,
  component: SettingsLayout,
});

function SettingsLayout() {
  const { accountId } = Route.useLoaderData();
  const { data } = useSuspenseQuery(mailShellQueryOptions(accountId));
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
      <SettingsShell>
        <Outlet />
      </SettingsShell>
    </AppShell>
  );
}
