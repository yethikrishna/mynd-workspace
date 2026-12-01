import { createFileRoute } from "@tanstack/react-router";
import { DomainsSettings } from "@/components/settings/domains-settings";

export const Route = createFileRoute(
  "/_authenticated/mail/settings/domains",
)({
  head: () => ({ meta: [{ title: "Domains and delivery settings" }] }),
  component: DomainsSettings,
});
