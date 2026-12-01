import {
  createCsrfMiddleware,
  createMiddleware,
  createStart,
} from "@tanstack/react-start";
import { isDemoSandboxMode } from "@redakt/core/env";

const csrfMiddleware = createCsrfMiddleware({
  filter: (context) => context.handlerType === "serverFn",
});

const demoSandboxCacheMiddleware = createMiddleware().server(
  async ({ next }) => {
    const result = await next();
    if (!isDemoSandboxMode()) return result;

    const headers = new Headers(result.response.headers);
    headers.set("Cache-Control", "private, no-store");
    return {
      ...result,
      response: new Response(result.response.body, {
        headers,
        status: result.response.status,
        statusText: result.response.statusText,
      }),
    };
  },
);

export const startInstance = createStart(() => ({
  requestMiddleware: [demoSandboxCacheMiddleware, csrfMiddleware],
}));
