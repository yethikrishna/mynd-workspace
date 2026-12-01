import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";
import { StartNavigationProvider } from "@/components/routing/start-navigation-provider";
import { sessionQueryOptions } from "@/src/queries/session";

export const Route = createFileRoute("/_authenticated")({
  beforeLoad: async ({ context }) => {
    const user = await context.queryClient.ensureQueryData(
      sessionQueryOptions(),
    );
    if (!user) throw redirect({ to: "/" });
    return { user };
  },
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  return (
    <StartNavigationProvider>
      <Outlet />
    </StartNavigationProvider>
  );
}
