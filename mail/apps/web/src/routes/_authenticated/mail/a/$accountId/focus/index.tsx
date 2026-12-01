import { createFileRoute } from "@tanstack/react-router";
import { FocusView } from "@/components/focus/focus-view";

export const Route = createFileRoute(
  "/_authenticated/mail/a/$accountId/focus/",
)({
  head: () => ({ meta: [{ title: "Focus" }] }),
  component: FocusView,
});
