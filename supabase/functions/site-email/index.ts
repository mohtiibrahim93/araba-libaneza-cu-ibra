// Sends the site's own emails (contact form, "Rezervările mele" link) through
// the managed email transport, so each one is logged in public.email_send_log.
//
// The TanStack server routes used to send these themselves with a sender that
// logged nowhere, so a failure could not be told from a success. They now call
// this function with a shared secret, SITE_EMAIL_SECRET, in the
// x-site-email-secret header; nobody else may, and only three templates can
// be sent. The secret is its own because the project's new-style keys
// (sb_secret_...) are not sent as a Bearer token: the server's Supabase
// client drops that header. A Bearer token equal to this function's
// service-role key is still accepted too.
import { sendTemplateEmail } from "../_shared/managed-email.ts";

const ALLOWED_TEMPLATES = new Set([
  "admin-contact-message",
  "contact-confirmation",
  "bookings-access",
]);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** Compares two strings without stopping at the first difference. */
function sameSecret(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  }
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  const siteSecret = Deno.env.get("SITE_EMAIL_SECRET") ?? "";
  const sentSecret = req.headers.get("x-site-email-secret") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const authHeader = req.headers.get("Authorization") ?? "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  const bySecret =
    !!siteSecret && !!sentSecret && sameSecret(sentSecret, siteSecret);
  const byServiceKey =
    !!serviceKey && !!bearer && sameSecret(bearer, serviceKey);
  if (!bySecret && !byServiceKey) {
    return json({ error: "unauthorized" }, 401);
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return json({ error: "invalid request" }, 400);
  }
  const { template, to, templateData, idempotencyKey, replyTo } =
    body as Record<string, unknown>;
  if (typeof template !== "string" || !ALLOWED_TEMPLATES.has(template)) {
    return json({ error: "template not allowed" }, 400);
  }
  if (typeof to !== "string") {
    return json({ error: "invalid request" }, 400);
  }
  if (
    typeof templateData !== "object" ||
    templateData === null ||
    Array.isArray(templateData)
  ) {
    return json({ error: "invalid request" }, 400);
  }
  if (typeof idempotencyKey !== "string" || !idempotencyKey) {
    return json({ error: "invalid request" }, 400);
  }
  if (replyTo !== undefined && typeof replyTo !== "string") {
    return json({ error: "invalid request" }, 400);
  }

  try {
    const result = await sendTemplateEmail(template, to, {
      templateData: templateData as Record<string, unknown>,
      idempotencyKey,
      ...(replyTo ? { replyTo } : {}),
    });
    return json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[site-email] send failed", { template, message });
    return json({ error: `send failed: ${message.slice(0, 200)}` }, 500);
  }
});
