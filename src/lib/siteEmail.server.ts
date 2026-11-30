/**
 * Server-only: sends one of the site's own emails through the site-email edge
 * function, which logs it in public.email_send_log. The function opens only
 * for the shared secret SITE_EMAIL_SECRET, sent here in the
 * x-site-email-secret header: the project's new-style service key is not
 * sent as a Bearer token (the generated server client drops it), so it cannot
 * be the credential. The secret must be set both for the site server and for
 * the edge functions. Never import from client code.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export type SiteEmailTemplate =
  "admin-contact-message" | "contact-confirmation" | "bookings-access";

export interface SiteEmailInput {
  template: SiteEmailTemplate;
  /** Ignored by templates with a fixed recipient (admin-contact-message). */
  to: string;
  templateData: Record<string, unknown>;
  idempotencyKey: string;
  replyTo?: string;
}

export interface SiteEmailResult {
  ok: boolean;
  /** "suppressed" (recipient opted out), or a short error text when not ok. */
  reason?: string;
}

async function errorText(error: unknown): Promise<string> {
  const context = (error as { context?: unknown } | null)?.context;
  if (context instanceof Response) {
    const body = await context
      .clone()
      .json()
      .catch(() => null);
    if (body && typeof body.error === "string") return body.error;
    return `HTTP ${context.status}`;
  }
  return error instanceof Error ? error.message : String(error);
}

/** The function's refusal, with the likely cause when the secret is missing. */
export const MISSING_SECRET_REASON =
  "unauthorized (SITE_EMAIL_SECRET not set on the site server)";

export async function sendSiteEmail(
  input: SiteEmailInput,
): Promise<SiteEmailResult> {
  const secret = process.env["SITE_EMAIL_SECRET"] ?? "";
  try {
    // Without the secret the call still goes out (the function may accept
    // the older Bearer key), but a refusal then says what is missing, so the
    // admin's "Mesaje" page shows why.
    const { data, error } = await supabaseAdmin.functions.invoke("site-email", {
      body: input,
      ...(secret ? { headers: { "x-site-email-secret": secret } } : {}),
    });
    if (error) {
      const reason = await errorText(error);
      if (!secret && (reason === "unauthorized" || reason === "HTTP 401"))
        return { ok: false, reason: MISSING_SECRET_REASON };
      return { ok: false, reason: reason.slice(0, 500) };
    }
    if (data?.sent === true) return { ok: true };
    if (data?.sent === false)
      return { ok: false, reason: String(data.reason ?? "not_sent") };
    return {
      ok: false,
      reason: String(data?.error ?? "unknown response").slice(0, 500),
    };
  } catch (error) {
    return { ok: false, reason: (await errorText(error)).slice(0, 500) };
  }
}
