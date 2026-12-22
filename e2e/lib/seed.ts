/**
 * Seeding: only what the website would already have when a visitor reaches
 * the payment step. Group sign-ups are made by registration-submit, which
 * needs a reCAPTCHA token, so the rows are inserted here with the service
 * role, with the same fields the form sends.
 */
import {
  addMonths,
  bucharestToday,
} from "../../supabase/functions/_shared/group-months";
import { db } from "./supabase";

/** YYYY-MM-DD plus whole days. */
export function plusDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * An open A1 online group starting in `startInDays` days. 20 by default:
 * outside the 14-day withdrawal period, so no early-start request is needed
 * (early-start.ts), and month 1 is the only one paid at sign-up.
 */
export async function seedGroup(
  label: string,
  startInDays = 20,
): Promise<{ id: string; startDate: string }> {
  const startDate = plusDays(bucharestToday(), startInDays);
  const { data, error } = await db()
    .from("group_cohorts")
    .insert({
      form_type: "group",
      level: "A1",
      format: "online",
      start_date: startDate,
      status: "forming",
      is_active: true,
      max_seats: 6,
      title_ro: `E2E ${label}`,
      title_en: `E2E ${label}`,
      schedule_label_ro: "luni și miercuri, 19:00–20:30",
      schedule_label_en: "Mondays and Wednesdays, 19:00–20:30",
      days_of_week: [1, 3],
      start_time: "19:00",
      end_time: "20:30",
      teaching_language: "ro",
    })
    .select("id, start_date")
    .single();
  if (error || !data) throw new Error(`group not seeded: ${error?.message}`);
  return { id: data.id as string, startDate: data.start_date as string };
}

/** A group sign-up as registration-submit stores it, before any payment. */
export async function seedGroupSignup(input: {
  email: string;
  name: string;
  cohortId: string;
  plan: "monthly" | "full";
}): Promise<string> {
  const { data, error } = await db()
    .from("registrations")
    .insert({
      form_type: "group",
      name: input.name,
      phone: "+40712345678",
      email: input.email,
      format: "online",
      level: "A1",
      cohort_id: input.cohortId,
      plan: input.plan,
      language: "ro",
      source: "form",
      lead_status: "new",
      payment_status: "unpaid",
    })
    .select("id")
    .single();
  if (error || !data)
    throw new Error(`registration not seeded: ${error?.message}`);
  return data.id as string;
}

/** The first course anniversary (when month 2 is charged), YYYY-MM-DD. */
export function secondMonthDate(startDate: string): string {
  return addMonths(startDate, 1);
}

/**
 * A trial time the site offers: the general hours are Monday–Friday from
 * 10:00 (Bucharest; availability_rules seeded by the migrations), the trial
 * steps by the hour, and needs 12 hours' notice. 10:00 on the first weekday
 * at least two days ahead, as an ISO instant.
 */
export function trialSlot(now = new Date()): string {
  let day = plusDays(bucharestToday(now), 2);
  for (;;) {
    const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
    if (weekday >= 1 && weekday <= 5) break;
    day = plusDays(day, 1);
  }
  return bucharestToUtc(day, 10, 0);
}

/** A Bucharest wall-clock time on a day, as a UTC ISO instant. */
export function bucharestToUtc(
  day: string,
  hour: number,
  minute: number,
): string {
  const guess = Date.parse(
    `${day}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00Z`,
  );
  // Bucharest is UTC+2 or +3: read the offset at the guess and correct.
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Bucharest",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(guess));
  const h = Number(parts.find((p) => p.type === "hour")?.value);
  const m = Number(parts.find((p) => p.type === "minute")?.value);
  const offsetMin = (h * 60 + m - (hour * 60 + minute) + 1440) % 1440;
  return new Date(guess - offsetMin * 60_000).toISOString();
}
