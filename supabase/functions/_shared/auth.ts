// Who is calling an edge function: the checks that were copied into many
// functions, kept once. Dependency-free (the Supabase client is passed in).

/** Compares two strings without stopping at the first difference. */
export function sameSecret(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  }
  return diff === 0;
}

/** The token after "Bearer " in the Authorization header, or "" (no Bearer). */
export function bearerToken(req: Request): string {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.get("Authorization") ?? "");
  return m ? m[1]!.trim() : "";
}

/** True when the Authorization header is "Bearer <secret>" (secret non-empty). */
export function hasBearerSecret(
  req: Request,
  secret: string | undefined | null,
): boolean {
  const bearer = bearerToken(req);
  return !!secret && !!bearer && sameSecret(bearer, secret);
}

/**
 * Server-to-server call with the service-role key as Bearer (our own
 * functions calling each other). Fail-closed when the key is unset.
 */
export function isServiceRoleCall(req: Request): boolean {
  return hasBearerSecret(req, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
}

/**
 * Scheduled job: the x-cron-secret header equals one of the given secrets
 * (default CRON_SECRET). Unset secrets never match: fail-closed.
 */
export function hasCronSecret(
  req: Request,
  secrets: Array<string | undefined | null> = [Deno.env.get("CRON_SECRET")],
): boolean {
  const sent = req.headers.get("x-cron-secret") ?? "";
  if (!sent) return false;
  let ok = false;
  for (const s of secrets) if (s && sameSecret(sent, s)) ok = true;
  return ok;
}

/** Lowercased addresses of a comma-separated env var (ADMIN_EMAILS, OWNER_EMAIL). */
export function emailList(envName: string): string[] {
  return (Deno.env.get(envName) || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

interface AuthClient {
  auth: {
    getUser: (token: string) => Promise<{
      data: {
        user: {
          email?: string | null;
          email_confirmed_at?: string | null;
          is_anonymous?: boolean;
        } | null;
      } | null;
    }>;
  };
}

/**
 * The caller's address, only when it is proof of a mailbox: a signed-in
 * session whose email is confirmed and which is not anonymous. Otherwise
 * undefined.
 */
export async function confirmedCallerEmail(
  supabase: AuthClient,
  req: Request,
): Promise<string | undefined> {
  const token = bearerToken(req);
  if (!token) return undefined;
  const { data } = await supabase.auth.getUser(token);
  const caller = data?.user;
  return caller && caller.email_confirmed_at && !caller.is_anonymous
    ? caller.email?.trim().toLowerCase() || undefined
    : undefined;
}

/** True when the (confirmed) address is in the ADMIN_EMAILS allowlist. */
export function isAdminEmail(email: string | undefined | null): boolean {
  return !!email && emailList("ADMIN_EMAILS").includes(email);
}
