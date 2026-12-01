import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { AccountSettings } from "@/components/settings/account-settings";
import { accountSettingsQueryOptions } from "@/src/queries/settings";

type AccountSearch = {
  connected?: boolean;
  welcome?: "google";
  error?: "reauthorize" | "other";
};

export const Route = createFileRoute(
  "/_authenticated/mail/settings/account",
)({
  validateSearch: (search: Record<string, unknown>): AccountSearch => ({
    connected: search.connected ? true : undefined,
    welcome: search.welcome === "google" ? "google" : undefined,
    error:
      search.error === "reauthorize"
        ? "reauthorize"
        : search.error
          ? "other"
          : undefined,
  }),
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(accountSettingsQueryOptions()),
  head: () => ({ meta: [{ title: "Account settings" }] }),
  component: AccountSettingsPage,
});

function AccountSettingsPage() {
  const { data } = useSuspenseQuery(accountSettingsQueryOptions());
  const search = Route.useSearch();
  const mailNotice = search.connected
    ? "connected"
    : search.welcome === "google"
      ? "google-auth"
      : search.error === "reauthorize"
        ? "reauthorize"
        : search.error
          ? "error"
          : undefined;
  return (
    <AccountSettings
      accounts={data.accounts}
      googleEnabled={data.googleEnabled}
      mailNotice={mailNotice}
    />
  );
}
