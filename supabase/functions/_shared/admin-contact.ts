// Admin actions for the contact form's messages (public.contact_messages):
// list them, mark one handled or open again, send the school's copy again.
//
// Kept out of admin-registrations/index.ts on purpose. The caller has already
// passed the ADMIN_EMAILS gate when it hands an action to this module; nothing
// here checks identity again, and nothing here runs without that gate.
import { sendTemplateEmail } from "./managed-email.ts";
import { canResendNotify } from "./contact-resend.ts";

export const CONTACT_ACTIONS = [
  "list_contact_messages",
  "set_contact_handled",
  "resend_contact_notify",
] as const;

export interface AdminContactContext {
  // deno-lint-ignore no-explicit-any
  supabase: any;
  /** The confirmed admin address, for the audit log. */
  callerEmail: string;
  json: (body: unknown, status?: number) => Response;
}

const COLUMNS =
  "id, created_at, name, email, phone, message, language, source, handled_at, notify_status, notify_error, notified_at, confirm_status, confirm_error, confirmed_at";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Returns the response for a contact action, or null for any other action. */
export async function handleAdminContactAction(
  action: unknown,
  body: Record<string, unknown>,
  ctx: AdminContactContext,
): Promise<Response | null> {
  const { supabase, callerEmail, json } = ctx;

  if (action === "list_contact_messages") {
    const { data, error } = await supabase
      .from("contact_messages")
      .select(COLUMNS)
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) throw error;
    const { count, error: countError } = await supabase
      .from("contact_messages")
      .select("id", { count: "exact", head: true })
      .is("handled_at", null);
    if (countError) throw countError;
    return json({ data, unhandled: count ?? 0 });
  }

  if (action === "set_contact_handled") {
    const id = body.id;
    if (typeof id !== "string" || !UUID.test(id)) {
      return json({ error: "Cerere invalidă" });
    }
    if (typeof body.handled !== "boolean") {
      return json({ error: "Cerere invalidă" });
    }
    const handledAt = body.handled ? new Date().toISOString() : null;
    const { data, error } = await supabase
      .from("contact_messages")
      .update({ handled_at: handledAt })
      .eq("id", id)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) return json({ error: "Mesajul nu a fost găsit" });
    // No personal data in the details: only the message's own id.
    await supabase.from("audit_logs").insert({
      actor: callerEmail,
      action: "contact_message_handled",
      details: { contact_message_id: id, handled: body.handled },
    });
    return json({ success: true, handled_at: handledAt });
  }

  if (action === "resend_contact_notify") {
    const id = body.id;
    if (typeof id !== "string" || !UUID.test(id)) {
      return json({ error: "Cerere invalidă" });
    }
    const { data: row, error } = await supabase
      .from("contact_messages")
      .select(
        "id, created_at, name, email, phone, message, language, notify_status",
      )
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    if (!row) return json({ error: "Mesajul nu a fost găsit" });
    // Failed, or never known to have gone out (stuck "pending", or no status
    // on an older message) after five minutes; never one already sent.
    if (!canResendNotify(row.notify_status, row.created_at)) {
      return json({
        error:
          row.notify_status === "sent" || row.notify_status === "suppressed"
            ? "Emailul acestui mesaj nu mai poate fi retrimis."
            : "Emailul e încă în curs de trimitere; încearcă peste câteva minute.",
      });
    }

    let status: "sent" | "suppressed" | "failed" = "failed";
    let errorText: string | null = null;
    try {
      const result = await sendTemplateEmail("admin-contact-message", "", {
        templateData: {
          name: row.name,
          email: row.email,
          phone: row.phone || undefined,
          language: row.language,
          message: row.message,
        },
        // A fresh key: the first attempt's key may already be spent.
        idempotencyKey: `contact-admin-${id}-resend-${Date.now()}`,
        replyTo: row.email,
      });
      status = result.sent ? "sent" : "suppressed";
    } catch (e) {
      console.error("[admin-contact] resend failed", e);
      errorText = (e instanceof Error ? e.message : String(e)).slice(0, 500);
    }

    const { error: updateError } = await supabase
      .from("contact_messages")
      .update({
        notify_status: status,
        notify_error: errorText,
        notified_at: status === "sent" ? new Date().toISOString() : null,
      })
      .eq("id", id);
    if (updateError) throw updateError;
    await supabase.from("audit_logs").insert({
      actor: callerEmail,
      action: "contact_message_resend",
      details: { contact_message_id: id, result: status },
    });
    return json({ success: status === "sent", status, error: errorText });
  }

  return null;
}
