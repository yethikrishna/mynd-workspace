import { createServerFn } from "@tanstack/react-start";
import { areGoogleCtasEnabled, isDemoMode } from "@redakt/core/env";
import { getInitialLoginFields } from "@redakt/core/login";
import { getStartSessionUser } from "./auth.server";

export const getPublicSessionState = createServerFn({ method: "GET" }).handler(
  async () => {
    const user = await getStartSessionUser();
    const demoMode = isDemoMode();

    return {
      user,
      demoMode,
      googleEnabled: areGoogleCtasEnabled(),
      initialLogin: getInitialLoginFields(demoMode),
      mailHref: user ? "/mail/inbox" : null,
    };
  },
);
