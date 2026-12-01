import { z } from "zod";

const logLevels = ["debug", "info", "warn", "error"] as const;
export type LogLevel = (typeof logLevels)[number];

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65_535).default(8080),
  // Railway's private network is IPv6, so listen on every interface.
  HOST: z.string().min(1).default("::"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required."),
  DEMO_MODE: z.literal("false", {
    error: "DEMO_MODE must be \"false\". The worker only runs against live mail.",
  }),
  WORKER_API_TOKEN: z
    .string()
    .min(32, "WORKER_API_TOKEN must be at least 32 characters."),
  LOG_LEVEL: z.enum(logLevels).default("info"),
  PGBOSS_SCHEMA: z
    .string()
    .regex(/^[a-z_][a-z0-9_]*$/, "PGBOSS_SCHEMA must be a lowercase identifier.")
    .default("pgboss"),
  PGBOSS_POOL_MAX: z.coerce.number().int().min(2).max(50).default(5),
  // Railway sends SIGTERM, then SIGKILL after RAILWAY_DEPLOYMENT_DRAINING_SECONDS.
  // Active jobs get this long to finish; unfinished jobs are retried later.
  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(1_000).default(45_000),
  // Read by the drafting jobs; validated here so a typo fails the deploy.
  REPLY_PROBABILITY_THRESHOLD: z.coerce.number().gt(0).max(1).optional(),
});

export type WorkerConfig = {
  port: number;
  host: string;
  databaseUrl: string;
  apiToken: string;
  logLevel: LogLevel;
  bossSchema: string;
  bossPoolMax: number;
  shutdownTimeoutMs: number;
};

export class ConfigError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(`Invalid worker configuration:\n- ${issues.join("\n- ")}`);
    this.name = "ConfigError";
    this.issues = issues;
  }
}

/** Reads and validates the environment. Error messages never include values. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): WorkerConfig {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new ConfigError(
      result.error.issues.map((issue) =>
        issue.path.length > 0
          ? `${issue.path.join(".")}: ${issue.message}`
          : issue.message,
      ),
    );
  }
  const value = result.data;
  return {
    port: value.PORT,
    host: value.HOST,
    databaseUrl: value.DATABASE_URL,
    apiToken: value.WORKER_API_TOKEN,
    logLevel: value.LOG_LEVEL,
    bossSchema: value.PGBOSS_SCHEMA,
    bossPoolMax: value.PGBOSS_POOL_MAX,
    shutdownTimeoutMs: value.SHUTDOWN_TIMEOUT_MS,
  };
}
