import { googleBookingEventId } from "../_shared/calendar-reconciliation.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  TZ,
  json as _json,
  gcalCreateEvent,
  gcalBusyOrNull,
  overlaps,
  candidateSlotsForDays,
  slotStepFor,
  utcToZonedParts,
} from "../_shared/booking.ts";
import {
  fmtBookingLocal,
  manageUrl,
  sendBookingEmail,
  sendAdminBookingEmail,
} from "../_shared/booking-emails.ts";
// The free level check with Ibra (oral, and written in arabizi), booked
// without a card — unlike the trial, it is not a lesson.
import {
  LEVEL_CHECK_RULES,
  LEVEL_CHECK_SLUG,
  inBlackout,
  minNoticeHours,
  physicalDayAllowed,
  rulesForEventType,
} from "../_shared/schedule-rules.ts";
import { buildCorsHeaders } from "../_shared/cors.ts";
import { checkRateLimit, getClientIp } from "../_shared/rate-limit.ts";
import { verifiedRegistrationOwner } from "../_shared/verified-registration-owner.ts";
import {
  countsAgainstPackage,
  lessonOfPackage,
  lessonsUsed,
  packageNumbers,
  packageTitle,
  type PackageLessonRow,
} from "../_shared/package-lessons.ts";
import { seriesOf, syncPackageTitles } from "../_shared/package-titles.ts";
import { TRIAL_NO_SHOW_FEE_BANI } from "../_shared/prices.ts";

interface CreateBody {
  event_type: string;
  start_at: string; // ISO UTC
  format?: "online" | "physical";
  student_name: string;
  student_email: string;
  student_phone?: string;
  notes?: string;
  language?: "ro" | "en";
  gdpr_consent?: boolean;
  registration_id: string;
  /**
   * Internal callers only: go ahead despite a clash. The owner booking a
   * student in from the panel is told what the time collides with and can
   * decide anyway; nothing public sets this, and without it a clash is still
   * refused exactly as before.
   */
  force?: boolean;
  /**
   * Internal callers only (stripe-webhook): the Stripe fingerprint of the card
   * just saved for a free trial, so the same card under a second email is
   * refused. Ignored on public calls.
   */
  card_fingerprint?: string;
  /**
   * Internal callers only: skip the student and admin emails. The webhook sets
   * it on lessons 2..N of a weekly private series, whose first lesson's email
   * already describes the series — ten confirmations for one purchase would
   * bury the one that matters.
   */
  quiet?: boolean;
  /**
   * Internal callers only (the owner's panel): this lesson is a bonus the
   * owner gives on top of the package — never refused for a full package and
   * never counted in it. Ignored on public calls.
   */
  bonus?: boolean;
  /**
   * Internal callers only: another lesson length agreed by hand (a longer
   * trial, say). Only 10..240 minutes is taken; anything else falls back to
   * the lesson type's own length, which is what visitors always get.
   */
  duration_min?: number;
}


const fmtLocal = fmtBookingLocal;

Deno.serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);
  const json = (body: unknown, status = 200) => {
    const res = _json(body, status);
    for (const [k, v] of Object.entries(corsHeaders)) res.headers.set(k, v);
    return res;
  };
  if (req.method === "OPTIONS")
    return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST required" }, 405);

  try {
    const body = (await req.json()) as CreateBody;
    if (
      !body?.event_type ||
      !body?.start_at ||
      !body?.student_name ||
      !body?.student_email
    ) {
      return json({ error: "missing fields" }, 400);
    }
    if (
      !body.registration_id ||
      !/^[0-9a-f-]{36}$/i.test(body.registration_id)
    ) {
      return json({ error: "registration_id required" }, 400);
    }
    if (!body.gdpr_consent) {
      return json({ error: "gdpr consent required" }, 400);
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.student_email)) {
      return json({ error: "invalid email" }, 400);
    }
    if (body.student_email.length > 254) {
      return json({ error: "invalid email" }, 400);
    }
    if (
      typeof body.student_name !== "string" ||
      body.student_name.trim().length === 0 ||
      body.student_name.length > 200
    ) {
      return json({ error: "invalid student_name" }, 400);
    }
    if (
      body.student_phone != null &&
      (typeof body.student_phone !== "string" || body.student_phone.length > 40)
    ) {
      return json({ error: "invalid student_phone" }, 400);
    }
    if (
      body.notes != null &&
      (typeof body.notes !== "string" || body.notes.length > 2000)
    ) {
      return json({ error: "invalid notes" }, 400);
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    // This endpoint is unauthenticated and sends a real transactional email
    // to a client-supplied address — without a throttle it can be scripted
    // into a spam/phishing relay. Cap per-IP before doing any real work.
    //
    // The throttle is deliberately skipped for the one trusted caller:
    // stripe-webhook, which creates a trial booking once the card is saved.
    // That call arrives with the service-role key, and it is server-to-server,
    // so every visitor's booking would share the function runtime's IP —
    // turning a per-person anti-abuse limit into a global cap of five trials
    // an hour, failing silently after that with a card saved and no booking.
    // The webhook has its own gate: Stripe verifies the event signature before
    // it runs at all.
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const bearer = (req.headers.get("Authorization") ?? "").replace(
      /^Bearer\s+/i,
      "",
    );
    const internalCall = serviceRoleKey.length > 0 && bearer === serviceRoleKey;

    const clientIp = getClientIp(req);
    if (clientIp && !internalCall) {
      const allowed = await checkRateLimit(
        supabase,
        `booking_create:${clientIp}`,
        5,
        3600,
      );
      if (!allowed) {
        return json(
          { error: "Too many booking attempts. Please try again later." },
          429,
        );
      }
    }

    // Verify the registration exists (FK will catch it too, but fail early with a clearer error).
    const { data: reg } = await supabase
      .from("registrations")
      .select(
        "id, email, contact_email, payment_status, quantity, form_type, student_id, created_at",
      )
      .eq("id", body.registration_id)
      .maybeSingle();
    // Preserve only the existing trusted webhook booking path. Unknown and
    // not-owned registrations get the same answer so IDs cannot be probed.
    if (
      !internalCall &&
      (!reg || !(await verifiedRegistrationOwner(req, reg, supabase.auth)))
    ) {
      return json(
        { error: "Sign in with your verified registration email to continue" },
        403,
      );
    }
    if (!reg) return json({ error: "registration not found" }, 404);

    // The booking mails and invites only the address saved on the
    // registration (owner, 9 Nov 2026), never the student_email in the
    // request: a request could otherwise send a confirmation, or a calendar
    // invitation, to any address. The contact address comes first, as in the
    // admin's own mail.
    const savedEmail = String(reg.contact_email || reg.email || "").trim();
    if (!savedEmail) {
      return json({ error: "registration has no email" }, 400);
    }

    const { data: et } = await supabase
      .from("booking_event_types")
      .select("*")
      .eq("slug", body.event_type)
      .eq("is_active", true)
      .maybeSingle();
    if (!et) return json({ error: "event type not found" }, 404);

    // A paid lesson is booked only once it is paid. This endpoint is public,
    // and it used to accept any registration id for any event type — so a
    // "paid" slot could be taken with nothing paid at all. New private
    // purchases are booked by stripe-webhook (an internal call) after the
    // payment clears; a returning student who has already paid books the rest
    // of their lessons here.
    // Free bookings: the trial lesson and the level check with Ibra. A
    // registration the owner made free (payment_status "free", e.g. a make-up
    // lesson) owes nothing, so it books like a paid one.
    const isFree = et.slug === "trial" || et.slug === LEVEL_CHECK_SLUG;
    if (
      !isFree &&
      !internalCall &&
      reg.payment_status !== "paid" &&
      !(reg.payment_status === "free" && reg.form_type !== "trial")
    ) {
      return json({ error: "payment required", code: "payment_required" }, 402);
    }

    // A bonus lesson the owner gives (2 Nov 2026) is on top of the package:
    // never refused for a full package and never counted in it. Only the
    // owner's panel sends it; a visitor's or the webhook's booking cannot.
    const bonus = internalCall && body.bonus === true;

    // A paid registration books at most the number of lessons it bought.
    let packageRows: PackageLessonRow[] = [];
    let bought = 1;
    // Applied to internal calls too, so the webhook can never book more than
    // the package either (a redelivered event lands here as well).
    if (!isFree && !bonus) {
      bought = Math.max(1, Number.parseInt(String(reg.quantity ?? 1), 10) || 1);
      // The owner's rule (_shared/package-lessons.ts): a lesson booked or
      // taken counts, so does one marked lost (no-show, late cancellation);
      // one excused or cancelled in good time does not.
      const { data: rows, error: countErr } = await supabase
        .from("bookings")
        .select("id, start_at, status, event_type_slug, trial_outcome")
        .eq("registration_id", body.registration_id);
      if (countErr) {
        console.error("[booking-create] lesson count failed", countErr);
        return json({ error: "Internal server error" }, 500);
      }
      packageRows = rows ?? [];
      if (lessonsUsed(packageRows) >= bought) {
        return json(
          { error: "all paid lessons already booked", code: "lessons_used_up" },
          409,
        );
      }
    }

    // The free trial is for first contact only: one per person. A cancelled
    // trial can be rebooked, but a kept (confirmed/completed) one blocks a
    // second freebie — the paid flow is the path for returning students.
    if (et.slug === "trial") {
      // One trial per person: by email, and — when the webhook passes the
      // saved card's fingerprint — by card, so a second email with the same
      // card is refused. Only trusted internal calls may supply a fingerprint.
      const cardFingerprint =
        internalCall &&
        typeof body.card_fingerprint === "string" &&
        body.card_fingerprint
          ? body.card_fingerprint
          : null;
      const { data: usedBy, error: usedErr } = await supabase.rpc(
        "trial_already_used",
        {
          p_email: savedEmail,
          p_card_fingerprint: cardFingerprint,
        },
      );
      if (usedErr) {
        console.error("[booking-create] trial check failed", usedErr);
        return json({ error: "Internal server error" }, 500);
      }
      if (usedBy === "card") {
        return json(
          {
            error:
              "Cardul a mai fost folosit pentru o probă gratuită, cu alt email.",
            code: "trial_card_used",
          },
          409,
        );
      }
      if (usedBy) {
        return json(
          {
            error: "Proba gratuită a fost deja folosită pentru acest email.",
            code: "trial_used",
          },
          409,
        );
      }
    }

    const startMs = Date.parse(body.start_at);
    if (!Number.isFinite(startMs))
      return json({ error: "invalid start_at" }, 400);
    // The owner may agree another length by hand (a longer trial, say);
    // visitors always get the lesson type's own.
    const ownDuration = Number(body.duration_min);
    const durationMin =
      internalCall &&
      Number.isInteger(ownDuration) &&
      ownDuration >= 10 &&
      ownDuration <= 240
        ? ownDuration
        : et.duration_min;
    const endMs = startMs + durationMin * 60_000;
    const startISO = new Date(startMs).toISOString();
    const endISO = new Date(endMs).toISOString();

    // min-notice / max-advance
    const now = Date.now();
    // The notice period protects Ibra from a stranger booking him in twenty
    // minutes. It cannot apply to Ibra: "I am with him now, put the lesson in
    // for this afternoon" is the normal reason to book someone from the panel.
    // A time in the past is still refused, for everyone.
    if (
      !internalCall &&
      startMs < now + minNoticeHours(et, body.format ?? "online") * 3_600_000
    ) {
      return json({ error: "slot too soon" }, 409);
    }
    if (startMs < now - 60_000) {
      return json({ error: "slot in the past", code: "past" }, 409);
    }
    // The weekly private series books every lesson of the package at once, so
    // its later weeks run past the 30-day window. Only the webhook can do that.
    if (
      !internalCall &&
      startMs > now + (et.max_advance_days ?? 30) * 86_400_000
    ) {
      return json({ error: "slot too far in advance" }, 409);
    }

    // Re-check availability against DB & GCal (with buffers)
    const checkStart = new Date(
      startMs - et.buffer_before_min * 60_000,
    ).toISOString();
    const checkEnd = new Date(
      endMs + et.buffer_after_min * 60_000,
    ).toISOString();

    const [busy, { data: clashes }] = await Promise.all([
      gcalBusyOrNull(checkStart, checkEnd),
      supabase
        .from("bookings")
        .select("start_at,end_at")
        .eq("status", "confirmed")
        .lt("start_at", checkEnd)
        .gt("end_at", checkStart),
    ]);
    const s = startMs - et.buffer_before_min * 60_000;
    const e = endMs + et.buffer_after_min * 60_000;
    const found: string[] = [];
    for (const b of clashes ?? []) {
      if (overlaps(s, e, Date.parse(b.start_at), Date.parse(b.end_at))) {
        found.push("another_booking");
        break;
      }
    }
    // Google did not answer: a visitor is refused; the owner and the
    // post-payment webhook are told and go on, so nobody pays and is refused.
    if (busy === null) {
      if (!internalCall)
        return json(
          { error: "calendar unavailable", code: "calendar_unavailable" },
          503,
        );
      console.warn("[booking-create] calendar unknown for an internal booking");
    }
    for (const b of busy ?? []) {
      if (overlaps(s, e, Date.parse(b.start), Date.parse(b.end))) {
        found.push("calendar");
        break;
      }
    }
    // A visitor is refused, exactly as before. The owner is refused once with
    // the reasons and goes through on a second call carrying force, so
    // double-booking himself is a decision rather than an accident.
    if (found.length > 0 && (!internalCall || body.force !== true)) {
      return json(
        { error: "slot just taken", code: "conflict", clashes: found },
        409,
      );
    }

    const format = body.format ?? "online";
    // The rules the owner edits in Disponibilitate, enforced here too:
    // booking-availability never offers these slots, but this endpoint is
    // unauthenticated and a client can post any start_at.
    const zp = utcToZonedParts(new Date(startMs));
    const dayKey = `${zp.year}-${String(zp.month).padStart(2, "0")}-${String(zp.day).padStart(2, "0")}`;
    const [{ data: scheduleRules }, { data: daysOff }] = await Promise.all([
      supabase
        .from("availability_rules")
        .select("weekday,start_time,end_time,event_type_slug")
        .eq("is_active", true),
      supabase
        .from("availability_blackouts")
        .select("start_date,end_date")
        .lte("start_date", dayKey)
        .gte("end_date", dayKey),
    ]);
    // A lesson type with hours of its own (the level check) may only be
    // booked inside them, by anyone.
    const ownHours = (scheduleRules ?? []).some(
      (rule) => rule.event_type_slug === et.slug,
    );
    if (ownHours || et.slug === LEVEL_CHECK_SLUG) {
      const offered = candidateSlotsForDays(
        [{ y: zp.year, m: zp.month, d: zp.day }],
        rulesForEventType(
          scheduleRules ?? [],
          et.slug,
          et.slug === LEVEL_CHECK_SLUG ? LEVEL_CHECK_RULES : undefined,
        ),
        et.duration_min,
        slotStepFor(et),
      );
      if (!offered.includes(startISO))
        return json(
          { error: "slot not offered", code: "level_check_hours" },
          409,
        );
    }
    // A day off closes the site's booking; the owner booking from the panel
    // is not bound by it.
    if (!internalCall && inBlackout(startISO, daysOff ?? [])) {
      return json(
        {
          error: "Ziua nu este disponibilă pentru programări.",
          code: "day_off",
        },
        409,
      );
    }
    if (!physicalDayAllowed(et, format, startISO)) {
      return json(
        {
          error: "Lecția la centru nu se poate programa în această zi.",
          code: "physical_trial_weekend_only",
        },
        409,
      );
    }
    const language = body.language ?? "ro";
    const zoomUrl = Deno.env.get("ZOOM_MEETING_URL") ?? null;
    const onlineLink = format === "online" ? zoomUrl : null;

    // Insert (unique partial index protects against final race)
    const { data: inserted, error: insErr } = await supabase
      .from("bookings")
      .insert({
        registration_id: body.registration_id,
        event_type_slug: et.slug,
        start_at: startISO,
        end_at: endISO,
        student_name: body.student_name,
        student_email: savedEmail,
        student_phone: body.student_phone ?? null,
        format,
        notes: body.notes ?? null,
        status: "confirmed",
        language,
        gdpr_consent_at: new Date().toISOString(),
        ...(bonus
          ? {
              trial_outcome: "bonus",
              trial_outcome_at: new Date().toISOString(),
              trial_outcome_by: "owner",
            }
          : {}),
      })
      .select()
      .single();
    if (insErr || !inserted) {
      const msg = (insErr?.message || "").toLowerCase();
      if (msg.includes("duplicate") || msg.includes("unique")) {
        return json({ error: "slot just taken", code: "conflict" }, 409);
      }
      console.error("[booking-create] insert failed", insErr);
      return json({ error: "insert failed" }, 500);
    }

    // The trial step-1 lead was stored as "incomplete" because no slot had been
    // chosen yet. A slot is booked now, so promote it to a real lead here
    // (service role) — the browser cannot update registrations under RLS.
    // Older rows used a marker string in `notes`; clear that too so historic
    // leads stop showing the warning once they convert.
    {
      const { error: clearErr } = await supabase
        .from("registrations")
        .update({ lead_status: "new", notes: null })
        .eq("id", body.registration_id)
        .eq("lead_status", "incomplete");
      if (clearErr)
        console.error("[booking-create] promote lead failed", clearErr);

      // A booked free trial owes nothing: saved as "free", not "unpaid".
      // Only from unpaid, so a saved card ("card_saved") or a no-show fee
      // keeps its own status.
      if (et.slug === "trial" && reg?.form_type === "trial") {
        const { error: freeErr } = await supabase
          .from("registrations")
          .update({ payment_status: "free" })
          .eq("id", body.registration_id)
          .eq("form_type", "trial")
          .eq("payment_status", "unpaid");
        if (freeErr)
          console.error("[booking-create] mark trial free failed", freeErr);
      }

      const { error: legacyErr } = await supabase
        .from("registrations")
        .update({ notes: null })
        .eq("id", body.registration_id)
        .like("notes", "%NEALES%");
      if (legacyErr)
        console.error("[booking-create] clear legacy marker failed", legacyErr);
    }

    // One person, one trial lead (owner, 14 Dec 2026): close the older open
    // duplicates of this registration — same email and form_type, no live
    // booking, still "incomplete"/"new", not paid. Rows the admin set, booked
    // or paid rows are never touched. Mirrors src/lib/trialDedupe.ts.
    if (
      (reg.form_type === "trial" || reg.form_type === "level_check") &&
      String(reg.email ?? "").trim()
    ) {
      try {
        const regEmail = String(reg.email).trim().toLowerCase();
        const { data: same } = await supabase
          .from("registrations")
          .select("id, email, lead_status, payment_status, created_at, anonymized_at, notes")
          .eq("form_type", reg.form_type)
          .ilike("email", regEmail.replace(/[\\%_]/g, (c: string) => `\\${c}`))
          .in("lead_status", ["incomplete", "new"])
          .lt("created_at", reg.created_at)
          .neq("id", body.registration_id)
          .limit(50);
        const older = (same ?? []).filter(
          (r: { email: string | null; payment_status: string | null; anonymized_at: string | null }) =>
            String(r.email ?? "").trim().toLowerCase() === regEmail &&
            !r.anonymized_at &&
            r.payment_status !== "paid" &&
            r.payment_status !== "past_due",
        );
        if (older.length) {
          const { data: bks } = await supabase
            .from("bookings")
            .select("registration_id, status")
            .in("registration_id", older.map((r: { id: string }) => r.id));
          const booked = new Set(
            (bks ?? [])
              .filter((b: { status: string }) => b.status !== "cancelled")
              .map((b: { registration_id: string }) => b.registration_id),
          );
          // YYYY-MM-DD in Bucharest time.
          const day = new Intl.DateTimeFormat("en-CA", {
            timeZone: "Europe/Bucharest",
          }).format(new Date(reg.created_at));
          const note = `Închis automat: duplicat al înscrierii ${body.registration_id} din ${day}`;
          for (const r of older as { id: string; notes: string | null }[]) {
            if (booked.has(r.id)) continue;
            // No "duplicate" lead status exists; "not_suitable" is the
            // closest closed one.
            const { error: dupErr } = await supabase
              .from("registrations")
              .update({
                lead_status: "not_suitable",
                notes: r.notes ? `${r.notes}\n${note}` : note,
              })
              .eq("id", r.id)
              .in("lead_status", ["incomplete", "new"]);
            if (dupErr)
              console.error("[booking-create] close duplicate failed", r.id, dupErr);
          }
        }
      } catch (dupErr) {
        console.error("[booking-create] duplicate cleanup failed", dupErr);
      }
    }

    // Create GCal event (best-effort)
    // A lesson of a private package carries its number in the title, as the
    // owner writes it: "Ioan - Araba libaneza- L3/10" (numbers follow the date).
    const inPackage = !isFree && reg.form_type === "private";
    const lessonNumber = inPackage
      ? packageNumbers([...packageRows, inserted]).get(inserted.id)
      : undefined;
    const packageTotal = Math.max(bought, lessonsUsed(packageRows) + 1);
    const series = lessonNumber ? await seriesOf(supabase, reg) : 1;
    const summary = lessonNumber
      ? packageTitle(body.student_name, lessonNumber, packageTotal, series)
      : `${et.name_ro} — ${body.student_name}`;
    const description = [
      `Student: ${body.student_name}`,
      `Email: ${savedEmail}`,
      body.student_phone ? `Telefon: ${body.student_phone}` : null,
      `Format: ${format === "online" ? "Online" : "Fizic"}`,
      onlineLink ? `Zoom: ${onlineLink}` : null,
      body.notes ? `Note: ${body.notes}` : null,
      `Manage: ${manageUrl(inserted.manage_token)}`,
    ]
      .filter(Boolean)
      .join("\n");

    const gcal = await gcalCreateEvent({
      eventId: await googleBookingEventId(inserted.id),
      bookingId: inserted.id,
      summary,
      description,
      // Google invitations surface Location prominently; keep Zoom in the
      // description too, but do not rely on guests opening it to find the link.
      ...(onlineLink ? { location: onlineLink } : {}),
      startISO,
      endISO,
      attendeeEmail: savedEmail,
      attendeeName: body.student_name,
      withMeet: false,
    });

    // Record the sync outcome on the row. A booking that never reached the
    // calendar used to be indistinguishable from one that did — both just had
    // google_event_id = NULL — so the admin panel and the health check now read
    // google_sync_error to tell them apart.
    const { error: syncSaveError } = await supabase
      .from("bookings")
      .update({
        google_event_id: gcal.ok && gcal.id ? gcal.id : null,
        google_sync_error:
          gcal.ok && gcal.id ? null : (gcal.error ?? "unknown"),
        meet_link: onlineLink,
      })
      .eq("id", inserted.id);

    if (syncSaveError)
      console.error(
        "[booking-create] calendar link could not be saved",
        syncSaveError,
      );

    // Booked before lessons already in the calendar: the later ones move up a
    // number, so their titles are renamed too.
    if (
      lessonNumber &&
      packageRows.some(
        (r) => countsAgainstPackage(r) && Date.parse(r.start_at) > startMs,
      )
    )
      await syncPackageTitles(supabase, body.registration_id);

    const quiet = internalCall && body.quiet === true;
    // "· Lecția 3 din 10" after the date, in the student's and the owner's email.
    const withLessonNumber = (label: string, lang: "ro" | "en") =>
      lessonNumber
        ? `${label} · ${lessonOfPackage(lessonNumber, packageTotal, lang)}`
        : label;

    // Send confirmation email (best-effort, async)
    if (!quiet)
      sendBookingEmail(
        "booking-confirmation",
        savedEmail,
        {
          name: body.student_name,
          whenLabel: withLessonNumber(
            fmtLocal(startISO, language),
            language === "en" ? "en" : "ro",
          ),
          durationMin,
          format,
          meetLink: onlineLink,
          manageUrl: manageUrl(inserted.manage_token),
          lang: language,
          // The free trial's email restates the 24-hour rule from /trial.
          ...(et.slug === "trial"
            ? { noShowFee: TRIAL_NO_SHOW_FEE_BANI / 100 }
            : {}),
        },
        `booking-confirm-${inserted.id}`,
      );

    // Admin notification (best-effort)
    if (!quiet)
      sendAdminBookingEmail(
        "new",
        {
          eventName: et.name_ro,
          studentName: body.student_name,
          studentEmail: savedEmail,
          studentPhone: body.student_phone ?? null,
          format: format === "online" ? "online" : "fizic",
          whenLabel: withLessonNumber(
            fmtLocal(startISO, language),
            language === "en" ? "en" : "ro",
          ),
          notes: body.notes ?? null,
          // The owner's own copy is the only place they would notice that the
          // lesson is not in their Google Calendar, so say so explicitly.
          calendarSyncError:
            gcal.ok && gcal.id ? null : (gcal.error ?? "unknown"),
        },
        `admin-booking-new-${inserted.id}`,
      );

    return json({
      ok: true,
      booking_id: inserted.id,
      sync_pending: !gcal.ok || !gcal.id || !!syncSaveError,
      manage_token: inserted.manage_token,
      meet_link: onlineLink,
      start_at: startISO,
      end_at: endISO,
      tz: TZ,
      label: fmtLocal(startISO, language),
    });
  } catch (err) {
    console.error("[booking-create] error", err);
    return json({ error: "Internal server error" }, 500);
  }
});
