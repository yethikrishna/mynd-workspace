import type { LogLevel } from "./config.ts";

const levelOrder: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export type LogFields = Record<string, unknown>;

export type Logger = {
  debug(message: string, fields?: LogFields): void;
  info(message: string, fields?: LogFields): void;
  warn(message: string, fields?: LogFields): void;
  error(message: string, fields?: LogFields): void;
  child(fields: LogFields): Logger;
};

function serialize(value: unknown): unknown {
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      stack: value.stack,
      ...(value.cause === undefined ? {} : { cause: serialize(value.cause) }),
    };
  }
  return value;
}

/**
 * Writes one JSON object per line, which Railway parses into structured logs
 * using the `level` and `message` fields. Callers log IDs, never mail content.
 */
export function createLogger(
  level: LogLevel,
  write: (line: string) => void = (line) => process.stdout.write(`${line}\n`),
  bindings: LogFields = {},
): Logger {
  const threshold = levelOrder[level];
  function log(entryLevel: LogLevel, message: string, fields: LogFields = {}) {
    if (levelOrder[entryLevel] < threshold) return;
    const entry: LogFields = {
      level: entryLevel,
      message,
      time: new Date().toISOString(),
    };
    for (const [key, value] of Object.entries({ ...bindings, ...fields })) {
      entry[key] = serialize(value);
    }
    write(JSON.stringify(entry));
  }
  return {
    debug: (message, fields) => log("debug", message, fields),
    info: (message, fields) => log("info", message, fields),
    warn: (message, fields) => log("warn", message, fields),
    error: (message, fields) => log("error", message, fields),
    child: (fields) => createLogger(level, write, { ...bindings, ...fields }),
  };
}
