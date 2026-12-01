import { Hono } from "hono";
import { bearerAuth } from "hono/bearer-auth";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import { requestId } from "hono/request-id";
import { z } from "zod";
import type { Logger } from "./logger.ts";
import { JobDataError, UnknownJobError, type JobQueue } from "./queue.ts";

const enqueueBodySchema = z.strictObject({
  data: z.record(z.string(), z.unknown()).optional(),
  startAfterSeconds: z.number().int().min(0).max(7 * 24 * 60 * 60).optional(),
  priority: z.number().int().min(-100).max(100).optional(),
});

type AppQueue = Pick<
  JobQueue,
  "isReady" | "isEnqueueable" | "enqueue" | "summaries"
>;

export type ReplyStats = {
  since: string;
  outcomes: Record<string, number>;
  /** Share of prepared replies that were sent, or null with no data. */
  usedRate: number | null;
};

export function createApp({
  queue,
  apiToken,
  log,
  replyStats,
}: {
  queue: AppQueue;
  apiToken: string;
  log: Logger;
  replyStats?: (days: number) => Promise<ReplyStats>;
}) {
  const app = new Hono();

  // Liveness: the process is up and serving HTTP.
  app.get("/healthz", (c) => c.json({ status: "ok" }));

  // Readiness: jobs are being processed and Postgres answers. Railway holds
  // traffic and old deployments until this passes.
  app.get("/readyz", async (c) =>
    (await queue.isReady())
      ? c.json({ status: "ready" })
      : c.json({ status: "unavailable" }, 503),
  );

  const api = new Hono();
  api.use(requestId());
  api.use(async (c, next) => {
    const startedAt = performance.now();
    await next();
    log.info("request", {
      requestId: c.get("requestId"),
      method: c.req.method,
      path: c.req.path,
      status: c.res.status,
      durationMs: Math.round(performance.now() - startedAt),
    });
  });
  api.use(bearerAuth({ token: apiToken }));
  api.use(
    bodyLimit({
      maxSize: 64 * 1024,
      onError: (c) => c.json({ error: "Request body is too large." }, 413),
    }),
  );

  api.post("/jobs/:name", async (c) => {
    const name = c.req.param("name");
    if (!queue.isEnqueueable(name)) {
      return c.json({ error: "Unknown job." }, 404);
    }
    const body = enqueueBodySchema.safeParse(
      await c.req.json().catch(() => undefined),
    );
    if (!body.success) {
      return c.json({ error: "Invalid request body." }, 400);
    }
    const { data, ...options } = body.data;
    const result = await queue.enqueue(name, data ?? {}, options);
    return c.json(
      { id: result.id, deduplicated: result.id === null },
      202,
    );
  });

  api.get("/queues", async (c) => c.json({ queues: await queue.summaries() }));

  // How often prepared replies get used. Below about 40%, raise
  // REPLY_PROBABILITY_THRESHOLD.
  api.get("/stats/replies", async (c) => {
    if (!replyStats) return c.json({ error: "Not available." }, 404);
    const days = Number(c.req.query("days") ?? 30);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      return c.json({ error: "Choose between 1 and 365 days." }, 400);
    }
    return c.json(await replyStats(days));
  });

  app.route("/v1", api);

  app.notFound((c) => c.json({ error: "Not found." }, 404));
  app.onError((error, c) => {
    if (error instanceof UnknownJobError) {
      return c.json({ error: "Unknown job." }, 404);
    }
    if (error instanceof JobDataError) {
      return c.json({ error: "Invalid job data.", issues: error.issues }, 422);
    }
    if (error instanceof HTTPException) return error.getResponse();
    log.error("unhandled request error", { path: c.req.path, error });
    return c.json({ error: "Internal error." }, 500);
  });

  return app;
}
