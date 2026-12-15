import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  clientIp,
  rateLimitClosed,
  sha256Hex,
} from "../../../../supabase/functions/_shared/public-route-guards";
import { verifyRecaptchaToken } from "../../../../supabase/functions/_shared/recaptcha-verify";

/**
 * Contact form endpoint. It records the message in contact_messages, emails
 * the school inbox with the visitor's address as Reply-To (so answering happens
 * from the phone) and sends the visitor a confirmation. Both emails go through
 * the site-email edge function, which logs them, and their outcome is stored on
 * the row (notify_status / confirm_status) for the admin "Mesaje" page.
 */
const requestSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(255),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  message: z.string().trim().min(5).max(2000),
  language: z.enum(["ro", "en"]).default("ro"),
  gdpr: z.literal(true),
  // reCAPTCHA v3 token from the browser, verified below with the secret.
  recaptchaToken: z.string().max(4000).optional(),
});

export const Route = createFileRoute("/api/public/contact")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const parsed = requestSchema.safeParse(
          await request.json().catch(() => null),
        );
        if (!parsed.success)
          return Response.json({ error: "invalid request" }, { status: 400 });

        const { name, email, phone, message, language, recaptchaToken } =
          parsed.data;

        // Bot check on the server (it used to be advisory, in the browser):
        // no token, or one Google does not accept, and nothing is stored.
        const human = await verifyRecaptchaToken({
          secret: process.env["RECAPTCHA_SECRET_KEY"],
          token: recaptchaToken,
          minScore: 0.5,
        });
        if (!human.ok)
          return Response.json(
            {
              error:
                human.status === 503
                  ? "service unavailable"
                  : "verification failed",
            },
            { status: human.status },
          );

        const { supabaseAdmin } =
          await import("@/integrations/supabase/client.server");

        // Same abuse guard the table trigger applied for direct inserts: five
        // messages per hour per connection, and three per email address.
        // check_and_record_rate_limit, failing closed (public-route-guards.ts).
        const [ipBucket, emailBucket] = await Promise.all([
          sha256Hex(clientIp(request.headers)),
          sha256Hex(email.toLowerCase()),
        ]);
        const limit = await rateLimitClosed(
          supabaseAdmin,
          [
            {
              bucket: `contact_form_ip:${ipBucket}`,
              max: 5,
              windowSeconds: 3600,
            },
            {
              bucket: `contact_form_email:${emailBucket}`,
              max: 3,
              windowSeconds: 3600,
            },
          ],
          "contact",
        );
        if (limit === "unavailable")
          return Response.json(
            { error: "service unavailable" },
            { status: 503 },
          );
        if (limit === "limited")
          return Response.json({ error: "too many requests" }, { status: 429 });

        const { data: inserted, error: insertError } = await supabaseAdmin
          .from("contact_messages")
          .insert({
            name,
            email,
            phone: phone ? phone : null,
            message,
            language,
            source: "contact_page",
          })
          .select("id")
          .single();

        if (insertError || !inserted) {
          console.error("[contact] insert failed", insertError);
          return Response.json(
            { error: "service unavailable" },
            { status: 503 },
          );
        }

        // The message is safely stored; a mail failure must not lose it. Each
        // of the two emails is sent on its own and its outcome is written to
        // the row, so the admin can see a failed one and send it again.
        const { sendSiteEmail } = await import("@/lib/siteEmail.server");
        const markPending = await supabaseAdmin
          .from("contact_messages")
          .update({ notify_status: "pending", confirm_status: "pending" })
          .eq("id", inserted.id);
        if (markPending.error)
          console.error("[contact] could not mark pending", markPending.error);

        const outcome = (result: { ok: boolean; reason?: string }) =>
          result.ok
            ? { status: "sent", error: null }
            : result.reason === "recipient_suppressed"
              ? { status: "suppressed", error: null }
              : {
                  status: "failed",
                  error: (result.reason ?? "unknown").slice(0, 500),
                };

        let notify = outcome({ ok: false, reason: "not attempted" });
        try {
          notify = outcome(
            await sendSiteEmail({
              template: "admin-contact-message",
              to: "",
              templateData: {
                name,
                email,
                phone: phone || undefined,
                language,
                message,
              },
              idempotencyKey: `contact-admin-${inserted.id}`,
              replyTo: email,
            }),
          );
        } catch (error) {
          console.error("[contact] notification email failed", error);
          notify = outcome({ ok: false, reason: "exception" });
        }

        let confirm = outcome({ ok: false, reason: "not attempted" });
        try {
          confirm = outcome(
            await sendSiteEmail({
              template: "contact-confirmation",
              to: email,
              // Only the language: nothing the visitor typed goes back out,
              // so the form cannot mail a stranger's text to any address.
              templateData: { lang: language },
              idempotencyKey: `contact-confirm-${inserted.id}`,
            }),
          );
        } catch (error) {
          console.error("[contact] confirmation email failed", error);
          confirm = outcome({ ok: false, reason: "exception" });
        }

        try {
          const now = new Date().toISOString();
          const { error: statusError } = await supabaseAdmin
            .from("contact_messages")
            .update({
              notify_status: notify.status,
              notify_error: notify.error,
              notified_at: notify.status === "sent" ? now : null,
              confirm_status: confirm.status,
              confirm_error: confirm.error,
              confirmed_at: confirm.status === "sent" ? now : null,
            })
            .eq("id", inserted.id);
          if (statusError)
            console.error("[contact] could not record status", statusError);
        } catch (error) {
          console.error("[contact] could not record status", error);
        }

        return Response.json({ ok: true });
      },
    },
  },
});
