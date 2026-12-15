/**
 * Server-side reCAPTCHA v3 check, shared by the website routes that take an
 * anonymous request (the course assistant and the contact form). The browser
 * only obtains the token; the verdict is Google's, read here with the secret.
 *
 * Fails closed: no secret configured is 503, no token or a token Google does
 * not accept (or a score below the route's threshold, or Google unreachable)
 * is 403. No imports, so edge functions can use it too.
 */
export type RecaptchaVerdict =
  | { ok: true; score: number }
  | { ok: false; status: 403 | 503; reason: string };

const SITEVERIFY = "https://www.google.com/recaptcha/api/siteverify";

export async function verifyRecaptchaToken(options: {
  secret: string | undefined;
  token: unknown;
  minScore: number;
  fetchImpl?: typeof fetch;
}): Promise<RecaptchaVerdict> {
  const { secret, token, minScore } = options;
  if (!secret) return { ok: false, status: 503, reason: "missing_secret" };
  if (typeof token !== "string" || !token || token.length > 4000)
    return { ok: false, status: 403, reason: "missing_token" };
  const doFetch = options.fetchImpl ?? fetch;
  const verdict = await doFetch(SITEVERIFY, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ secret, response: token }).toString(),
  })
    .then((r) => r.json() as Promise<{ success?: boolean; score?: number }>)
    .catch(() => null);
  const score = typeof verdict?.score === "number" ? verdict.score : 0;
  if (!verdict?.success || score < minScore)
    return { ok: false, status: 403, reason: "verification_failed" };
  return { ok: true, score };
}
