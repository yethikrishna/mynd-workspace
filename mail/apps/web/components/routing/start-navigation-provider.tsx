import { useMemo, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useRouter as useStartRouter,
  useRouterState,
} from "@tanstack/react-router";
import {
  NavigationProvider,
  type AppRouter,
} from "./navigation";

export function StartNavigationProvider({ children }: { children: ReactNode }) {
  const startRouter = useStartRouter();
  const queryClient = useQueryClient();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const router = useMemo<AppRouter>(
    () => ({
      push: (href, options) =>
        startRouter.navigate({ to: href, resetScroll: options?.scroll !== false }),
      replace: (href, options) =>
        startRouter.navigate({
          to: href,
          replace: true,
          resetScroll: options?.scroll !== false,
        }),
      refresh: () => startRouter.invalidate(),
      preload: async (href) => {
        await startRouter.preloadRoute({ to: href });
      },
      invalidateMailAccount: async (accountId) => {
        await queryClient.invalidateQueries({
          predicate: ({ queryKey }) =>
            queryKey[0] === "mail" && queryKey.includes(accountId),
        });
        await startRouter.invalidate();
      },
      refreshMailData: async (accountId) => {
        await queryClient.invalidateQueries({
          predicate: ({ queryKey }) =>
            queryKey[0] === "mail" && queryKey.includes(accountId),
        });
      },
    }),
    [queryClient, startRouter],
  );

  return (
    <NavigationProvider pathname={pathname} router={router}>
      {children}
    </NavigationProvider>
  );
}
