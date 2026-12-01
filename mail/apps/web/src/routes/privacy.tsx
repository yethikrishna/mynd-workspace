import { createFileRoute } from "@tanstack/react-router";
import PrivacyPage from "@/components/legal/privacy-page";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy policy · Redakt" },
      {
        name: "description",
        content:
          "How Redakt accesses, uses, stores, shares, and deletes personal and Google user data.",
      },
    ],
  }),
  component: PrivacyPage,
});
