import { createFileRoute } from "@tanstack/react-router";
import TermsPage from "@/components/legal/terms-page";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of service · Redakt" },
      {
        name: "description",
        content:
          "Terms for using the Redakt website, hosted service, and email client.",
      },
    ],
  }),
  component: TermsPage,
});
