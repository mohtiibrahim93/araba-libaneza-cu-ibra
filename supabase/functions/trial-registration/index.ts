// Public: creates or reuses the lead row for a free trial / level check and
// returns only its id. Called by src/hooks/useTrialRegistration.ts when the
// visitor confirms a slot; booking-create then promotes the row to "new".
//
// Reuse instead of insert: a visitor who comes back (new page, new visit)
// gets their earlier open row back instead of a second one. The matching
// rules live once, in ../_shared/trial-dedupe.ts.
//
// The level check's "call me back" form (VerificareNivel.tsx) comes here too,
// with `notes` (what the visitor asked for): the row is then a lead to call
// ("new" at once, not "incomplete"), and the email is optional — Ibra calls
// the phone number.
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
  pickSurvivor,
  DUPLICATE_CLOSED_STATUS,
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
  // Optional: the level check's callback request (see the header).
  const notes = b.notes == null ? null : str(b.notes, 2000);
  const callback = notes !== null && formType === "level_check";
  const rawEmail =
    b.email == null || (typeof b.email === "string" && b.email.trim() === "")
      ? null
      : b.email;
  const email = rawEmail === null ? null : str(rawEmail, 254);
  const emailOk =
    rawEmail === null ? callback : email !== null && EMAIL_RE.test(email);
  const phone = str(b.phone, 40);
  const format = b.format;
  const language = b.language;
  if (
    typeof formType !== "string" ||
    !(DEDUPE_FORM_TYPES as readonly string[]).includes(formType) ||
    !name ||
    (b.notes != null && !callback) ||
    !emailOk ||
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
    // Without an IP the requests share one bucket with a higher cap, rather
    // than going unlimited.
    const ip = getClientIp(req);
    const { data: allowed } = await supabase.rpc(
      "check_and_record_rate_limit",
      ip
        ? {
            p_bucket: `registration_insert:${ip}`,
            p_max: 10,
            p_window_seconds: 3600,
          }
        : {
            p_bucket: "registration_insert:noip",
            p_max: 60,
            p_window_seconds: 3600,
          },
    );
    if (allowed === false) return json({ error: "rate_limited" }, 429);

    // A callback without an email cannot be matched to anyone: a new lead.
    if (email === null) {
      const id = crypto.randomUUID();
      const { error: iErr } = await supabase.from("registrations").insert({
        id,
        form_type: formType,
        name,
        email: null,
        phone,
        format,
        language,
        notes,
        lead_status: "new",
      });
      if (iErr) throw iErr;
      return json({ id });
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
        .select("name, phone, format, language, notes")
        .eq("id", reuse.id)
        .single();
      if (cErr) throw cErr;
      const fill: Record<string, string> = {};
      if (!cur?.name) fill.name = name;
      if (!cur?.phone) fill.phone = phone;
      if (!cur?.format) fill.format = format;
      if (!cur?.language) fill.language = language;
      if (notes && !cur?.notes) fill.notes = notes;
      if (Object.keys(fill).length) {
        const { error: uErr } = await supabase
          .from("registrations")
          .update(fill)
          .eq("id", reuse.id);
        if (uErr) throw uErr;
      }
      // Asked to be called: an unfinished lead becomes one to call.
      if (callback && reuse.lead_status === "incomplete") {
        const { error: pErr } = await supabase
          .from("registrations")
          .update({ lead_status: "new" })
          .eq("id", reuse.id)
          .eq("lead_status", "incomplete");
        if (pErr) throw pErr;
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
      ...(notes ? { notes } : {}),
      // booking-create promotes it to "new" once a slot is taken; a callback
      // request is a lead to call straight away.
      lead_status: callback ? "new" : "incomplete",
    });
    if (iErr) throw iErr;

    // Two tabs (or a double click) can both get here having found nothing to
    // reuse. Re-read and keep the oldest open row; the newer one is removed by
    // the request that made it, so both answer with the same id. Chosen over a
    // partial unique index: rows like that may already exist (the index would
    // not build), and a unique violation would turn the second tab into an
    // error instead of the same booking.
    try {
      const { data: again } = await supabase
        .from("registrations")
        .select(
          "id, form_type, email, lead_status, payment_status, created_at, anonymized_at",
        )
        .eq("form_type", formType)
        .ilike("email", ilikeExact(email))
        .order("created_at", { ascending: true })
        .limit(50);
      const rowsAgain = (again ?? []) as DedupeRow[];
      let bks: DedupeBooking[] = [];
      if (rowsAgain.length > 1) {
        const { data } = await supabase
          .from("bookings")
          .select("registration_id, status")
          .in("registration_id", rowsAgain.map((r) => r.id));
        bks = (data ?? []) as DedupeBooking[];
      }
      const survivor = pickSurvivor(rowsAgain, email, formType, bks);
      if (survivor && survivor.id !== id) {
        const { error: dErr } = await supabase
          .from("registrations")
          .delete()
          .eq("id", id);
        if (dErr) {
          console.error("[trial-registration] drop duplicate failed", dErr);
          await supabase
            .from("registrations")
            .update({
              lead_status: DUPLICATE_CLOSED_STATUS,
              notes: `Închis automat: duplicat al înscrierii ${survivor.id}`,
            })
            .eq("id", id);
        }
        if (notes) {
          const { data: cur } = await supabase
            .from("registrations")
            .select("notes")
            .eq("id", survivor.id)
            .single();
          if (!cur?.notes)
            await supabase
              .from("registrations")
              .update({ notes })
              .eq("id", survivor.id);
        }
        return json({ id: survivor.id });
      }
    } catch (e) {
      // The row just made is valid on its own; a failed tidy-up is not an error.
      console.error("[trial-registration] duplicate re-check failed", e);
    }
    return json({ id });
  } catch (err) {
    console.error("[trial-registration] failed", err);
    return json({ error: "registration_failed" }, 500);
  }
});
