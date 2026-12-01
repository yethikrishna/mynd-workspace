import { createFileRoute } from "@tanstack/react-router";
import { AiSettings } from "@/components/settings/ai-settings";

export const Route = createFileRoute("/_authenticated/mail/settings/ai")({
  head: () => ({ meta: [{ title: "AI settings" }] }),
  component: AiSettings,
});
