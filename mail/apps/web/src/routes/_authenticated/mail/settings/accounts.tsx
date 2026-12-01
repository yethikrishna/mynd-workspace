import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute(
  "/_authenticated/mail/settings/accounts",
)({
  validateSearch: (search: Record<string, unknown>) => search,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(deps)) {
      if (typeof value === "string") query.set(key, value);
    }
    throw redirect({
      href: query.size
        ? `/mail/settings/account?${query}`
        : "/mail/settings/account",
    });
  },
});
