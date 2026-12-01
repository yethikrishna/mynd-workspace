import { createFileRoute, redirect } from "@tanstack/react-router";
import { LoginScreen } from "@/components/shell/login-screen";
import { getPublicSessionState } from "@/src/server/public.functions";

type HomeSearch = {
  add?: "account";
  auth?: "google";
};

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): HomeSearch => ({
    add: search.add === "account" ? "account" : undefined,
    auth: search.auth === "google" ? "google" : undefined,
  }),
  loaderDeps: ({ search }) => search,
  loader: async ({ deps }) => {
    const state = await getPublicSessionState();
    const addingAccount = Boolean(
      state.user && !state.demoMode && deps.add === "account",
    );

    if (state.mailHref && !addingAccount) {
      throw redirect({ href: state.mailHref });
    }

    return {
      addingAccount,
      googleEnabled: state.googleEnabled,
      initialLogin: state.initialLogin,
      initialError:
        state.googleEnabled && deps.auth === "google"
          ? "Google sign-in wasn’t completed. Try again when you’re ready."
          : undefined,
    };
  },
  head: () => ({
    meta: [
      { title: "Redakt" },
      {
        name: "description",
        content: "A focused email client for Gmail and custom domains.",
      },
    ],
  }),
  component: HomePage,
});

function HomePage() {
  const data = Route.useLoaderData();

  return (
    <LoginScreen
      initialLogin={data.initialLogin}
      initialError={data.initialError}
      googleEnabled={data.googleEnabled}
      addingAccount={data.addingAccount}
    />
  );
}
