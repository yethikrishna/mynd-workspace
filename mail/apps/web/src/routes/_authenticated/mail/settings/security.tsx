import { createFileRoute } from "@tanstack/react-router";
import { SecuritySettings } from "@/components/settings/security-settings";

export const Route = createFileRoute(
  "/_authenticated/mail/settings/security",
)({
  head: () => ({ meta: [{ title: "Security settings" }] }),
  component: SecuritySettings,
});
