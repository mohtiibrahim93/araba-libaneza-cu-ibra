// One person, one free-trial (or level-check) lead (owner, 14 Dec 2026).
//
// The trial page used to insert a fresh "incomplete" registration on every
// visit (the in-page ref only deduped within one page session), so one person
// could leave several rows behind. Two rules:
//   1. Reuse: before a trial / level_check row is created, an earlier row with
//      the same email and form_type, no live booking, still "incomplete" or
//      "new", is reused instead (edge function trial-registration).
//   2. Close: after a booking succeeds, older such rows are closed
//      (booking-create imports isOpenDuplicate from this file).
// Rows with a booking, paid rows, and rows whose status the admin set
// (anything other than incomplete / new) are never touched.

export const DEDUPE_FORM_TYPES = ["trial", "level_check"] as const;
export type DedupeFormType = (typeof DEDUPE_FORM_TYPES)[number];
export const OPEN_LEAD_STATUSES = ["incomplete", "new"] as const;
/** No "duplicate" status exists; "not_suitable" is the closest closed one. */
export const DUPLICATE_CLOSED_STATUS = "not_suitable";
export const PAID_STATUSES = ["paid", "past_due"] as const;

export interface DedupeRow {
  id: string;
  form_type: string;
  email: string | null;
  lead_status: string | null;
  payment_status: string | null;
  created_at: string;
  anonymized_at?: string | null;
}
export interface DedupeBooking {
  registration_id: string;
  status: string;
}

export function normalizeEmail(email: string | null | undefined): string {
  return String(email ?? "")
    .trim()
    .toLowerCase();
}

/** Escapes LIKE wildcards so `ilike` acts as case-insensitive equality. */
export function ilikeExact(email: string): string {
  return normalizeEmail(email).replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** An untouched, unbooked, unpaid open lead of this person and form type. */
export function isOpenDuplicate(
  row: DedupeRow,
  email: string,
  formType: string,
  bookings: DedupeBooking[],
): boolean {
  const e = normalizeEmail(email);
  return (
    e !== "" &&
    normalizeEmail(row.email) === e &&
    row.form_type === formType &&
    !row.anonymized_at &&
    (OPEN_LEAD_STATUSES as readonly string[]).includes(row.lead_status ?? "") &&
    !(PAID_STATUSES as readonly string[]).includes(row.payment_status ?? "") &&
    !bookings.some(
      (b) => b.registration_id === row.id && b.status !== "cancelled",
    )
  );
}

/** The row to reuse instead of inserting: the newest open duplicate. */
export function pickReusable(
  rows: DedupeRow[],
  email: string,
  formType: string,
  bookings: DedupeBooking[],
): DedupeRow | null {
  return (
    rows
      .filter((r) => isOpenDuplicate(r, email, formType, bookings))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null
  );
}

/**
 * Two tabs submitting at the same moment both find nothing to reuse and both
 * insert. Each then re-reads and keeps this row: the OLDEST open duplicate
 * (ties broken by id), so both requests agree on the same survivor and the
 * other one is removed by the request that made it.
 */
export function pickSurvivor(
  rows: DedupeRow[],
  email: string,
  formType: string,
  bookings: DedupeBooking[],
): DedupeRow | null {
  return (
    rows
      .filter((r) => isOpenDuplicate(r, email, formType, bookings))
      .sort(
        (a, b) =>
          a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
      )[0] ?? null
  );
}
