import type { Job, JobResult, PgBoss } from "pg-boss";
import type { Logger } from "./logger.ts";
import {
  PermanentJobError,
  type AnyJobDefinition,
  type EnqueueOptions,
  type EnqueueResult,
  type JobContext,
} from "./jobs/job.ts";

export const DEAD_LETTER_QUEUE = "dead-letter";

type Boss = Pick<
  PgBoss,
  | "start"
  | "stop"
  | "on"
  | "createQueue"
  | "updateQueue"
  | "getQueue"
  | "getQueues"
  | "schedule"
  | "unschedule"
  | "getSchedules"
  | "send"
  | "work"
  | "getDb"
>;

export class UnknownJobError extends Error {
  constructor(name: string) {
    super(`Unknown job: ${name}`);
    this.name = "UnknownJobError";
  }
}

export class JobDataError extends Error {
  readonly issues: string[];

  constructor(name: string, issues: string[]) {
    super(`Invalid data for ${name}`);
    this.name = "JobDataError";
    this.issues = issues;
  }
}

export type QueueSummary = {
  name: string;
  ready: number;
  deferred: number;
  active: number;
  failed: number;
  total: number;
};

export type JobQueue = {
  start(): Promise<void>;
  stop(timeoutMs: number): Promise<void>;
  isReady(): Promise<boolean>;
  isEnqueueable(name: string): boolean;
  enqueue(
    name: string,
    data: unknown,
    options?: EnqueueOptions,
  ): Promise<EnqueueResult>;
  summaries(): Promise<QueueSummary[]>;
};

function queueOptions(job: AnyJobDefinition) {
  return {
    retryLimit: job.retryLimit,
    retryDelay: job.retryDelaySeconds,
    retryBackoff: true,
    retryDelayMax: job.retryDelayMaxSeconds,
    expireInSeconds: job.timeoutSeconds,
  };
}

export function createJobQueue({
  boss,
  jobs,
  log,
}: {
  boss: Boss;
  jobs: readonly AnyJobDefinition[];
  log: Logger;
}): JobQueue {
  const registry = new Map(jobs.map((job) => [job.name, job]));
  if (registry.size !== jobs.length) {
    throw new Error("Job names must be unique.");
  }
  if (registry.has(DEAD_LETTER_QUEUE)) {
    throw new Error(`${DEAD_LETTER_QUEUE} is reserved.`);
  }
  let state: "idle" | "running" | "stopping" | "stopped" = "idle";

  async function enqueue(
    name: string,
    data: unknown,
    options: EnqueueOptions = {},
  ): Promise<EnqueueResult> {
    const job = registry.get(name);
    if (!job) throw new UnknownJobError(name);
    const parsed = job.data.safeParse(data ?? {});
    if (!parsed.success) {
      throw new JobDataError(
        name,
        parsed.error.issues.map(
          (issue) => `${issue.path.join(".") || "data"}: ${issue.message}`,
        ),
      );
    }
    const id = await boss.send(name, parsed.data as object, {
      ...(job.singletonKey ? { singletonKey: job.singletonKey(parsed.data) } : {}),
      ...(options.startAfterSeconds ? { startAfter: options.startAfterSeconds } : {}),
      ...(options.priority === undefined ? {} : { priority: options.priority }),
    });
    return { id };
  }

  async function runJob(
    definition: AnyJobDefinition,
    job: Job<unknown>,
  ): Promise<JobResult> {
    const jobLog = log.child({ job: definition.name, jobId: job.id });
    const startedAt = performance.now();
    const context: JobContext = {
      jobId: job.id,
      signal: job.signal,
      log: jobLog,
      enqueue,
    };
    try {
      const parsed = definition.data.safeParse(job.data);
      if (!parsed.success) {
        throw new PermanentJobError("Job data no longer matches its schema.");
      }
      const output = await definition.run(parsed.data, context);
      jobLog.info("job completed", {
        durationMs: Math.round(performance.now() - startedAt),
      });
      return {
        id: job.id,
        status: "completed",
        output: output && typeof output === "object" ? output : { value: output },
      };
    } catch (error) {
      const permanent = error instanceof PermanentJobError;
      jobLog[permanent ? "error" : "warn"]("job failed", {
        durationMs: Math.round(performance.now() - startedAt),
        permanent,
        error,
      });
      return {
        id: job.id,
        status: permanent ? "deadletter" : "failed",
        output: {
          name: error instanceof Error ? error.name : "Error",
          message: error instanceof Error ? error.message : String(error),
        },
      };
    }
  }

  async function ensureQueue(
    name: string,
    options: Parameters<Boss["createQueue"]>[1],
  ) {
    const existing = await boss.getQueue(name);
    if (!existing) {
      await boss.createQueue(name, options);
      return;
    }
    // Policy and dead-letter target are fixed at creation. Retry and timeout
    // settings follow the code on every deploy.
    const mutable = { ...options };
    delete mutable.policy;
    delete mutable.deadLetter;
    await boss.updateQueue(name, mutable);
  }

  return {
    async start() {
      if (state !== "idle") throw new Error("The queue has already started.");
      boss.on("error", (error) => log.error("pg-boss error", { error }));
      boss.on("warning", (warning) => log.warn("pg-boss warning", { warning }));
      await boss.start();

      await ensureQueue(DEAD_LETTER_QUEUE, {
        policy: "standard",
        retentionSeconds: 30 * 24 * 60 * 60,
        deleteAfterSeconds: 30 * 24 * 60 * 60,
      });
      for (const job of jobs) {
        await ensureQueue(job.name, {
          ...queueOptions(job),
          policy: job.policy,
          deadLetter: DEAD_LETTER_QUEUE,
        });
      }

      const scheduled = new Set<string>();
      for (const job of jobs) {
        if (!job.schedule) continue;
        await boss.schedule(job.name, job.schedule.cron, job.schedule.data as object, {
          tz: "UTC",
          ...(job.singletonKey
            ? { singletonKey: job.singletonKey(job.schedule.data) }
            : {}),
        });
        scheduled.add(job.name);
      }
      for (const schedule of await boss.getSchedules()) {
        if (!scheduled.has(schedule.name)) {
          await boss.unschedule(schedule.name, schedule.key);
          log.info("removed stale schedule", { job: schedule.name });
        }
      }

      for (const job of jobs) {
        await boss.work(
          job.name,
          {
            localConcurrency: job.concurrency,
            batchSize: 1,
            pollingIntervalSeconds: 2,
            perJobResults: true,
          },
          (batch) => Promise.all(batch.map((entry) => runJob(job, entry))),
        );
      }
      state = "running";
      log.info("queue started", {
        jobs: jobs.map((job) => job.name),
        schedules: [...scheduled],
      });
    },

    async stop(timeoutMs) {
      if (state !== "running") return;
      state = "stopping";
      log.info("queue stopping", { timeoutMs });
      await boss.stop({ graceful: true, timeout: timeoutMs });
      state = "stopped";
      log.info("queue stopped");
    },

    async isReady() {
      if (state !== "running") return false;
      try {
        await boss.getDb().executeSql("select 1");
        return true;
      } catch (error) {
        log.warn("readiness check failed", { error });
        return false;
      }
    },

    isEnqueueable(name) {
      return registry.get(name)?.enqueueable ?? false;
    },

    enqueue,

    async summaries() {
      const queues = await boss.getQueues([
        ...registry.keys(),
        DEAD_LETTER_QUEUE,
      ]);
      return queues.map((queue) => ({
        name: queue.name,
        ready: queue.readyCount,
        deferred: queue.deferredCount,
        active: queue.activeCount,
        failed: queue.failedCount,
        total: queue.totalCount,
      }));
    },
  };
}
