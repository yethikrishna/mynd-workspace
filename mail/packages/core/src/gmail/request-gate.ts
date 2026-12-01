// Gmail allows 15,000 quota units per user per minute and few concurrent
// requests per user. Every request for one mailbox passes through a gate that
// caps concurrency and, after a rate limit, pauses the whole mailbox instead
// of letting parallel calls keep hitting the limit.

const RATE_LIMIT_REASONS = new Set([
  "rateLimitExceeded",
  "userRateLimitExceeded",
  "RATE_LIMIT_EXCEEDED",
  "quotaExceeded",
]);

export function isGmailRateLimitError(error: unknown) {
  if (!(error instanceof Error) || !("status" in error)) return false;
  const status = (error as { status?: unknown }).status;
  if (status === 429) return true;
  if (status !== 403) return false;
  const { code, reasons } = error as { code?: unknown; reasons?: unknown };
  if (code === "RESOURCE_EXHAUSTED") return true;
  return (
    Array.isArray(reasons) &&
    reasons.some(
      (reason) => typeof reason === "string" && RATE_LIMIT_REASONS.has(reason),
    )
  );
}

export class GmailBusyError extends Error {
  constructor() {
    super("Gmail is busy. Try again in a moment.");
    this.name = "GmailBusyError";
  }
}

export type GateOptions = {
  concurrency?: number;
  /** How long one call may wait for a slot or a pause, in total. */
  maxWaitMs?: number;
  retries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
};

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export class RequestGate {
  private active = 0;
  private readonly waiting: Array<() => void> = [];
  private pausedUntil = 0;
  private readonly concurrency: number;
  private readonly maxWaitMs: number;
  private readonly retries: number;
  private readonly baseDelayMs: number;
  private readonly maxDelayMs: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;

  constructor(options: GateOptions = {}) {
    this.concurrency = options.concurrency ?? 6;
    // A person is usually waiting on the other end, so give up and say so
    // rather than letting requests pile up behind a rate limit.
    this.maxWaitMs = options.maxWaitMs ?? 8000;
    this.retries = options.retries ?? 2;
    this.baseDelayMs = options.baseDelayMs ?? 1000;
    this.maxDelayMs = options.maxDelayMs ?? 4000;
    this.sleep = options.sleep ?? defaultSleep;
    this.now = options.now ?? Date.now;
  }

  async run<T>(task: () => Promise<T>): Promise<T> {
    const deadline = this.now() + this.maxWaitMs;
    for (let attempt = 0; ; attempt += 1) {
      await this.acquire(deadline);
      try {
        return await task();
      } catch (error) {
        if (!isGmailRateLimitError(error) || attempt >= this.retries) {
          throw error;
        }
        const delay = Math.min(
          this.maxDelayMs,
          retryAfterMs(error) ?? this.baseDelayMs * 2 ** attempt,
        );
        this.pausedUntil = Math.max(this.pausedUntil, this.now() + delay);
      } finally {
        this.release();
      }
    }
  }

  private async acquire(deadline: number) {
    for (;;) {
      const now = this.now();
      const pause = this.pausedUntil - now;
      if (pause > 0) {
        if (this.pausedUntil > deadline) throw new GmailBusyError();
        await this.sleep(pause);
        continue;
      }
      if (this.active < this.concurrency) {
        this.active += 1;
        return;
      }
      if (now >= deadline) throw new GmailBusyError();
      let wake!: () => void;
      const woken = new Promise<void>((resolve) => {
        wake = resolve;
      });
      this.waiting.push(wake);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timedOut = await Promise.race([
        woken.then(() => false),
        new Promise<boolean>((resolve) => {
          timer = setTimeout(() => resolve(true), deadline - now);
        }),
      ]);
      clearTimeout(timer);
      if (timedOut) {
        const index = this.waiting.indexOf(wake);
        // Already woken: a slot was handed over, so take it instead.
        if (index === -1) continue;
        this.waiting.splice(index, 1);
        throw new GmailBusyError();
      }
    }
  }

  private release() {
    this.active -= 1;
    this.waiting.shift()?.();
  }
}

function retryAfterMs(error: unknown) {
  const value = (error as { retryAfterSeconds?: unknown }).retryAfterSeconds;
  return typeof value === "number" && value > 0 ? value * 1000 : null;
}
