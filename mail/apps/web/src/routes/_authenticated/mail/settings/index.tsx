import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/mail/settings/")({
  loader: () => {
    throw redirect({ to: "/mail/settings/account" });
  },
});
