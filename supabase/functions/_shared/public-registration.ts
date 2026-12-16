// The website's registration form (group, private, kids), checked on the
// server by registration-submit before a service-role insert.
//
// A service-role write skips what the database does for a browser insert:
// the row policy "Anyone can submit a registration"
// (20261027121000_required_registration_fields) and the column reset
// (20261215020000_registrations_public_insert_columns). So the same rules are
// applied here: only the columns on that migration's list are taken (the
// lists are compared by src/test/registration-submit.test.ts), and the
// values must pass the policy's checks. Values are stored as sent, as the
// browser insert stored them. Only relative imports.
import { UUID_RE as UUID } from "./uuid.ts";

/** Exactly public_columns of 20261215020000_registrations_public_insert_columns. */
export const PUBLIC_REGISTRATION_COLUMNS = [
  "id",
  "form_type",
  "name",
  "phone",
  "email",
  "center",
  "format",
  "plan",
  "notes",
  "child_age",
  "level",
  "is_waitlist_deposit",
  "referral_code",
  "cohort_id",
  "kids_slot_id",
  "quantity",
  "early_start_requested_at",
  "language",
  "teaching_language",
  "lead_status",
] as const;

/** The form types this form sends (the trial and level check have their own function). */
export const PUBLIC_FORM_TYPES = ["group", "private", "kids"] as const;

// The policy's phone and email checks, word for word.
const PHONE = /^(\+[1-9][0-9]{6,14}|0[27][0-9]{8})$/;
const POLICY_EMAIL = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/i;
const LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"];

export type PublicRegistration = Record<
  string,
  string | number | boolean | null
>;

/** A string of at most `max` characters, null when absent, else undefined (refused). */
function optText(v: unknown, max: number): string | null | undefined {
  if (v == null) return null;
  return typeof v === "string" && v.length <= max ? v : undefined;
}

/**
 * The row to insert (without id: the function makes it), or null when the
 * input would not pass the database's own checks for a browser insert.
 */
export function publicRegistrationRow(
  b: Record<string, unknown>,
): PublicRegistration | null {
  const formType = b["form_type"];
  if (
    typeof formType !== "string" ||
    !(PUBLIC_FORM_TYPES as readonly string[]).includes(formType)
  )
    return null;

  // The policy: 1 to 200 characters, not blank, at least one letter.
  const name = typeof b["name"] === "string" ? b["name"] : "";
  if (name.length > 200 || !name.trim() || !/\p{L}/u.test(name)) return null;

  const phone = typeof b["phone"] === "string" ? b["phone"] : "";
  if (
    phone.length < 3 ||
    phone.length > 40 ||
    !PHONE.test(phone.replace(/[\s().-]/g, ""))
  )
    return null;

  // Required for these form types (policy), checked as stored.
  const email = typeof b["email"] === "string" ? b["email"] : "";
  if (email.length > 320 || !POLICY_EMAIL.test(email)) return null;

  const format = b["format"];
  if (format !== "online" && format !== "fizic") return null;

  const notes = optText(b["notes"], 2000);
  const center = optText(b["center"], 100);
  const plan = b["plan"] == null ? "monthly" : b["plan"];
  const childAge = optText(b["child_age"], 40);
  const referral = optText(b["referral_code"], 100);
  const level = b["level"] == null || b["level"] === "" ? null : b["level"];
  const cohort = b["cohort_id"] ?? null;
  const kidsSlot = b["kids_slot_id"] ?? null;
  const quantity = b["quantity"] ?? 1;
  const language = b["language"];
  const teaching = b["teaching_language"] ?? null;
  const lead = b["lead_status"] ?? "new";
  if (
    notes === undefined ||
    center === undefined ||
    childAge === undefined ||
    referral === undefined ||
    (plan !== "monthly" && plan !== "full") ||
    (level !== null &&
      (typeof level !== "string" || !LEVELS.includes(level))) ||
    (cohort !== null && (typeof cohort !== "string" || !UUID.test(cohort))) ||
    (kidsSlot !== null &&
      (typeof kidsSlot !== "string" || !UUID.test(kidsSlot))) ||
    typeof quantity !== "number" ||
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > 100 ||
    (language !== "ro" && language !== "en") ||
    (teaching !== null && teaching !== "ro" && teaching !== "en") ||
    (lead !== "new" && lead !== "incomplete") ||
    // A waiting-list deposit is a choice on the kids form only (owner,
    // 16 Dec 2026: the kids form must work when the course opens). It only
    // records the intent; the deposit itself is paid through create-checkout
    // (kids_deposit) and marked by stripe-webhook (deposit_paid_at).
    (b["is_waitlist_deposit"] != null &&
      typeof b["is_waitlist_deposit"] !== "boolean") ||
    (b["is_waitlist_deposit"] === true && formType !== "kids")
  )
    return null;

  return {
    form_type: formType,
    name,
    phone,
    email,
    center,
    format,
    plan: plan as string,
    notes,
    child_age: childAge,
    level: level as string | null,
    is_waitlist_deposit: b["is_waitlist_deposit"] === true,
    referral_code: referral,
    cohort_id: cohort as string | null,
    kids_slot_id: kidsSlot as string | null,
    quantity,
    // The database writes its own time over any value (trigger
    // require_early_start_request); only whether it was asked counts.
    early_start_requested_at: b["early_start_requested_at"]
      ? new Date().toISOString()
      : null,
    language,
    teaching_language: teaching as string | null,
    lead_status: lead,
  };
}
