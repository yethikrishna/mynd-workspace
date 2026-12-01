import type { QueuePolicy } from "pg-boss";
import type { z } from "zod";
import type { Logger } from "../logger.ts";

export type EnqueueOptions = {
  /** Delay before the job becomes runnable. */
  startAfterSeconds?: number;
  /** Higher runs first. */
  priority?: number;
};

export type EnqueueResult = {
  /** Null when a matching job was already queued and this one was dropped. */
  id: string | null;
};

export type JobContext = {
  jobId: string;
  signal: AbortSignal;
  log: Logger;
  enqueue(
    name: string,
    data: unknown,
    options?: EnqueueOptions,
  ): Promise<EnqueueResult>;
};

export type JobDefinition<Data> = {
  name: string;
  description: string;
  data: z.ZodType<Data>;
  /**
   * How pg-boss dedupes this queue. `stately` with a singleton key allows one
   * queued and one active job per key, which collapses bursts of triggers.
   */
  policy: QueuePolicy;
  singletonKey?: (data: Data) => string;
  retryLimit: number;
  /** Seconds before the first retry. Later retries back off exponentially. */
  retryDelaySeconds: number;
  retryDelayMaxSeconds: number;
  /** A job still active after this long is failed and retried. */
  timeoutSeconds: number;
  /** Jobs this process runs at once from this queue. */
  concurrency: number;
  /** Runs on this UTC cron schedule. */
  schedule?: { cron: string; data: Data };
  /** Whether the internal HTTP API may enqueue it. */
  enqueueable: boolean;
  run(data: Data, context: JobContext): Promise<unknown>;
};

// Keeps each definition's data type while letting the registry hold a mix.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyJobDefinition = JobDefinition<any>;

export function defineJob<Data>(definition: JobDefinition<Data>) {
  return definition;
}

/**
 * A failure that retrying cannot fix, such as data that no longer validates.
 * The job skips its remaining retries and goes to the dead-letter queue.
 */
export class PermanentJobError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "PermanentJobError";
  }
}
