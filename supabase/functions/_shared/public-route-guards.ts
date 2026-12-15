/**
 * Request guards shared by the website's public API routes
 * (src/routes/api/*): client IP, hashing for rate-limit buckets, ILIKE
 * escaping and the fail-closed rate-limit check. One copy, imported by every
 * route, instead of one per file.
 *
 * No imports: this file is loaded both by Deno edge functions and by the
 * site's server routes.
 *
 * Deliberate difference from ./rate-limit.ts: the edge functions' helper fails
 * OPEN (a broken check never blocks a booking or payment flow). These public
 * routes fail CLOSED — a contact message, a paid AI answer or a private access
 * link is refused (503) when the limit cannot be checked, because the limit is
 * the only thing between an anonymous caller and an inbox, a bill or a
 * mailbox.
 */

/** The caller's IP as the host reports it; "unknown" when no header says. */
export function clientIp(headers: Headers): string {
  return (
    headers.get("cf-connecting-ip") ??
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown"
  );
}

/** Hex SHA-256, so no raw IP or address is stored in a bucket name. */
export async function sha256Hex(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

/** Escape % _ and \ so an address used with ILIKE matches only itself. */
export function escapeIlike(value: string): string {
  return value.replace(/([%_\\])/g, "\\$1");
}

/** The token of an `Authorization: Bearer <token>` header, or null. */
export function bearerToken(request: Request): string | null {
  return (
    /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1] ??
    null
  );
}

export interface RateLimitRpc {
  rpc(
    fn: "check_and_record_rate_limit",
    args: { p_bucket: string; p_max: number; p_window_seconds: number },
  ): PromiseLike<{ data: unknown; error: unknown }>;
}

export type RateLimitVerdict = "ok" | "limited" | "unavailable";

export interface RateLimitRule {
  bucket: string;
  max: number;
  windowSeconds: number;
}

/**
 * Check and record one or more buckets together. FAILS CLOSED: any error is
 * "unavailable" (answer 503), any exhausted bucket is "limited" (answer 429).
 */
export async function rateLimitClosed(
  db: RateLimitRpc,
  rules: RateLimitRule[],
  logTag: string,
): Promise<RateLimitVerdict> {
  let results: { data: unknown; error: unknown }[];
  try {
    results = await Promise.all(
      rules.map((r) =>
        db.rpc("check_and_record_rate_limit", {
          p_bucket: r.bucket,
          p_max: r.max,
          p_window_seconds: r.windowSeconds,
        }),
      ),
    );
  } catch (error) {
    console.error(`[${logTag}] rate limit check failed`, error);
    return "unavailable";
  }
  const failed = results.find((r) => r.error);
  if (failed) {
    console.error(`[${logTag}] rate limit check failed`, failed.error);
    return "unavailable";
  }
  return results.every((r) => r.data === true) ? "ok" : "limited";
}
