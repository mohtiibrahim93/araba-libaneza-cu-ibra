// Public: creates or reuses the lead row for a free trial / level check and
// returns only its id. Called by src/hooks/useTrialRegistration.ts when the
// visitor confirms a slot; booking-create then promotes the row to "new".
//
// Reuse instead of insert: a visitor who comes back (new page, new visit)
// gets their earlier open row back instead of a second one. The matching
// rules live once, in ../_shared/trial-dedupe.ts.
//
// Anonymous by design (verify_jwt = false in supabase/config.toml): the form
// is filled in without an account. The service role is needed because the
// browser may not read `registrations`; the response carries only the id.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { buildCorsHeaders } from "../_shared/cors.ts";
import { getClientIp } from "../_shared/rate-limit.ts";
import {
  DEDUPE_FORM_TYPES,
  ilikeExact,
  pickReusable,
  type DedupeBooking,
  type DedupeRow,
} from "../_shared/trial-dedupe.ts";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function str(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s && s.length <= max ? s : null;
}

Deno.serve(async (req) => {
  const cors = buildCorsHeaders(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, "Content-Type": "application/json" },
    });
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return json({ error: "invalid_input" }, 400);
  }
  const formType = b.form_type;
  const name = str(b.name, 160);
  const email = str(b.email, 254);
  const phone = str(b.phone, 40);
  const format = b.format;
  const language = b.language;
  if (
    typeof formType !== "string" ||
    !(DEDUPE_FORM_TYPES as readonly string[]).includes(formType) ||
    !name ||
    !email ||
    !EMAIL_RE.test(email) ||
    !phone ||
    (format !== "online" && format !== "fizic") ||
    (language !== "ro" && language !== "en")
  ) {
    return json({ error: "invalid_input" }, 400);
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  try {
    // Same limit as the registrations-insert trigger (10 per hour per IP),
    // which does not see the visitor's IP on a service-role write.
    const ip = getClientIp(req);
    if (ip) {
      const { data: allowed } = await supabase.rpc(
        "check_and_record_rate_limit",
        {
          p_bucket: `registration_insert:${ip}`,
          p_max: 10,
          p_window_seconds: 3600,
        },
      );
      if (allowed === false) return json({ error: "rate_limited" }, 429);
    }

    const { data: rows, error } = await supabase
      .from("registrations")
      .select(
        "id, form_type, email, lead_status, payment_status, created_at, anonymized_at",
      )
      .eq("form_type", formType)
      .ilike("email", ilikeExact(email))
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw error;
    const list = (rows ?? []) as DedupeRow[];
    let bookings: DedupeBooking[] = [];
    if (list.length) {
      const { data: bks, error: bErr } = await supabase
        .from("bookings")
        .select("registration_id, status")
        .in("registration_id", list.map((r) => r.id));
      if (bErr) throw bErr;
      bookings = (bks ?? []) as DedupeBooking[];
    }

    const reuse = pickReusable(list, email, formType, bookings);
    if (reuse) {
      // Nothing proves the caller owns this email, so a reused row is never
      // overwritten: anyone who knew an address could otherwise replace that
      // person's name and phone. Only fields still empty are filled in.
      const { data: cur, error: cErr } = await supabase
        .from("registrations")
        .select("name, phone, format, language")
        .eq("id", reuse.id)
        .single();
      if (cErr) throw cErr;
      const fill: Record<string, string> = {};
      if (!cur?.name) fill.name = name;
      if (!cur?.phone) fill.phone = phone;
      if (!cur?.format) fill.format = format;
      if (!cur?.language) fill.language = language;
      if (Object.keys(fill).length) {
        const { error: uErr } = await supabase
          .from("registrations")
          .update(fill)
          .eq("id", reuse.id);
        if (uErr) throw uErr;
      }
      return json({ id: reuse.id });
    }

    const id = crypto.randomUUID();
    const { error: iErr } = await supabase.from("registrations").insert({
      id,
      form_type: formType,
      name,
      email,
      phone,
      format,
      language,
      // booking-create promotes it to "new" once a slot is taken.
      lead_status: "incomplete",
    });
    if (iErr) throw iErr;
    return json({ id });
  } catch (err) {
    console.error("[trial-registration] failed", err);
    return json({ error: "registration_failed" }, 500);
  }
});
