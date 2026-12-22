/**
 * Waiting for the webhook. Stripe delivers events through `stripe listen`
 * a few seconds after the API call; the scenarios poll the database until
 * the expected state appears, and on timeout say what they last saw.
 */
export async function waitFor<T>(
  what: string,
  read: () => Promise<T>,
  done: (value: T) => boolean,
  {
    timeoutMs = 60_000,
    intervalMs = 1500,
    show = (v: T) => JSON.stringify(v),
  }: {
    timeoutMs?: number;
    intervalMs?: number;
    show?: (v: T) => string;
  } = {},
): Promise<T> {
  const until = Date.now() + timeoutMs;
  let last: T | undefined;
  let lastError: unknown = null;
  while (Date.now() < until) {
    try {
      last = await read();
      lastError = null;
      if (done(last)) return last;
    } catch (e) {
      lastError = e;
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  const seen =
    last === undefined
      ? `nothing read${lastError ? ` (${String(lastError)})` : ""}`
      : show(last).slice(0, 400);
  throw new Error(
    `timed out after ${Math.round(timeoutMs / 1000)}s waiting for ${what}; last seen: ${seen}`,
  );
}

/** Picks the columns worth showing in a failure message. */
export function pick(
  row: Record<string, unknown>,
  keys: string[],
): Record<string, unknown> {
  return Object.fromEntries(keys.map((k) => [k, row[k]]));
}
