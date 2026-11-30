import {
  isBlockedEmail,
  isValidEmail,
  isValidPhone,
} from "@/components/RegistrationForm/LeadFields";

/**
 * The booking form's own checks (NativeScheduler, used by /trial).
 *
 * QA, 28 Nov 2026: a mistyped email on /trial only ever produced "Rezervarea a
 * eșuat. Încearcă din nou." The database refused the row (its insert policy
 * checks the same address pattern) and nothing said which field was wrong.
 * The form now checks the fields itself, says what is wrong under the field,
 * in the page's language, and the browser's own bubbles are off (noValidate),
 * so they never appear in the browser's language instead.
 */
export type BookingField = "name" | "email" | "phone";
export type BookingFieldErrors = Partial<Record<BookingField, string>>;
type Lang = "ro" | "en";

const COPY = {
  ro: {
    nameEmpty: "Completează numele.",
    nameLetters: "Scrie numele cu litere.",
    emailEmpty: "Completează emailul.",
    emailInvalid:
      "Emailul nu pare corect. Verifică-l (de exemplu, nume@gmail.com).",
    emailBlocked:
      "Folosește o adresă pe care o citești: confirmarea ajunge acolo.",
    phoneEmpty: "Completează telefonul.",
    phoneInvalid: "Numărul nu pare corect. Verifică prefixul țării și cifrele.",
    hintName: "Completează numele",
    hintEmail: "Completează emailul",
    hintPhone: "Completează telefonul",
    hintConsent: "Bifează acordul de confidențialitate",
  },
  en: {
    nameEmpty: "Fill in your name.",
    nameLetters: "Write your name with letters.",
    emailEmpty: "Fill in your email.",
    emailInvalid:
      "That email does not look right. Check it (for example, name@gmail.com).",
    emailBlocked: "Use an address you read: the confirmation is sent there.",
    phoneEmpty: "Fill in your phone number.",
    phoneInvalid:
      "That number does not look right. Check the country code and the digits.",
    hintName: "Fill in your name",
    hintEmail: "Fill in your email",
    hintPhone: "Fill in your phone number",
    hintConsent: "Tick the privacy consent",
  },
} as const;

/** The order the fields appear in, so the first error gets the focus. */
export const BOOKING_FIELDS: BookingField[] = ["name", "email", "phone"];

/**
 * What is wrong with each field, if anything. The rules are the ones the
 * database's insert policy and booking-create apply: a name with a letter in
 * it, a well-formed address, a phone number with its country code.
 */
export function bookingFieldErrors(
  v: { name: string; email: string; phone: string },
  lang: Lang,
): BookingFieldErrors {
  const c = COPY[lang];
  const errors: BookingFieldErrors = {};
  const name = v.name.trim();
  if (!name) errors.name = c.nameEmpty;
  else if (!/\p{L}/u.test(name)) errors.name = c.nameLetters;
  const email = v.email.trim();
  if (!email) errors.email = c.emailEmpty;
  else if (isBlockedEmail(email)) errors.email = c.emailBlocked;
  else if (!isValidEmail(email)) errors.email = c.emailInvalid;
  if (!v.phone.trim()) errors.phone = c.phoneEmpty;
  else if (!isValidPhone(v.phone)) errors.phone = c.phoneInvalid;
  return errors;
}

/**
 * Short hints for a disabled confirm button: what is still empty or
 * unticked ("Completează emailul · Bifează acordul de confidențialitate").
 */
export function bookingMissing(
  v: { name: string; email: string; phone: string; consent: boolean },
  lang: Lang,
): string[] {
  const c = COPY[lang];
  const missing: string[] = [];
  if (!v.name.trim()) missing.push(c.hintName);
  if (!v.email.trim()) missing.push(c.hintEmail);
  if (!v.phone.trim()) missing.push(c.hintPhone);
  if (!v.consent) missing.push(c.hintConsent);
  return missing;
}

/**
 * booking-create's field refusals ("invalid email", "invalid student_name",
 * "invalid student_phone"), put under their field. Anything else is not about
 * one field and stays a general message.
 */
export function serverFieldError(
  message: string | null | undefined,
  lang: Lang,
): BookingFieldErrors | null {
  const c = COPY[lang];
  switch (message) {
    case "invalid email":
      return { email: c.emailInvalid };
    case "invalid student_name":
      return { name: c.nameLetters };
    case "invalid student_phone":
      return { phone: c.phoneInvalid };
    default:
      return null;
  }
}
