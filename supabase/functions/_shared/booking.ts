// Shared helpers for the native booking system.
// Timezone is fixed to Europe/Bucharest for the instructor.

export {
  TZ,
  utcToZonedParts,
  weekdayInTz,
  PHYSICAL_TRIAL_WEEKDAYS,
  physicalTrialAllowed,
} from "./schedule-rules.ts";
// TZ is also used internally below (slot generation, GCal payloads).
import {
  TZ,
  weekdayInTz as weekdayInTzLocal,
  minNoticeHours,
  physicalDayAllowed,
  utcToZonedParts as utcToZonedPartsLocal,
  inBlackout,
  rulesForEventType,
  LEVEL_CHECK_RULES,
  LEVEL_CHECK_SLUG,
} from "./schedule-rules.ts";

export const GCAL_GATEWAY =
  "https://connector-gateway.lovable.dev/google_calendar/calendar/v3";
export const SITE_URL = "https://centruldearabalibaneza.com";

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
};

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/** Convert a local Y-M-D H:M in `tz` to a UTC Date. Handles DST. */
export function zonedToUtc(
  year: number,
  month: number, // 1-12
  day: number,
  hour: number,
  minute: number,
  tz = TZ,
): Date {
  // First guess: treat the local time as UTC.
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  // See what wall-clock the guess lands on in the target tz.
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = fmt.formatToParts(new Date(guess));
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  let h = get("hour");
  if (h === 24) h = 0;
  const asLocal = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    h,
    get("minute"),
  );
  const offset = guess - asLocal; // ms diff between intended local and what UTC produced
  return new Date(guess + offset);
}

/** Parse "HH:MM" or "HH:MM:SS" into [h, m]. */
export function parseHM(t: string): [number, number] {
  const [h, m] = t.split(":").map(Number);
  return [h, m || 0];
}

/**
 * Google Calendar busy times, or null when Google did not answer. Where a
 * visitor chooses or books a time, null means "refuse" rather than "free"
 * (2 Nov 2026): an empty answer from a failed call let any slot through.
 */
export async function gcalBusyOrNull(
  timeMinISO: string,
  timeMaxISO: string,
): Promise<Array<{ start: string; end: string }> | null> {
  const lovableKey = Deno.env.get("LOVABLE_API_KEY");
  const gcalKey = Deno.env.get("GOOGLE_CALENDAR_API_KEY");
  if (!lovableKey || !gcalKey) return null;
  try {
    const res = await fetch(`${GCAL_GATEWAY}/freeBusy`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${lovableKey}`,
        "X-Connection-Api-Key": gcalKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        timeMin: timeMinISO,
        timeMax: timeMaxISO,
        timeZone: TZ,
        items: [{ id: "primary" }],
      }),
    });
    if (!res.ok) {
      console.error("[booking] freebusy failed", res.status, await res.text());
      return null;
    }
    const data = await res.json();
    const cal = data?.calendars?.primary;
    if (!cal || (Array.isArray(cal.errors) && cal.errors.length)) return null;
    return (cal.busy ?? []) as Array<{ start: string; end: string }>;
  } catch (err) {
    console.error("[booking] freebusy error", err);
    return null;
  }
}

/** Google Calendar freebusy via gateway. Returns array of {start, end} UTC ISO strings. */
export async function gcalFreebusy(
  timeMinISO: string,
  timeMaxISO: string,
): Promise<Array<{ start: string; end: string }>> {
  const lovableKey = Deno.env.get("LOVABLE_API_KEY");
  const gcalKey = Deno.env.get("GOOGLE_CALENDAR_API_KEY");
  if (!lovableKey || !gcalKey) {
    console.warn("[booking] GCal keys missing — skipping freebusy");
    return [];
  }
  try {
    const res = await fetch(`${GCAL_GATEWAY}/freeBusy`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${lovableKey}`,
        "X-Connection-Api-Key": gcalKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        timeMin: timeMinISO,
        timeMax: timeMaxISO,
        timeZone: TZ,
        items: [{ id: "primary" }],
      }),
    });
    if (!res.ok) {
      const text = await res.text();
      console.error("[booking] freebusy failed", res.status, text);
      return [];
    }
    const data = await res.json();
    const busy = data?.calendars?.primary?.busy ?? [];
    return busy as Array<{ start: string; end: string }>;
  } catch (err) {
    console.error("[booking] freebusy error", err);
    return [];
  }
}

export interface GCalEventInput {
  summary: string;
  description?: string;
  /** Shown as the event location in Google Calendar and its email invitation. */
  location?: string;
  startISO: string;
  endISO: string;
  attendeeEmail: string;
  attendeeName?: string;
  withMeet?: boolean;
  eventId?: string;
  bookingId?: string;
}

export async function gcalCreateEvent(input: GCalEventInput): Promise<{
  id?: string;
  meetLink?: string;
  ok: boolean;
  error?: string;
}> {
  const lovableKey = Deno.env.get("LOVABLE_API_KEY");
  const gcalKey = Deno.env.get("GOOGLE_CALENDAR_API_KEY");
  if (!lovableKey || !gcalKey) {
    // Loud on purpose. This returned silently before, so every booking fell
    // through to the "meet link only" branch and no calendar event was ever
    // created — with nothing in the logs to say why.
    console.error(
      "[booking] GCal keys missing — no calendar event created. " +
        `LOVABLE_API_KEY=${lovableKey ? "set" : "MISSING"} ` +
        `GOOGLE_CALENDAR_API_KEY=${gcalKey ? "set" : "MISSING"}`,
    );
    return { ok: false, error: "missing-keys" };
  }

  const body: Record<string, unknown> = {
    ...(input.eventId ? { id: input.eventId } : {}),
    ...(input.bookingId
      ? {
          extendedProperties: {
            private: {
              booking_id: input.bookingId,
              student_contact_email: input.attendeeEmail,
            },
          },
        }
      : {}),
    summary: input.summary,
    description: input.description,
    ...(input.location ? { location: input.location } : {}),
    start: { dateTime: input.startISO, timeZone: TZ },
    end: { dateTime: input.endISO, timeZone: TZ },
    attendees: [
      { email: input.attendeeEmail, displayName: input.attendeeName },
    ],
    reminders: { useDefault: true },
  };
  if (input.withMeet) {
    body.conferenceData = {
      createRequest: {
        requestId: crypto.randomUUID(),
        conferenceSolutionKey: { type: "hangoutsMeet" },
      },
    };
  }

  try {
    const url = `${GCAL_GATEWAY}/calendars/primary/events?conferenceDataVersion=${input.withMeet ? 1 : 0}&sendUpdates=all`;
    let res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${lovableKey}`,
        "X-Connection-Api-Key": gcalKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (res.status === 409 && input.eventId && input.bookingId) {
      res = await fetch(
        `${GCAL_GATEWAY}/calendars/primary/events/${encodeURIComponent(input.eventId)}`,
        {
          headers: {
            Authorization: `Bearer ${lovableKey}`,
            "X-Connection-Api-Key": gcalKey,
          },
        },
      );
      const existing = await res
        .clone()
        .json()
        .catch(() => null);
      if (
        !res.ok ||
        existing?.extendedProperties?.private?.booking_id !== input.bookingId ||
        existing?.status === "cancelled"
      )
        return { ok: false, error: "event-identity-mismatch" };
    }
    const data = await res.json();
    if (!res.ok) {
      console.error("[booking] gcal create failed", res.status, data);
      return { ok: false, error: `${res.status}` };
    }
    const meetLink: string | undefined =
      data?.hangoutLink ??
      data?.conferenceData?.entryPoints?.find(
        (e: { entryPointType?: string; uri?: string }) =>
          e.entryPointType === "video",
      )?.uri;
    return { ok: true, id: data?.id, meetLink };
  } catch (err) {
    console.error("[booking] gcal create error", err);
    return { ok: false, error: String(err) };
  }
}

export async function gcalPatchEvent(
  eventId: string,
  startISO: string,
  endISO: string,
): Promise<boolean> {
  const lovableKey = Deno.env.get("LOVABLE_API_KEY");
  const gcalKey = Deno.env.get("GOOGLE_CALENDAR_API_KEY");
  if (!lovableKey || !gcalKey) {
    console.error("[booking] GCal keys missing — calendar not updated");
    return false;
  }
  try {
    const res = await fetch(
      `${GCAL_GATEWAY}/calendars/primary/events/${encodeURIComponent(eventId)}?sendUpdates=all`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${lovableKey}`,
          "X-Connection-Api-Key": gcalKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          start: { dateTime: startISO, timeZone: TZ },
          end: { dateTime: endISO, timeZone: TZ },
        }),
      },
    );
    if (!res.ok) {
      console.error(
        "[booking] gcal patch failed",
        res.status,
        await res.text(),
      );
      return false;
    }
    return true;
  } catch (err) {
    console.error("[booking] gcal patch error", err);
    return false;
  }
}

export async function gcalDeleteEvent(eventId: string): Promise<boolean> {
  const lovableKey = Deno.env.get("LOVABLE_API_KEY");
  const gcalKey = Deno.env.get("GOOGLE_CALENDAR_API_KEY");
  if (!lovableKey || !gcalKey) {
    console.error("[booking] GCal keys missing — calendar not updated");
    return false;
  }
  try {
    const res = await fetch(
      `${GCAL_GATEWAY}/calendars/primary/events/${encodeURIComponent(eventId)}?sendUpdates=all`,
      {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${lovableKey}`,
          "X-Connection-Api-Key": gcalKey,
        },
      },
    );
    return res.ok || res.status === 410 || res.status === 404;
  } catch (err) {
    console.error("[booking] gcal delete error", err);
    return false;
  }
}

/** Returns true if [aStart,aEnd) overlaps [bStart,bEnd). All Date or ISO. */
export function overlaps(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
) {
  return aStart < bEnd && bStart < aEnd;
}

/** Build candidate slot starts (UTC ISO) for a given local date and rule windows. */
export function generateSlotsForDate(
  year: number,
  month: number,
  day: number,
  windows: Array<{ start_time: string; end_time: string }>,
  durationMin: number,
  stepMin = 30,
): string[] {
  const out: string[] = [];
  for (const w of windows) {
    const [sh, sm] = parseHM(w.start_time);
    const [eh, em] = parseHM(w.end_time);
    const startUtc = zonedToUtc(year, month, day, sh, sm).getTime();
    const endUtc = zonedToUtc(year, month, day, eh, em).getTime();
    for (
      let t = startUtc;
      t + durationMin * 60_000 <= endUtc;
      t += stepMin * 60_000
    ) {
      out.push(new Date(t).toISOString());
    }
  }
  return out;
}
export interface GCalDiagnostics {
  /** Both connector secrets present in the function environment. */
  keys: { lovable: boolean; googleCalendar: boolean };
  /** Live read probe: a freeBusy call against the primary calendar. */
  read: { ok: boolean; status: number | null; detail: string | null };
  /** Live write probe: create then delete a throwaway event. Only when asked. */
  write: { ok: boolean; status: number | null; detail: string | null } | null;
}

/**
 * Answers "does Google Calendar sync actually work right now?" without making
 * anyone book a lesson to find out. Everything the booking functions do
 * silently and best-effort, this does loudly and reports back.
 */
export async function gcalDiagnose(
  probeWrite = false,
): Promise<GCalDiagnostics> {
  const lovableKey = Deno.env.get("LOVABLE_API_KEY");
  const gcalKey = Deno.env.get("GOOGLE_CALENDAR_API_KEY");
  const keys = { lovable: !!lovableKey, googleCalendar: !!gcalKey };

  if (!lovableKey || !gcalKey) {
    const detail =
      "Secretele conectorului lipsesc: " +
      [
        !lovableKey ? "LOVABLE_API_KEY" : null,
        !gcalKey ? "GOOGLE_CALENDAR_API_KEY" : null,
      ]
        .filter(Boolean)
        .join(" și ");
    return { keys, read: { ok: false, status: null, detail }, write: null };
  }

  const headers = {
    Authorization: `Bearer ${lovableKey}`,
    "X-Connection-Api-Key": gcalKey,
    "Content-Type": "application/json",
  };
  const trim = (s: string) => (s.length > 400 ? `${s.slice(0, 400)}…` : s);

  const now = Date.now();
  let read: GCalDiagnostics["read"];
  try {
    const res = await fetch(`${GCAL_GATEWAY}/freeBusy`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        timeMin: new Date(now).toISOString(),
        timeMax: new Date(now + 3_600_000).toISOString(),
        timeZone: TZ,
        items: [{ id: "primary" }],
      }),
    });
    const text = await res.text();
    read = res.ok
      ? { ok: true, status: res.status, detail: null }
      : { ok: false, status: res.status, detail: trim(text) };
  } catch (err) {
    read = { ok: false, status: null, detail: trim(String(err)) };
  }

  if (!probeWrite || !read.ok) return { keys, read, write: null };

  // A read can succeed on a token that has no write scope, so prove the write
  // path too: create an event far in the future, then delete it again.
  let write: GCalDiagnostics["write"];
  const startISO = new Date(now + 400 * 86_400_000).toISOString();
  const endISO = new Date(now + 400 * 86_400_000 + 900_000).toISOString();
  try {
    const res = await fetch(
      `${GCAL_GATEWAY}/calendars/primary/events?sendUpdates=none`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          summary: "Test conexiune — se șterge automat",
          description:
            "Verificare automată a sincronizării cu Google Calendar.",
          start: { dateTime: startISO, timeZone: TZ },
          end: { dateTime: endISO, timeZone: TZ },
          reminders: { useDefault: false },
        }),
      },
    );
    const text = await res.text();
    if (!res.ok) {
      write = { ok: false, status: res.status, detail: trim(text) };
    } else {
      const id = (JSON.parse(text) as { id?: string })?.id;
      if (id) await gcalDeleteEvent(id);
      write = {
        ok: true,
        status: res.status,
        detail: id ? null : "Evenimentul creat nu a returnat un id.",
      };
    }
  } catch (err) {
    write = { ok: false, status: null, detail: trim(String(err)) };
  }

  return { keys, read, write };
}

// ---------------------------------------------------------------------------
// Bookable-slot rules, shared by booking-availability (which lists slots) and
// booking-manage (which validates a reschedule), so the two cannot drift.
// ---------------------------------------------------------------------------

export interface SlotEventType {
  slug: string;
  duration_min: number;
  /** Minutes between offered starts; null/absent = the default 30. */
  slot_step_min?: number | null;
  min_notice_hours?: number | null;
  max_advance_days?: number | null;
  /** In-person days (0 = Sunday); null = any day; absent on an old database. */
  physical_weekdays?: number[] | null;
}
export type LocalDay = { y: number; m: number; d: number };
export type AvailabilityRule = {
  weekday: number;
  start_time: string;
  end_time: string;
};

export const ACTIVE_COHORT_SELECT =
  "id,days_of_week,start_time,end_time,start_date,end_date,cohort_meetings(weekday,start_time,end_time)";
export const ACTIVE_COHORT_STATUSES = [
  "forming",
  "minimum_reached",
  "confirmed",
  "in_progress",
];

/** Candidate slot starts (UTC ISO) from the availability rules for the given local days. */
export const DEFAULT_SLOT_STEP_MIN = 30;

/** Step between offered starts for a lesson type (its slot_step_min, else 30). */
export function slotStepFor(et: { slot_step_min?: number | null }): number {
  const n = Number(et.slot_step_min);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_SLOT_STEP_MIN;
}

export function candidateSlotsForDays(
  days: LocalDay[],
  rules: AvailabilityRule[],
  durationMin: number,
  stepMin: number = DEFAULT_SLOT_STEP_MIN,
): string[] {
  const rulesByDay = new Map<
    number,
    Array<{ start_time: string; end_time: string }>
  >();
  for (const r of rules) {
    const arr = rulesByDay.get(r.weekday) ?? [];
    arr.push({ start_time: r.start_time, end_time: r.end_time });
    rulesByDay.set(r.weekday, arr);
  }
  const out: string[] = [];
  for (const day of days) {
    const probe = new Date(Date.UTC(day.y, day.m - 1, day.d, 12, 0));
    const windows = rulesByDay.get(weekdayInTzLocal(probe));
    if (!windows) continue;
    out.push(
      ...generateSlotsForDate(
        day.y,
        day.m,
        day.d,
        windows,
        durationMin,
        stepMin,
      ),
    );
  }
  return out;
}

/** Min-notice, max-advance and the in-person days of the lesson type. */
export function passesTimingRules(
  et: SlotEventType,
  format: string,
  iso: string,
  now = Date.now(),
): boolean {
  const t = Date.parse(iso);
  const minNoticeMs = minNoticeHours(et, format) * 3_600_000;
  const maxAdvanceMs = (et.max_advance_days ?? 30) * 86_400_000;
  if (t < now + minNoticeMs || t > now + maxAdvanceMs) return false;
  return physicalDayAllowed(et, format, iso);
}

// deno-lint-ignore no-explicit-any
export function cohortBusyForDays(
  cohorts: any[],
  days: LocalDay[],
): Array<{ start: number; end: number }> {
  const out: Array<{ start: number; end: number }> = [];
  for (const c of cohorts ?? []) {
    const meetings: Array<{
      weekday: number;
      start_time: string;
      end_time: string;
    }> = c.cohort_meetings?.length
      ? c.cohort_meetings
      : (c.days_of_week ?? []).map((wd: number) => ({
          weekday: wd,
          start_time: c.start_time,
          end_time: c.end_time,
        }));
    for (const m of meetings) {
      if (!m.start_time || !m.end_time) continue;
      const [csh, csm] = parseHM(m.start_time);
      const [ceh, cem] = parseHM(m.end_time);
      for (const day of days) {
        const probe = new Date(Date.UTC(day.y, day.m - 1, day.d, 12, 0));
        if (weekdayInTzLocal(probe) !== m.weekday) continue;
        const dayKey = `${day.y}-${String(day.m).padStart(2, "0")}-${String(day.d).padStart(2, "0")}`;
        if (c.start_date && dayKey < c.start_date) continue;
        if (c.end_date && dayKey > c.end_date) continue;
        out.push({
          start: zonedToUtc(day.y, day.m, day.d, csh, csm).getTime(),
          end: zonedToUtc(day.y, day.m, day.d, ceh, cem).getTime(),
        });
      }
    }
  }
  return out;
}

/**
 * Whether the site would have offered this start time for this lesson type
 * and format: inside the published hours, the notice and advance windows, the
 * in-person days, and not on a day off. The same test booking-manage applies
 * to a student's reschedule.
 *
 * Audit P0-7: a lesson time travels with a payment and is only created by the
 * Stripe webhook afterwards, so the payment functions check it with this before
 * any card is charged — a tampered request could otherwise pay for 03:00.
 * Busy times are still checked by booking-create when the booking is made.
 */
// deno-lint-ignore no-explicit-any
export async function offeredSlot(
  supabase: any,
  slug: string,
  format: string,
  startISO: string,
  opts: {
    /**
     * The owner's own bookings (internal calls): he is not bound by the
     * general hours, the notice or the days off, only by the hours of a lesson
     * type that has its own (the level check). True when the type has none.
     */
    onlyOwnHours?: boolean;
  } = {},
): Promise<boolean> {
  const startMs = Date.parse(startISO);
  if (!Number.isFinite(startMs)) return false;
  const iso = new Date(startMs).toISOString();
  const { data: et } = await supabase
    .from("booking_event_types")
    .select(
      "slug,duration_min,slot_step_min,min_notice_hours,max_advance_days,physical_weekdays,is_active",
    )
    .eq("slug", slug)
    .maybeSingle();
  if (!et || et.is_active === false) return false;
  const p = utcToZonedPartsLocal(new Date(startMs));
  const dayKey = `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
  const [{ data: rules }, { data: blackouts }] = await Promise.all([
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
  if (
    opts.onlyOwnHours &&
    slug !== LEVEL_CHECK_SLUG &&
    // deno-lint-ignore no-explicit-any
    !(rules ?? []).some((r: any) => r.event_type_slug === slug)
  )
    return true;
  const offered = candidateSlotsForDays(
    [{ y: p.year, m: p.month, d: p.day }],
    rulesForEventType(
      rules ?? [],
      slug,
      slug === LEVEL_CHECK_SLUG ? LEVEL_CHECK_RULES : undefined,
    ),
    et.duration_min,
    slotStepFor(et),
  );
  if (opts.onlyOwnHours) return offered.includes(iso);
  return (
    offered.includes(iso) &&
    passesTimingRules(et, format, iso) &&
    !inBlackout(iso, blackouts ?? [])
  );
}

/** Longest date range booking-availability answers, whatever the type says. */
export const MAX_AVAILABILITY_DAYS = 62;

/**
 * The requested days of booking-availability, or why they are refused: both
 * dates must be real YYYY-MM-DD days, in order, and at most 62 days apart — a
 * public endpoint otherwise generates and checks slots for any span a caller
 * asks for. Within that, the days are trimmed to the lesson type's
 * max_advance_days (nothing later could be booked anyway) rather than
 * refused: the owner can lower that number in the panel, and the scheduler's
 * fixed 30-day request must not start failing when he does.
 */
export function parseAvailabilityRange(
  dateFrom: string | null,
  dateTo: string | null,
  maxAdvanceDays: number | null | undefined,
): { days: LocalDay[] } | { error: string } {
  const parse = (v: string | null) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v ?? "");
    if (!m) return null;
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const t = Date.UTC(y, mo - 1, d);
    const back = new Date(t);
    if (
      back.getUTCFullYear() !== y ||
      back.getUTCMonth() !== mo - 1 ||
      back.getUTCDate() !== d
    )
      return null;
    return t;
  };
  const from = parse(dateFrom);
  const to = parse(dateTo);
  if (from === null || to === null) return { error: "invalid_date" };
  if (to < from) return { error: "invalid_range" };
  if ((to - from) / 86_400_000 > MAX_AVAILABILITY_DAYS)
    return { error: "range_too_long" };
  const cap = Math.min(
    Math.max(1, Number(maxAdvanceDays) || 30),
    MAX_AVAILABILITY_DAYS,
  );
  // Inclusive: today .. today + max_advance_days is cap + 1 days.
  const last = Math.min(to, from + cap * 86_400_000);
  const days: LocalDay[] = [];
  for (let t = from; t <= last; t += 86_400_000) {
    const dt = new Date(t);
    days.push({
      y: dt.getUTCFullYear(),
      m: dt.getUTCMonth() + 1,
      d: dt.getUTCDate(),
    });
  }
  return { days };
}
