// GA4 event helpers. Consent is handled by CookieConsentBanner via Google
// Consent Mode: the gtag bootstrap sets consent "default: denied" and the
// banner flips it to "granted" when the visitor accepts, so we send events unconditionally and
// let Consent Mode gate them. The Meta Pixel (src/lib/metaPixel.ts) loads only
// after consent and gets CompleteRegistration and Purchase next to the GA4 events.

import { safeAnalyticsUrl, URL_PARAMS } from "@/lib/analyticsUrl";
import { trackMeta } from "@/lib/metaPixel";
import { readConsent } from "@/lib/cookieConsent";

export function trackEvent(
  eventName: string,
  params?: Record<string, unknown>,
) {
  if (typeof (window as any).gtag !== "function") return;
  // Google Ads' tag sends the address bar itself with each event; on a page
  // whose path holds a token or record id nothing is sent (audit P0-3).
  const path = window.location.pathname;
  if (safeAnalyticsUrl(path) !== path) return;
  (window as any).gtag("event", eventName, params && withSafeUrls(params));
}

// ---------------------------------------------------------------------------
// Enhanced conversions (Google Ads): the visitor's email and phone, set with
// gtag("set", "user_data", ...) immediately before registration_submit,
// generate_lead, trial_booking_complete and purchase. gtag hashes them before
// they leave the browser.
//
// Only with "Acceptă toate" (ad_user_data granted); otherwise nothing is set.
// Never put them in event parameters, URLs, page_path or the console.
// ---------------------------------------------------------------------------

export interface UserData {
  email?: string | null | undefined;
  phone?: string | null | undefined;
}

/** Trimmed and lowercased; undefined unless it looks like an address. */
export function normalizeEmail(raw?: string | null): string | undefined {
  const e = (raw ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : undefined;
}

/**
 * E.164 (+40712345678) or undefined. Spaces, dashes, dots and brackets are
 * dropped and a leading 00 becomes +; a number without a country code is left
 * out rather than guessed.
 */
export function normalizePhone(raw?: string | null): string | undefined {
  let p = (raw ?? "").replace(/[\s().-]/g, "");
  if (p.startsWith("00")) p = `+${p.slice(2)}`;
  return /^\+[1-9]\d{7,14}$/.test(p) ? p : undefined;
}

export function setUserData(user?: UserData) {
  if (!user || typeof window === "undefined") return;
  if (readConsent() !== "all") return;
  const gtag = (window as any).gtag;
  if (typeof gtag !== "function") return;
  // Same rule as trackEvent: nothing on a page whose path holds a token.
  const path = window.location.pathname;
  if (safeAnalyticsUrl(path) !== path) return;
  const email = normalizeEmail(user.email);
  const phone_number = normalizePhone(user.phone);
  if (!email && !phone_number) return;
  gtag("set", "user_data", {
    ...(email ? { email } : {}),
    ...(phone_number ? { phone_number } : {}),
  });
}

/**
 * The confirmed email of this browser's Supabase session, if any. The trial
 * card step and the group payment both require one, so on the pages they
 * return to it is the visitor's own address. Read locally, no request.
 */
export async function sessionEmail(): Promise<string | undefined> {
  if (readConsent() !== "all") return undefined;
  try {
    const { supabase } = await import("@/integrations/supabase/client");
    const { data } = await supabase.auth.getSession();
    return data.session?.user?.email ?? undefined;
  } catch {
    return undefined;
  }
}

// Every URL-valued parameter goes through safeAnalyticsUrl, so no call site
// can send an email, name or token to Google (audit P0-3).
function withSafeUrls(params: Record<string, unknown>) {
  const out = { ...params };
  for (const key of URL_PARAMS) {
    if (typeof out[key] === "string") out[key] = safeAnalyticsUrl(out[key]);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Conversions
//
// Three events, each fired at exactly one point, none of them a button click:
//
//   generate_lead           a lead form was accepted by the server
//   trial_booking_complete  booking-create returned ok
//   purchase                a payment was confirmed paid
//
// Booking and payment stay separate because a trial can be booked without
// paying. A paid booking legitimately fires both.
//
// These used to be `Lead` and `Purchase` — the Meta Pixel spellings — with
// trackEvent silently mirroring each to its GA4 name. That meant one action
// sent two events, and the mirrors were invisible at the call site. The call
// sites now name the GA4 event directly and nothing is duplicated.
// ---------------------------------------------------------------------------

/**
 * A genuine enquiry reached the database. Call only after the insert or the
 * edge function has succeeded, never on submit.
 */
export function trackGenerateLead(
  source: string,
  params?: Record<string, unknown>,
  user?: UserData,
) {
  setUserData(user);
  trackEvent("generate_lead", {
    method: "website_form",
    content_name: source,
    page_path: window.location.pathname,
    ...params,
  });
  trackMeta("CompleteRegistration", { content_name: source });
}

// ---------------------------------------------------------------------------
// Waiting list and quiz (owner's plan, Dec 2026)
//
// Both are measured on their own because generate_lead lumps every form
// together: a waiting-list sign-up is interest in a course that is not running,
// and a quiz completion is a visitor who now has a recommendation. Neither
// takes personal data — the builders below accept none, so a call site cannot
// pass a name, email or phone even by mistake.
// ---------------------------------------------------------------------------

export interface WaitlistDetails {
  /** The form's context string, e.g. "Grupă copii (6–11 ani)" or "kids_group". */
  context: string;
  /** CEFR level the request is for, when the form knows it. */
  level?: string | null | undefined;
  /** The format chosen or preset on the form. */
  format?: "online" | "fizic" | "" | null | undefined;
  /** Set when the visitor queues for one specific full group. */
  cohortId?: string | null | undefined;
}

/** Which course a waiting-list context is about. */
export function waitlistCourseType(
  context: string,
): "kids" | "teens" | "group" {
  const c = context.toLowerCase();
  if (c.startsWith("kids") || c.includes("copii")) return "kids";
  if (c.includes("adolescen") || c.includes("tineri") || c.includes("teen"))
    return "teens";
  return "group";
}

/** waitlist_signup's parameters: course, lesson type, level, format. */
export function waitlistEventParams({
  context,
  level,
  format,
  cohortId,
}: WaitlistDetails): Record<string, string> {
  const params: Record<string, string> = {
    course_type: waitlistCourseType(context),
    lesson_type: /privat/i.test(context) ? "private" : "group",
    // A full group's queue, or a course or level that has no group yet.
    waitlist_kind: cohortId ? "full_group" : "not_started",
    context: context.slice(0, 100),
  };
  if (level) params["level"] = level.toUpperCase();
  if (format) params["format"] = format;
  return params;
}

/** A waiting-list request reached the database. Call after the insert. */
export function trackWaitlistSignup(details: WaitlistDetails) {
  trackEvent("waitlist_signup", {
    ...waitlistEventParams(details),
    page_path: window.location.pathname,
  });
}

/** The track finder reached its recommendation. Once per completion. */
export function trackQuizComplete(
  trackId: "group" | "private" | "kids",
  level?: string | null,
) {
  trackEvent("quiz_complete", {
    track_id: trackId,
    ...(trackId === "group" && level ? { level } : {}),
  });
}

export interface PurchaseDetails {
  /** Stripe session or payment-intent id — GA4 dedupes repeat sends on this. */
  transactionId: string;
  /** Major units, not bani. */
  value: number;
  currency: string;
  courseType?: string | null;
  /** For enhanced conversions only; never sent as an event parameter. */
  user?: UserData;
}

/**
 * A payment is confirmed settled.
 *
 * Never call this from a checkout button, a redirect parameter or page mount.
 * The two call sites both hold a real confirmation: PaymentStatus polls the
 * server until the registration reads paid, and ThankYou reads Stripe's
 * session.payment_status. `transaction_id` matters beyond reporting — GA4 uses
 * it to discard a duplicate purchase if a user reloads the page.
 */
export function trackPurchase({
  transactionId,
  value,
  currency,
  courseType,
  user,
}: PurchaseDetails) {
  setUserData(user);
  trackEvent("purchase", {
    transaction_id: transactionId,
    value,
    currency: (currency || "RON").toUpperCase(),
    items: [
      {
        item_id: courseType || "course",
        item_name: courseType || "Curs arabă libaneză",
        item_category: "course",
        price: value,
        quantity: 1,
      },
    ],
  });
  // Same transaction id as GA4, so Meta also drops a repeat send.
  trackMeta(
    "Purchase",
    {
      value,
      currency: (currency || "RON").toUpperCase(),
      content_name: courseType || "course",
      content_type: "product",
    },
    transactionId,
  );
}

// ---------------------------------------------------------------------------
// Registration funnel
//
// GA4's enhanced measurement emits an automatic `form_start` on first
// interaction with ANY form on the site — the resource-download boxes, the
// trial booker, the newsletter field — while `Lead` fires only on a completed
// course registration. Comparing the two ("27 form_start, 14 leads") therefore
// compares two different populations, and any drop-off read from it is an
// artefact rather than a measurement.
//
// These events cover one form, name the step, and say which field rejected the
// submission, so the funnel can be read as a funnel.
// ---------------------------------------------------------------------------

export type RegistrationFormType = "group" | "private" | "kids";

/** First real interaction with the registration form, once per mount. */
export function trackRegistrationStart(
  formType: RegistrationFormType | "unknown",
) {
  trackEvent("registration_start", { form_type: formType });
}

/** A required choice was made — course type, format, level, cohort. */
export function trackRegistrationStep(
  step: "course_type" | "format" | "level" | "cohort" | "quantity",
  formType: RegistrationFormType | "unknown",
  value?: string | number | null,
) {
  trackEvent("registration_step", {
    step,
    form_type: formType,
    value: value ?? undefined,
  });
}

/**
 * Submit was pressed and rejected. `field` is the point of the event: without
 * it we know people fail, not what they fail on.
 */
export function trackRegistrationValidationFailed(
  field:
    | "name"
    | "cohort"
    | "course_type"
    | "format"
    | "level"
    | "center"
    | "gdpr"
    | "phone"
    | "email",
  formType: RegistrationFormType | "unknown",
) {
  trackEvent("registration_validation_failed", { field, form_type: formType });
}

/** Submit passed validation and the insert was attempted. */
export function trackRegistrationSubmit(
  formType: RegistrationFormType,
  user?: UserData,
) {
  setUserData(user);
  trackEvent("registration_submit", { form_type: formType });
}

/**
 * Stripe checkout was opened. Not a conversion — it says nothing about whether
 * the payment settled; `purchase` does that.
 *
 * This used to send GA4's `begin_checkout` and Meta's `InitiateCheckout` for
 * the same action, the third instance of the duplicate-spelling pattern that
 * also affected Lead/generate_lead and Purchase/purchase. Only the GA4 name
 * remains.
 */
export function trackCheckoutStart(courseType: "group" | "private" | "kids") {
  trackEvent("begin_checkout", { course_type: courseType });
  // Google Ads conversion action "Begin checkout" (AW-18482373882, linked to
  // the site's Google tag). Ads generated this event name and counts only it,
  // so it is sent alongside the GA4 event rather than instead of it.
  trackEvent("ads_conversion_Begin_checkout_1", { course_type: courseType });
}

let trackingInitialized = false;

/**
 * Track high-intent contact clicks across the entire site and confirmed
 * bookings at the successful booking-create response boundary.
 */
export function initContactClickTracking() {
  if (trackingInitialized || typeof document === "undefined") return;
  trackingInitialized = true;

  // A booking event must only fire after the backend confirms the reservation.
  // Intercepting this single endpoint avoids false positives from button clicks
  // and covers every scheduler entry point without duplicating component logic.
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (
    ...args: Parameters<typeof fetch>
  ): Promise<Response> => {
    const [input, init] = args;
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const isBookingCreate = url.includes("/functions/v1/booking-create");
    let bookingType: string | undefined;
    // For user_data only; never put into an event parameter.
    let bookingUser: UserData | undefined;

    if (isBookingCreate) {
      try {
        const rawBody =
          typeof init?.body === "string"
            ? init.body
            : input instanceof Request
              ? await input.clone().text()
              : "";
        const body = rawBody ? JSON.parse(rawBody) : undefined;
        bookingType = body?.event_type;
        // Field names as NativeScheduler sends them to booking-create.
        bookingUser = {
          email:
            typeof body?.student_email === "string" ? body.student_email : null,
          phone:
            typeof body?.student_phone === "string" ? body.student_phone : null,
        };
      } catch {
        bookingType = undefined;
        bookingUser = undefined;
      }
    }

    const response = await originalFetch(...args);

    if (isBookingCreate && response.ok) {
      void response
        .clone()
        .json()
        .then((payload) => {
          if (!payload?.ok) return;
          if (bookingType === "trial") setUserData(bookingUser);
          trackEvent(
            bookingType === "trial"
              ? "trial_booking_complete"
              : "paid_booking_complete",
            {
              booking_type: bookingType || "unknown",
              booking_format: payload?.format,
              page_path: window.location.pathname,
            },
          );
        })
        .catch(() => undefined);
    }

    return response;
  };

  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    // The admin's own WhatsApp, phone and email links (a quick message to a
    // waiting-list request, a call to a student) are not visitors contacting
    // the school, and counting them would inflate those conversions.
    if (/^\/admin(\/|$)/.test(window.location.pathname)) return;
    const anchor = event.target.closest<HTMLAnchorElement>("a[href]");
    if (!anchor) return;

    const href = anchor.href;
    const common = {
      link_url: href,
      link_text: anchor.textContent?.trim().slice(0, 100) || undefined,
      page_path: window.location.pathname,
    };

    if (/^(https?:\/\/)?(wa\.me|api\.whatsapp\.com)\//i.test(href)) {
      trackEvent("whatsapp_click", common);
    } else if (href.startsWith("tel:")) {
      trackEvent("phone_click", common);
    } else if (href.startsWith("mailto:")) {
      trackEvent("email_click", common);
    } else {
      // Internal CTAs toward the commercial funnel. Path-based so every
      // entry point counts without touching each component.
      const path = anchor.getAttribute("href") || "";
      if (/^\/(trial|inscriere|checkout|booking)(\/|$|\?)/.test(path)) {
        trackEvent("cta_click", {
          ...common,
          cta_target: path.split(/[?#]/)[0],
        });
      }
    }
  });
}
