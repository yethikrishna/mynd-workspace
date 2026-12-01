import { createServerFn } from "@tanstack/react-start";
import { areGoogleCtasEnabled } from "@redakt/core/env";
import { listMailAccounts } from "@redakt/core/mail/accounts";
import { getStartSessionUser } from "./auth.server";

export const getAccountSettingsData = createServerFn({ method: "GET" }).handler(
  async () => {
    const user = await getStartSessionUser();
    if (!user) throw new Error("Unauthorized");
    return {
      accounts: await listMailAccounts(user),
      googleEnabled: areGoogleCtasEnabled(),
    };
  },
);
