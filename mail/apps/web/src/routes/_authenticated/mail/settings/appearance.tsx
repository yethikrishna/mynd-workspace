import { createFileRoute } from "@tanstack/react-router";
import { AppearanceSettings } from "@/components/settings/appearance-settings";

export const Route = createFileRoute(
  "/_authenticated/mail/settings/appearance",
)({
  head: () => ({ meta: [{ title: "Appearance and reading settings" }] }),
  component: AppearanceSettings,
});
