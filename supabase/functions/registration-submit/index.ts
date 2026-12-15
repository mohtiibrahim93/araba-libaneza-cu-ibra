// Public: the website's registration form (group, private, kids —
// src/components/RegistrationFormSection.tsx) submits here instead of
// inserting into `registrations` from the browser. Returns only the new id.
//
// 1. reCAPTCHA is verified here with the server-side secret
//    (_shared/recaptcha-verify.ts); the browser only obtains the token.
// 2. Per-IP rate limit, the same bucket and cap as the registrations-insert
//    trigger (10 an hour), which does not see the visitor's IP on a
//    service-role write (_shared/rate-limit.ts).
// 3. Only the columns the database accepts from a browser insert, checked
//    as the row policy checks them (_shared/public-registration.ts).
// 4. The checks the database skips for the service role are made here: the
//    chosen group must be open, match the course and have a seat
//    (require_public_registration_group, seats by cohort_seats_taken), and a
//    group starting inside the 14-day withdrawal period needs the request
//    (require_early_start_request, _shared/early-start.ts). The refusals
//    keep the database's words, which the form recognises.
//
// Anonymous by design (verify_jwt = false in supabase/config.toml).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { buildCorsHeaders } from "../_shared/cors.ts";
import { checkRateLimit, getClientIp } from "../_shared/rate-limit.ts";
import { verifyRecaptchaToken } from "../_shared/recaptcha-verify.ts";
import { publicRegistrationRow } from "../_shared/public-registration.ts";
import {
  EARLY_START_REQUIRED,
  startsInsideWithdrawal,
} from "../_shared/early-start.ts";
import { bucharestToday } from "../_shared/group-months.ts";

/** The form's reCAPTCHA threshold (the same as the contact form's). */
const MIN_SCORE = 0.5;

const OPEN_STATUSES = ["forming", "minimum_reached", "confirmed"];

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
    const parsed = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      return json({ error: "invalid_input" }, 400);
    b = parsed as Record<string, unknown>;
  } catch {
    return json({ error: "invalid_input" }, 400);
  }

  const human = await verifyRecaptchaToken({
    secret: Deno.env.get("RECAPTCHA_SECRET_KEY"),
    token: b["recaptchaToken"],
    minScore: MIN_SCORE,
  });
  if (!human.ok) return json({ error: "recaptcha_failed" }, human.status);

  const row = publicRegistrationRow(b);
  if (!row) return json({ error: "invalid_input" }, 400);

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  try {
    // Without an IP the requests share one bucket with a higher cap, rather
    // than going unlimited (as trial-registration does).
    const ip = getClientIp(req);
    const allowed = await checkRateLimit(
      supabase,
      ip ? `registration_insert:${ip}` : "registration_insert:noip",
      ip ? 10 : 60,
      3600,
    );
    if (!allowed) return json({ error: "rate_limited" }, 429);

    if (row["form_type"] === "group") {
      if (!row["cohort_id"])
        return json({ error: "Choose a group before continuing" }, 400);
      const { data: c, error: cErr } = await supabase
        .from("group_cohorts")
        .select(
          "id, is_active, form_type, level, format, status, max_seats, start_date",
        )
        .eq("id", row["cohort_id"])
        .maybeSingle();
      if (cErr) throw cErr;
      if (
        !c ||
        c.is_active !== true ||
        c.form_type !== "group" ||
        (c.level ?? null) !== row["level"] ||
        (c.format != null && c.format !== row["format"]) ||
        !OPEN_STATUSES.includes(c.status)
      )
        return json(
          {
            error:
              "The selected group is unavailable or does not match the course",
          },
          409,
        );
      if (c.max_seats != null) {
        const { data: taken, error: tErr } = await supabase.rpc(
          "cohort_seats_taken",
          { p_cohort: c.id },
        );
        if (tErr) throw tErr;
        if (Number(taken) >= c.max_seats)
          return json({ error: "group_full: The selected group is full" }, 409);
      }
      if (
        !row["early_start_requested_at"] &&
        startsInsideWithdrawal(c.start_date, bucharestToday())
      )
        return json(
          {
            error: `${EARLY_START_REQUIRED}: the group starts within the 14-day withdrawal period`,
          },
          409,
        );
    }

    const id = crypto.randomUUID();
    const { error } = await supabase
      .from("registrations")
      .insert({ id, ...row });
    if (error) throw error;
    return json({ id });
  } catch (err) {
    console.error("[registration-submit] failed", err);
    return json({ error: "registration_failed" }, 500);
  }
});
