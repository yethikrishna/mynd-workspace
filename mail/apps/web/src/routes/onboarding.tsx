import { createFileRoute } from "@tanstack/react-router";
import { Onboarding } from "@/components/shell/onboarding";
import { getPublicSessionState } from "@/src/server/public.functions";

type OnboardingSearch = {
  add?: "account";
  auth?: "gmail";
};

export const Route = createFileRoute("/onboarding")({
  validateSearch: (search: Record<string, unknown>): OnboardingSearch => ({
    add: search.add === "account" ? "account" : undefined,
    auth: search.auth === "gmail" ? "gmail" : undefined,
  }),
  loaderDeps: ({ search }) => search,
  loader: async ({ deps }) => {
    const state = await getPublicSessionState();
    const addingAccount = Boolean(
      state.user && !state.demoMode && deps.add === "account",
    );

    return {
      authenticated: Boolean(state.user) && !addingAccount,
      addingAccount,
      googleEnabled: state.googleEnabled,
      initialName: addingAccount ? undefined : state.user?.name,
      initialError:
        state.googleEnabled && deps.auth === "gmail"
          ? "Gmail wasn’t connected. Choose Gmail to try again."
          : undefined,
    };
  },
  head: () => ({ meta: [{ title: "Set up Redakt" }] }),
  component: OnboardingPage,
});

function OnboardingPage() {
  return <Onboarding {...Route.useLoaderData()} />;
}
