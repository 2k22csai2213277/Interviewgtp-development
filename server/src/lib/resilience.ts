export interface RetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  isRetryable?: (error: unknown) => boolean;
  getRetryDelayMs?: (error: unknown) => number | null;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const parseHttpStatus = (error: unknown): number | null => {
  if (!error || typeof error !== "object") return null;
  const record = error as Record<string, unknown>;
  if (typeof record.status === "number") return record.status;
  if (typeof record.statusCode === "number") return record.statusCode;
  if (typeof record.message === "string") {
    const match = record.message.match(/\b(429|500|502|503|504)\b/);
    if (match) return Number(match[1]);
  }
  return null;
};

export const isTransientAiError = (error: unknown): boolean => {
  if (!error) return false;
  const status = parseHttpStatus(error);
  if (status === 429 || (status !== null && status >= 500 && status <= 599)) return true;

  const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    message.includes("timeout") ||
    message.includes("aborted") ||
    message.includes("econnreset") ||
    message.includes("etimedout") ||
    message.includes("rate limit")
  );
};

export const withRetry = async <T>(fn: () => Promise<T>, options: RetryOptions = {}): Promise<T> => {
  const maxAttempts = Math.max(1, options.maxAttempts ?? 3);
  const baseDelayMs = Math.max(25, options.baseDelayMs ?? 300);
  const maxDelayMs = Math.max(baseDelayMs, options.maxDelayMs ?? 15_000);
  const isRetryable = options.isRetryable ?? isTransientAiError;

  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const shouldRetry = attempt < maxAttempts - 1 && isRetryable(error);
      if (!shouldRetry) break;

      const hinted = options.getRetryDelayMs?.(error) ?? null;
      const expDelay = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt);
      const jitter = Math.floor(Math.random() * Math.min(250, expDelay * 0.25));
      await sleep(Math.min(maxDelayMs, (hinted ?? expDelay) + jitter));
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError ?? "Retry exhausted"));
};

export class CircuitBreaker {
  private failures = 0;
  private openedAt = 0;

  constructor(
    private readonly name: string,
    private readonly failureThreshold = 5,
    private readonly cooldownMs = 30_000
  ) {}

  getState(): "closed" | "open" | "half_open" {
    if (this.failures < this.failureThreshold) return "closed";
    if (Date.now() - this.openedAt >= this.cooldownMs) return "half_open";
    return "open";
  }

  reset() {
    this.failures = 0;
    this.openedAt = 0;
  }

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    if (this.getState() === "open") {
      throw new Error(`Circuit breaker open for ${this.name}`);
    }

    try {
      const result = await fn();
      this.reset();
      return result;
    } catch (error) {
      this.failures += 1;
      if (this.failures >= this.failureThreshold) {
        this.openedAt = Date.now();
      }
      throw error;
    }
  }
}
