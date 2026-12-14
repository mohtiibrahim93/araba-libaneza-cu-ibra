import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  ilikeExact,
  pickReusable,
  type DedupeBooking,
  type DedupeFormType,
  type DedupeRow,
} from "./trialDedupe";

export interface TrialRegistrationInput {
  form_type: DedupeFormType;
  name: string;
  email: string;
  phone: string;
  format: "online" | "fizic";
  language: "ro" | "en";
}

/**
 * Reuses the person's open trial / level_check row, or inserts a new
 * "incomplete" one. Service role: the browser cannot read registrations.
 * Returns only the id.
 */
export async function ensureTrialRegistrationRow(
  d: TrialRegistrationInput,
  ip: string | null,
): Promise<{ id: string; reused: boolean }> {
  // Same limit as the registrations-insert trigger (10 per hour per IP),
  // which does not see the visitor's IP on a service-role write.
  if (ip) {
    const { data: allowed } = await supabaseAdmin.rpc(
      "check_and_record_rate_limit",
      { p_bucket: `registration_insert:${ip}`, p_max: 10, p_window_seconds: 3600 },
    );
    if (allowed === false) throw new Error("rate_limited");
  }

  const { data: rows, error } = await supabaseAdmin
    .from("registrations")
    .select("id, form_type, email, lead_status, payment_status, created_at, anonymized_at")
    .eq("form_type", d.form_type)
    .ilike("email", ilikeExact(d.email))
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  const list = (rows ?? []) as DedupeRow[];
  let bookings: DedupeBooking[] = [];
  if (list.length) {
    const { data: bks, error: bErr } = await supabaseAdmin
      .from("bookings")
      .select("registration_id, status")
      .in("registration_id", list.map((r) => r.id));
    if (bErr) throw bErr;
    bookings = (bks ?? []) as DedupeBooking[];
  }

  const reuse = pickReusable(list, d.email, d.form_type, bookings);
  if (reuse) {
    const { error: uErr } = await supabaseAdmin
      .from("registrations")
      .update({ name: d.name, phone: d.phone, format: d.format, language: d.language })
      .eq("id", reuse.id);
    if (uErr) throw uErr;
    return { id: reuse.id, reused: true };
  }

  const id = crypto.randomUUID();
  const { error: iErr } = await supabaseAdmin.from("registrations").insert({
    id,
    form_type: d.form_type,
    name: d.name,
    email: d.email,
    phone: d.phone,
    format: d.format,
    language: d.language,
    // booking-create promotes it to "new" once a slot is taken.
    lead_status: "incomplete",
  });
  if (iErr) throw iErr;
  return { id, reused: false };
}
