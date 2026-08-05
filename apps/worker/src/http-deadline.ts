const DEFAULT_WORKER_HTTP_TIMEOUT_MS = 15_000;
const MINIMUM_WORKER_HTTP_TIMEOUT_MS = 250;
const MAXIMUM_WORKER_HTTP_TIMEOUT_MS = 120_000;

export function workerHttpTimeoutMilliseconds(
  rawValue = process.env.WORKER_HTTP_TIMEOUT_MS,
): number {
  const timeoutMs = Number(rawValue ?? DEFAULT_WORKER_HTTP_TIMEOUT_MS);
  if (
    !Number.isInteger(timeoutMs) ||
    timeoutMs < MINIMUM_WORKER_HTTP_TIMEOUT_MS ||
    timeoutMs > MAXIMUM_WORKER_HTTP_TIMEOUT_MS
  ) {
    throw new Error(
      `WORKER_HTTP_TIMEOUT_MS must be an integer between ${MINIMUM_WORKER_HTTP_TIMEOUT_MS} and ${MAXIMUM_WORKER_HTTP_TIMEOUT_MS}.`,
    );
  }
  return timeoutMs;
}

export function fetchWithDeadline(
  timeoutMs: number,
  fetcher: typeof fetch = fetch,
): typeof fetch {
  return (input, init) =>
    fetcher(input, {
      ...init,
      signal: init?.signal ?? AbortSignal.timeout(timeoutMs),
    });
}
