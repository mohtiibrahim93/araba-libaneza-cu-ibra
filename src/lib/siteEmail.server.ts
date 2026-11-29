/**
 * Server-only: sends one of the site's own emails through the site-email edge
 * function, which logs it in public.email_send_log. The server Supabase client
 * sends the service-role key as the Bearer token, the only credential the
 * function accepts. Never import from client code.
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

export async function sendSiteEmail(
  input: SiteEmailInput,
): Promise<SiteEmailResult> {
  try {
    const { data, error } = await supabaseAdmin.functions.invoke("site-email", {
      body: input,
    });
    if (error)
      return { ok: false, reason: (await errorText(error)).slice(0, 500) };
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
