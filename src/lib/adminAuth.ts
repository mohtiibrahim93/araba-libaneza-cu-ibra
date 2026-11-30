import { supabase } from "@/integrations/supabase/client";

/**
 * Calls the admin-registrations edge function authenticated as the current
 * Supabase Auth session (Google sign-in), instead of a shared password.
 * The edge function checks the caller's email against the ADMIN_EMAILS
 * allowlist secret before allowing any admin action.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function invokeAdmin<T = any>(body: Record<string, unknown>) {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  return supabase.functions.invoke<T>("admin-registrations", {
    body,
    ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
  });
}

/**
 * The server's own message for a failed admin call. A non-2xx answer arrives
 * as a FunctionsHttpError with the Response on .context; without reading it,
 * a 403 like "Ștergerea forțată este doar pentru proprietar." reads as a
 * generic failure. Null when there is no message to show.
 */
export async function adminErrorText(error: unknown): Promise<string | null> {
  const context = (error as { context?: unknown } | null)?.context;
  if (context instanceof Response) {
    const body = await context
      .clone()
      .json()
      .catch(() => null);
    if (body && typeof body.error === "string" && body.error) return body.error;
    return null;
  }
  return error instanceof Error && error.message ? error.message : null;
}
