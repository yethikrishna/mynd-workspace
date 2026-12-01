export type WorkerClientConfig = {
  /** Base URL on Railway's private network, e.g. http://redakt-worker.railway.internal:8080 */
  url: string;
  token: string;
};

export type EnqueueJobResult =
  | { status: "queued"; id: string }
  | { status: "deduplicated" }
  | { status: "unavailable"; reason: string };

const ENQUEUE_TIMEOUT_MS = 3_000;

/**
 * Asks the worker to run a job. It never throws: the worker's scheduled
 * sweeps catch anything a failed enqueue misses, so callers treat enqueueing
 * as best effort and keep serving the user's request.
 */
export async function enqueueWorkerJob(
  config: WorkerClientConfig | null,
  name: string,
  data: Record<string, unknown>,
  options: { startAfterSeconds?: number; priority?: number } = {},
  fetchImpl: typeof fetch = fetch,
): Promise<EnqueueJobResult> {
  if (!config) return { status: "unavailable", reason: "not_configured" };
  try {
    const response = await fetchImpl(
      new URL(`/v1/jobs/${encodeURIComponent(name)}`, config.url),
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${config.token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ data, ...options }),
        signal: AbortSignal.timeout(ENQUEUE_TIMEOUT_MS),
      },
    );
    if (response.status !== 202) {
      return { status: "unavailable", reason: `http_${response.status}` };
    }
    const body = (await response.json()) as { id: string | null };
    return body.id
      ? { status: "queued", id: body.id }
      : { status: "deduplicated" };
  } catch (error) {
    return {
      status: "unavailable",
      reason:
        error instanceof Error && error.name === "TimeoutError"
          ? "timeout"
          : "network",
    };
  }
}
