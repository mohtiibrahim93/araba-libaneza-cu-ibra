import { z } from "zod";

/**
 * Query parameters each page reads, declared on its route's validateSearch.
 *
 * Every value is the string the address carried, or undefined: the pages
 * decide what a value means (clamping a page number, defaulting a plan), as
 * they did when they read URLSearchParams. The router's parseSearch turns
 * "2" into 2 and "true" into true (only when the text round-trips exactly), so
 * numbers and booleans are turned back into that text; a repeated key keeps
 * its first value, as URLSearchParams.get did. A malformed value is dropped,
 * never thrown: a bad link must still render the page.
 *
 * Parameters a page does not declare are kept (passthrough), so tracking
 * parameters survive the pages that rewrite their own query.
 */
const text = z
  .preprocess((v) => {
    const first = Array.isArray(v) ? v[0] : v;
    return typeof first === "number" || typeof first === "boolean"
      ? String(first)
      : first;
  }, z.string().optional())
  .catch(undefined);

function search<K extends string>(...keys: K[]) {
  const schema = z
    .object(
      Object.fromEntries(keys.map((k) => [k, text])) as Record<K, typeof text>,
    )
    .passthrough();
  return (raw: Record<string, unknown>) =>
    schema.parse(raw) as { [P in K]?: string };
}

export const quizSearch = search("level");
export const bookingSearch = search("type", "registration_id", "curs");
export const paymentStatusSearch = search(
  "registration_id",
  "courseType",
  "amount",
  "currency",
  "payment_intent_client_secret",
  "redirect_status",
  "sig",
  "email",
);
export const trialSearch = search("trial_card", "start", "format");
export const blogIndexSearch = search("page");
export const groupLevelSearch = search("mod");
export const coursesSearch = search("varsta", "mod", "tip");
export const checkoutSearch = search(
  "courseType",
  "registrationId",
  "email",
  "name",
  "quantity",
  "plan",
  "fallback",
);
export const trialConfirmedSearch = search(
  "start",
  "format",
  "min",
  "session_id",
);
export const myBookingsSearch = search("token");
export const thankYouSearch = search(
  "session_id",
  "type",
  "amount",
  "currency",
  "registration_id",
);
export const gameSearch = search("view");
export const privateCourseSearch = search("plata");
