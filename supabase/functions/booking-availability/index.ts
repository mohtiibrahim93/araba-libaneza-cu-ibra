import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import {
  TZ,
  json as _json,
  gcalBusyOrNull,
  overlaps,
  utcToZonedParts,
  candidateSlotsForDays,
  slotStepFor,
  passesTimingRules,
  cohortBusyForDays,
  parseAvailabilityRange,
  ACTIVE_COHORT_SELECT,
  ACTIVE_COHORT_STATUSES,
} from "../_shared/booking.ts";
import { buildCorsHeaders } from "../_shared/cors.ts";
import {
  LEVEL_CHECK_RULES,
  LEVEL_CHECK_SLUG,
  inBlackout,
  rulesForEventType,
} from "../_shared/schedule-rules.ts";

Deno.serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);
  const json = (body: unknown, status = 200) => {
    const res = _json(body, status);
    for (const [k, v] of Object.entries(corsHeaders)) res.headers.set(k, v);
    return res;
  };
  if (req.method === "OPTIONS")
    return new Response(null, { headers: corsHeaders });

  try {
    const url = new URL(req.url);
    const slug = url.searchParams.get("event_type") || "trial";
    const dateFrom = url.searchParams.get("date_from"); // YYYY-MM-DD (local tz)
    const dateTo = url.searchParams.get("date_to"); // YYYY-MM-DD inclusive
    // The scheduler re-asks whenever the visitor switches format, because an
    // in-person trial is only offered at weekends.
    const format =
      url.searchParams.get("format") === "physical" ? "physical" : "online";
    if (!dateFrom || !dateTo)
      return json({ error: "date_from and date_to required" }, 400);

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: et, error: etErr } = await supabase
      .from("booking_event_types")
      .select("*")
      .eq("slug", slug)
      .eq("is_active", true)
      .maybeSingle();
    if (etErr || !et) return json({ error: "event type not found" }, 404);

    // Real YYYY-MM-DD days, in order, at most max_advance_days (≤ 62) apart:
    // anything else is refused before any slot is generated.
    const range = parseAvailabilityRange(dateFrom, dateTo, et.max_advance_days);
    if ("error" in range)
      return json({ error: "invalid date range", code: range.error }, 400);
    const days = range.days;

    // Weekly hours (general, or this lesson type's own) and the owner's days
    // off, both edited in Admin › Program › Disponibilitate.
    const [{ data: rules }, { data: blackouts }] = await Promise.all([
      supabase
        .from("availability_rules")
        .select("weekday,start_time,end_time,event_type_slug")
        .eq("is_active", true),
      supabase
        .from("availability_blackouts")
        .select("start_date,end_date")
        .gte("end_date", dateFrom)
        .lte("start_date", dateTo),
    ]);


    // Raw candidates, then min-notice / max-advance / in-person-trial rules.
    // Both helpers are shared with booking-manage's reschedule check.
    // A lesson type with hours of its own (the level check) uses only those.
    const candidates = candidateSlotsForDays(
      days,
      rulesForEventType(
        rules ?? [],
        slug,
        slug === LEVEL_CHECK_SLUG ? LEVEL_CHECK_RULES : undefined,
      ),
      et.duration_min,
      slotStepFor(et),
    );
    const now = Date.now();
    let filtered = candidates.filter(
      (iso) =>
        passesTimingRules(et, format, iso, now) &&
        !inBlackout(iso, blackouts ?? []),
    );

    if (filtered.length === 0) {
      return json({ event_type: et, slots: [], slots_by_date: {}, tz: TZ });
    }

    // Window for freebusy & DB lookups
    const windowStart = new Date(
      Math.min(...filtered.map((s) => Date.parse(s))),
    ).toISOString();
    const lastStartMs = Math.max(...filtered.map((s) => Date.parse(s)));
    const windowEnd = new Date(
      lastStartMs + et.duration_min * 60_000 + et.buffer_after_min * 60_000,
    ).toISOString();

    const [busy, { data: existing }, { data: cohorts }] = await Promise.all([
      gcalBusyOrNull(windowStart, windowEnd),
      // Every booking that reaches into the window, including one that
      // started before it and is still running (or in its buffer) at its
      // first slot: filtering on start_at missed those.
      supabase
        .from("bookings")
        .select("start_at,end_at")
        .eq("status", "confirmed")
        .gt(
          "end_at",
          new Date(
            Date.parse(windowStart) -
              (et.buffer_before_min + et.buffer_after_min) * 60_000,
          ).toISOString(),
        )
        .lt(
          "start_at",
          new Date(
            Date.parse(windowEnd) + et.buffer_before_min * 60_000,
          ).toISOString(),
        ),
      // Group classes are not bookings, so nothing here knew the teacher was
      // already in a lesson. Google Calendar freebusy would have caught it,
      // but it is only active once the calendar connector is configured —
      // until then this is the sole protection against selling a trial or a
      // private lesson on top of a running cohort.
      supabase
        .from("group_cohorts")
        .select(ACTIVE_COHORT_SELECT)
        .eq("is_active", true)
        .in("status", ACTIVE_COHORT_STATUSES),
    ]);

    const bookingBusy = (existing ?? []).map((b) => ({
      start: Date.parse(b.start_at) - et.buffer_before_min * 60_000,
      end: Date.parse(b.end_at) + et.buffer_after_min * 60_000,
    }));
    // Google did not answer: no times rather than times that may clash.
    if (busy === null) {
      return json(
        { error: "calendar unavailable", code: "calendar_unavailable" },
        503,
      );
    }
    const gcalBusy = busy.map((b) => ({
      start: Date.parse(b.start),
      end: Date.parse(b.end),
    }));

    // Concrete lesson times each active cohort occupies within the requested
    // days (per-weekday cohort_meetings rows win over start_time/end_time).
    const cohortBusy = cohortBusyForDays(cohorts ?? [], days);

    filtered = filtered.filter((iso) => {
      const s = Date.parse(iso) - et.buffer_before_min * 60_000;
      const e =
        Date.parse(iso) +
        et.duration_min * 60_000 +
        et.buffer_after_min * 60_000;
      for (const b of bookingBusy)
        if (overlaps(s, e, b.start, b.end)) return false;
      for (const b of gcalBusy)
        if (overlaps(s, e, b.start, b.end)) return false;
      for (const b of cohortBusy)
        if (overlaps(s, e, b.start, b.end)) return false;
      return true;
    });

    // Chronological order. The candidates come out in the order the
    // availability rules happen to be stored in, so a day with two windows
    // (Friday has an evening rule stored before the morning one) listed 09:30
    // after 17:00. Every value is a UTC toISOString, so a string sort is a
    // time sort.
    filtered.sort();

    // Group by local date
    const byDate = new Map<string, string[]>();
    for (const iso of filtered) {
      const p = utcToZonedParts(new Date(iso));
      const k = `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
      const arr = byDate.get(k) ?? [];
      arr.push(iso);
      byDate.set(k, arr);
    }

    return json({
      event_type: et,
      tz: TZ,
      slots: filtered,
      slots_by_date: Object.fromEntries(byDate),
    });
  } catch (err) {
    console.error("[booking-availability] error", err);
    return json({ error: "Internal server error" }, 500);
  }
});
