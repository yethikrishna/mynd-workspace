import { createFileRoute, redirect } from "@tanstack/react-router";
import { defaultMailAccountQueryOptions } from "@/src/queries/mail";

export const Route = createFileRoute("/_authenticated/mail/")({
  loader: async ({ context }) => {
    const account = await context.queryClient.ensureQueryData(
      defaultMailAccountQueryOptions(),
    );
    throw redirect({
      to: "/mail/a/$accountId/$folder",
      params: { accountId: account.id, folder: "inbox" },
    });
  },
});
