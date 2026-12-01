import { Outlet, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute(
  "/_authenticated/mail/a/$accountId/$folder",
)({
  component: Outlet,
});
