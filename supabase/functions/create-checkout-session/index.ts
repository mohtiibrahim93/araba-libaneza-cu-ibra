import { groupEnrolmentError } from "../_shared/group-enrolment.ts";
import { earlyStartGate } from "../_shared/early-start.ts";
import {
  applyPlanChange,
  groupOwnPrice,
  hasPlan,
  planOptions,
} from "../_shared/registration-plan.ts";
// Hosted Stripe Checkout fallback. When js.stripe.com is blocked in the
// visitor's browser (Brave Shields, adblockers, DNS filters, corporate Wi-Fi,
// etc.), the embedded Elements flow on /checkout can't load. This function
// creates a Stripe-hosted Checkout Session and returns its `url`; the client
// redirects to checkout.stripe.com, which is a first-party navigation and
// bypasses tracker/script blockers.
//
// Pricing is derived server-side from the registration row (level, cohort_id, format,
// quantity) — never from client input — so the amount charged matches the
// embedded flow exactly.

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { offeredSlot } from "../_shared/booking.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { closeOtherStripePayments } from "../_shared/stripe-close.ts";
import { buildCorsHeaders, resolveReturnOrigin } from "../_shared/cors.ts";
import { signRegistrationId } from "../_shared/registration-access.ts";
import { verifiedRegistrationOwner } from "../_shared/verified-registration-owner.ts";
import {
  groupFullCourseUnitAmount,
  groupMonthlyUnitAmount,
  groupMonthsFor,
  kidsGroupFullCourseUnitAmount,
  kidsGroupMonthlyUnitAmount,
  KIDS_GROUP_MONTHS,
  privateDiscountFor,
  privateLessonUnitAmount,
} from "../_shared/prices.ts";
import {
  billingMetadata,
  groupBillingTiming,
} from "../_shared/group-billing-timing.ts";
import { trialCardPageText } from "../_shared/trial-card.ts";

/** Short, stable hash of the booking details, for the idempotency key. */
function metaHash(meta: Record<string, string>): string {
  const text = JSON.stringify(
    Object.keys(meta).sort().map((k) => [k, meta[k]]),
  );
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // `plan` from older clients is ignored: the plan is read from the row.
    const { registrationId, changePlan, quote, setup, booking, earlyStart } =
      await req.json();
    if (!registrationId || typeof registrationId !== "string") {
      return new Response(
        JSON.stringify({ error: "registrationId is required" }),
        {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 400,
        },
      );
    }
    if (!/^[0-9a-f-]{36}$/i.test(registrationId)) {
      return new Response(JSON.stringify({ error: "Invalid registrationId" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 400,
      });
    }

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );
    const { data: reg } = await supabaseAdmin
      .from("registrations")
      .select(
        "id, created_at, form_type, payment_status, email, name, quantity, level, cohort_id, format, stripe_session_id, stripe_subscription_id, lead_status, plan, language",
      )
      .eq("id", registrationId)
      .maybeSingle();

    if (!reg) {
      return new Response(JSON.stringify({ error: "Registration not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (!(await verifiedRegistrationOwner(req, reg, supabaseAdmin.auth))) {
      return new Response(
        JSON.stringify({
          error: "Sign in with your verified registration email to continue",
        }),
        {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }
    const groupError = await groupEnrolmentError(supabaseAdmin, reg);
    if (groupError)
      return new Response(JSON.stringify({ error: groupError }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    // "free": the owner gave it for free, so there is nothing to charge.
    // A trial's "free" covers the trial only: saving its card or paying a
    // later lesson must still work.
    if (
      reg.payment_status === "paid" ||
      (reg.payment_status === "free" && reg.form_type !== "trial")
    ) {
      return new Response(
        JSON.stringify({ error: "Registration already paid" }),
        {
          status: 409,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    // Group / kids plan: read from the row. The buyer may switch it on
    // /checkout (changePlan), which is written to the row before pricing.
    // `quote: true` only reports the plan and both amounts, creating nothing,
    // so the hosted-fallback screen can offer the choice before redirecting.
    const plan = hasPlan(reg.form_type)
      ? await applyPlanChange(supabaseAdmin, reg, changePlan)
      : null;
    // A group with its own monthly price is charged that price.
    const ownPrice = await groupOwnPrice(supabaseAdmin, reg);
    if (quote === true) {
      return new Response(
        JSON.stringify({
          plan,
          planOptions: plan ? planOptions(reg, ownPrice) : null,
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }
    // A group that starts inside the 14-day withdrawal period is joined only
    // on the student's own request for the lessons to start in that time (the
    // box at checkout), so lessons held are paid if they withdraw (owner,
    // 17 Nov 2026; _shared/early-start.ts).
    const earlyStartRefusal = await earlyStartGate(
      supabaseAdmin,
      reg,
      earlyStart,
    );
    if (earlyStartRefusal)
      return new Response(JSON.stringify(earlyStartRefusal), {
        status: 409,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });

    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") || "", {
      apiVersion: "2025-08-27.basil",
    });

    // Allowlisted origins only — a forged Origin header must not be able to
    // bounce the customer to an arbitrary site after paying.
    const origin = resolveReturnOrigin(req);
    // NB: /payment-status reads `registration_id` (snake_case) — it polls the
    // DB with it; the camelCase param would leave the page "pending" forever.
    const regSig = await signRegistrationId(registrationId);
    const successUrl = `${origin}/payment-status?registration_id=${encodeURIComponent(registrationId)}&sig=${regSig}&courseType=${encodeURIComponent(reg.form_type ?? "group")}&session_id={CHECKOUT_SESSION_ID}`;
    // plan + quantity ride along so the page comes back as it was; the row
    // (reg.plan) stays the authority for what is charged.
    const cancelUrl = `${origin}/checkout?courseType=${encodeURIComponent(reg.form_type ?? "group")}&registrationId=${encodeURIComponent(registrationId)}${plan ? `&plan=${plan}` : ""}&quantity=${encodeURIComponent(String(reg.quantity ?? 1))}&fallback=1`;

    // The slot (trial) or first lesson (private) rides along in the session
    // metadata and is booked by the webhook once Stripe confirms. Metadata
    // rather than a table: Stripe allows 50 keys of 500 characters, and the
    // name, email and phone are already on the registration row, so only the
    // slot itself has to travel. Notes are truncated to fit — they are a
    // nice-to-have, and the booking must not fail because someone wrote an
    // essay.
    const bookingMeta: Record<string, string> = {};
    if (booking && typeof booking === "object") {
      const put = (k: string, v: unknown, max = 450) => {
        if (typeof v === "string" && v.trim())
          bookingMeta[k] = v.trim().slice(0, max);
      };
      put("booking_start_at", booking.start_at, 40);
      put("booking_event_type", booking.event_type, 40);
      put("booking_format", booking.format, 40);
      put("booking_language", booking.language, 8);
      put("booking_notes", booking.notes);
      if (booking.weekly === true) bookingMeta.booking_weekly = "1";
    }

    // Stripe's pages in the visitor's language (owner, 29 Nov 2026): the
    // booking's language when one rides along, else the sign-up's.
    const locale: "ro" | "en" =
      (bookingMeta.booking_language || reg.language) === "en" ? "en" : "ro";

    // Audit P0-7: only a time this site would offer. The booking itself is
    // made by the webhook after payment, so this is the check before the card.
    if (
      bookingMeta.booking_start_at &&
      !(await offeredSlot(
        supabaseAdmin,
        bookingMeta.booking_event_type || "trial",
        bookingMeta.booking_format || "online",
        bookingMeta.booking_start_at,
      ))
    ) {
      return new Response(
        JSON.stringify({
          error: "Ora aleasă nu mai este disponibilă. Alege altă oră.",
          code: "invalid_slot",
        }),
        {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 409,
        },
      );
    }

    // A trial lead paying here converts to a private lesson (their freebie
    // is spent) — price it as private instead of failing on the raw type.
    const courseType = (
      reg.form_type === "trial" ? "private" : reg.form_type
    ) as "group" | "private" | "kids";
    // A group's Stripe page closes when its seat hold does (owner, 2 Nov
    // 2026: 2 hours), so nobody pays on a page whose seat was released.
    // Stripe accepts 30 minutes to 24 hours from now. The deadline is part of
    // the idempotency key, so a new hold opens a new page.
    let groupExpiresAt: number | undefined;
    if (courseType === "group") {
      const { data: held } = await supabaseAdmin
        .from("registrations")
        .select("seat_hold_until")
        .eq("id", registrationId)
        .maybeSingle();
      const until = held?.seat_hold_until
        ? Date.parse(held.seat_hold_until)
        : Number.NaN;
      if (Number.isFinite(until))
        groupExpiresAt = Math.ceil(
          Math.max(until, Date.now() + 31 * 60_000) / 1000,
        );
    }
    const expiryFields = groupExpiresAt ? { expires_at: groupExpiresAt } : {};
    const expiryKey = groupExpiresAt ? `_x${groupExpiresAt}` : "";

    // The plan comes from the row (applied above), never from the request.
    const isSubscription = hasPlan(courseType) && plan === "monthly";
    const expectedMode: Stripe.Checkout.SessionCreateParams.Mode =
      setup === true ? "setup" : isSubscription ? "subscription" : "payment";

    // Best-effort reuse: if we already created a session and it's still open,
    // return its URL instead of stacking duplicates.
    // Not when a slot comes with the request: the open session carries the slot
    // picked last time, and reusing it would book that one instead.
    // Only when it is the same kind of session: an open monthly-subscription
    // session must not be handed back to someone who now pays in full (or the
    // other way round). A mismatched open session is expired so it can no
    // longer be paid, and the new one gets its own idempotency key.
    let replacedSuffix = "";
    if (
      !bookingMeta.booking_start_at &&
      reg.stripe_session_id &&
      reg.stripe_session_id.startsWith("cs_")
    ) {
      try {
        const prior = await stripe.checkout.sessions.retrieve(
          reg.stripe_session_id,
        );
        if (prior.status === "open" && prior.url) {
          if (prior.mode === expectedMode) {
            return new Response(
              JSON.stringify({ url: prior.url, sessionId: prior.id, plan }),
              {
                headers: { ...corsHeaders, "Content-Type": "application/json" },
                status: 200,
              },
            );
          }
          try {
            await stripe.checkout.sessions.expire(prior.id);
          } catch (expireErr) {
            console.warn("could not expire mismatched session:", expireErr);
          }
          replacedSuffix = `_r${prior.id.slice(-12)}`;
        }
      } catch (_e) {
        // fall through to create a new one
      }
    }

    // Two flows can open payments on one row (this hosted page, the embedded
    // card form, the subscription form). Close what the others left open
    // before opening a new one (audit A4); if one of them took money, stop.
    if (
      !(await closeOtherStripePayments(stripe, reg, "cs_").catch((e) => {
        console.warn("could not close the other open payments:", e);
        return false;
      }))
    ) {
      return new Response(
        JSON.stringify({ error: "A payment for this registration is already in progress" }),
        {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 409,
        },
      );
    }

    const quantity = Math.max(
      1,
      Math.min(100, Number.parseInt(String(reg.quantity ?? 1), 10) || 1),
    );
    const currency = "ron";

    // Find or create customer (best effort, keeps receipts consistent).
    let customerId: string | undefined;
    if (reg.email) {
      const customers = await stripe.customers.list({
        email: reg.email,
        limit: 1,
      });
      customerId =
        customers.data[0]?.id ??
        (
          await stripe.customers.create({
            email: reg.email,
            name: reg.name || undefined,
          })
        ).id;
    }

    // Free trial: a 0-lei SETUP-mode session that saves the card without
    // charging anything. The visitor "checks out" (commitment against
    // no-shows) and the card sits on the Stripe customer for the first real
    // payment later. Nothing is ever charged without a new authorization.
    // Only on explicit setup:true — a trial lead can also come here to PAY
    // (converting to a private lesson after their freebie), which must not
    // be silently downgraded to a 0-lei setup.
    if (setup === true) {
      // One free trial per person, checked here rather than only in
      // booking-create. That check runs on the webhook, which fires *after*
      // the card is saved — so a second attempt used to get all the way
      // through Stripe, save a card, and then have the booking refused, with
      // nothing to show for it. Asking first costs one query.
      if (bookingMeta.booking_event_type === "trial" && reg.email) {
        // trial_already_used holds the owner's rule (an excused or early
        // cancellation does not use the trial; a lost one does).
        const { data: usedBy } = await supabaseAdmin.rpc("trial_already_used", {
          p_email: String(reg.email),
        });
        if (usedBy) {
          return new Response(
            JSON.stringify({
              error: "Proba gratuită a fost deja folosită pentru acest email.",
              code: "trial_used",
            }),
            {
              headers: { ...corsHeaders, "Content-Type": "application/json" },
              status: 409,
            },
          );
        }
      }

      // The trial booking rides along in the session metadata and is created by
      // the webhook once the card is actually saved. Nothing is booked before
      // that: a free slot that nobody turns up to costs a real lesson, and five
      // of the first six trials ever booked left no card at all. (bookingMeta
      // is built above, shared with the private-lesson payment.)
      // Back from Stripe to a confirmation screen of its own (owner's request,
      // 27 October 2026), in the visitor's language, showing what was booked.
      // The values only fill in the text there; the booking is still made by
      // the webhook once the card is saved.
      const { data: trialType } = await supabaseAdmin
        .from("booking_event_types")
        .select("duration_min")
        .eq("slug", bookingMeta.booking_event_type || "trial")
        .maybeSingle();
      const confirmed = new URLSearchParams();
      if (bookingMeta.booking_start_at)
        confirmed.set("start", bookingMeta.booking_start_at);
      if (bookingMeta.booking_format)
        confirmed.set("format", bookingMeta.booking_format);
      if (trialType?.duration_min)
        confirmed.set("min", String(trialType.duration_min));
      const confirmedPath =
        bookingMeta.booking_language === "en"
          ? "/en/trial-confirmed"
          : "/proba-confirmata";
      // What is being booked, shown on Stripe's card page: the trial, its day
      // and time, 0 lei, and when the card could be charged (/trial's words).
      const isTrial = (bookingMeta.booking_event_type || "trial") === "trial";
      const summary =
        isTrial && bookingMeta.booking_start_at
          ? trialCardPageText(bookingMeta.booking_start_at, locale)
          : null;
      const session = await stripe.checkout.sessions.create(
        {
          mode: "setup",
          locale,
          ...(summary ? { custom_text: { submit: { message: summary } } } : {}),
          customer: customerId,
          currency: "ron",
          // session_id lets the page check that the booking was really made.
          success_url: `${origin}${confirmedPath}?${confirmed}&session_id={CHECKOUT_SESSION_ID}`,
          // Back to the trial page in the visitor's language, which offers
          // the same time and format again (src/pages/Trial.tsx).
          cancel_url: `${origin}${bookingMeta.booking_language === "en" ? "/en/trial" : "/trial"}?${new URLSearchParams({ trial_card: "canceled", ...(bookingMeta.booking_start_at ? { start: bookingMeta.booking_start_at } : {}), ...(bookingMeta.booking_format ? { format: bookingMeta.booking_format } : {}) })}`,
          metadata: {
            registration_id: registrationId,
            course_type: "trial",
            ...bookingMeta,
          },
        },
        {
          // The booking details are part of the key: the same registration
          // can come back within the hour with another slot or format (the
          // trial row is reused across visits), and Stripe rejects a reused
          // key whose parameters differ.
          idempotencyKey: `cos_setup_${registrationId}_${Math.floor(Date.now() / 3_600_000)}_${metaHash(bookingMeta)}${replacedSuffix}`,
        },
      );
      // Trace only — a setup session is not a payment, so payment_status is
      // left alone here (the webhook marks card_saved on completion).
      await supabaseAdmin
        .from("registrations")
        .update({ stripe_session_id: session.id })
        .eq("id", registrationId);
      return new Response(
        JSON.stringify({ url: session.url, sessionId: session.id }),
        {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 200,
        },
      );
    }

    let session: Stripe.Checkout.Session;

    if (isSubscription) {
      const monthly =
        courseType === "kids"
          ? kidsGroupMonthlyUnitAmount(reg.format)
          : groupMonthlyUnitAmount(reg.level, reg.format, ownPrice);
      // No volume discount on the monthly plan: the only group discount is for
      // paying the whole course upfront (create-payment-intent).
      const unitAmount = monthly;
      const monthsTotal =
        courseType === "kids" ? KIDS_GROUP_MONTHS : groupMonthsFor(reg.level);
      const productName =
        courseType === "kids"
          ? "Grupa de copii Arabă Libaneză — abonament lunar"
          : `Curs de grup Arabă Libaneză${reg.level ? ` — nivel ${reg.level}` : ""} — abonament lunar`;

      // Charges that follow the course (owner, 29 Nov 2026), as
      // create-subscription does: the months paid now (from month 1, the
      // months missed by a late joiner included: owner, 2 Dec 2026) are a
      // one-time line, the monthly charges start at trial_end (at least 48
      // hours away, which Checkout requires), and the webhook ends the
      // subscription at the cancel_at carried in the metadata. No start
      // date: billed from now.
      let startDate: string | null = null;
      if (reg.cohort_id) {
        const { data: cohortRow, error: cohortErr } = await supabaseAdmin
          .from("group_cohorts")
          .select("start_date")
          .eq("id", reg.cohort_id)
          .maybeSingle();
        if (cohortErr) throw new Error("Could not read the group's start date");
        startDate = cohortRow?.start_date ?? null;
      }
      // One moment for the dates and the idempotency key's hour: two
      // requests in the same hour share a key, so they must send the same
      // dates (group-billing-timing.ts works them out from that hour).
      const nowMs = Date.now();
      const timing = groupBillingTiming({
        startDate,
        monthsTotal,
        now: new Date(nowMs),
      });
      if (!timing.ok && timing.reason === "course_over") {
        return new Response(
          JSON.stringify({ error: COURSE_OVER_ERROR, code: "course_over" }),
          {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
            status: 409,
          },
        );
      }
      const planned = timing.ok ? timing.timing : null;

      session = await stripe.checkout.sessions.create(
        {
          mode: "subscription",
          locale,
          ...expiryFields,
          customer: customerId,
          customer_email: customerId ? undefined : reg.email || undefined,
          success_url: successUrl,
          cancel_url: cancelUrl,
          line_items: [
            {
              quantity,
              price_data: {
                currency,
                product_data: { name: productName },
                unit_amount: unitAmount,
                recurring: { interval: "month" },
              },
            },
            ...(planned
              ? [
                  {
                    quantity: quantity * planned.monthsAtSignup,
                    price_data: {
                      currency,
                      product_data: {
                        name:
                          locale === "en"
                            ? `${productName} — paid at sign-up (${planned.monthsAtSignup > 1 ? `months 1–${planned.monthsAtSignup}` : "month 1"})`
                            : `${productName} — plata la înscriere (${planned.monthsAtSignup > 1 ? `lunile 1–${planned.monthsAtSignup}` : "luna 1"})`,
                      },
                      unit_amount: unitAmount,
                    },
                  },
                ]
              : []),
          ],
          subscription_data: {
            description:
              courseType === "kids"
                ? "Grupa de copii Arabă Libaneză — abonament lunar"
                : "Curs de grup Arabă Libaneză — abonament lunar",
            ...(planned ? { trial_end: planned.trialEnd } : {}),
            metadata: {
              registration_id: registrationId,
              course_type: courseType,
              level: reg.level || "",
              format: reg.format || "",
              months_total: String(monthsTotal),
              quantity: String(quantity),
              ...(planned ? billingMetadata(planned) : {}),
            },
          },
          metadata: {
            registration_id: registrationId,
            course_type: courseType,
            months_total: String(monthsTotal),
          },
        },
        // Hour-bucketed: a double-click reuses one session, but a retry after
        // the previous session expired (24 h) isn't pinned by Stripe's
        // idempotency layer to the dead session forever. "_course": the
        // course-start sessions never share a key with an earlier kind.
        {
          idempotencyKey: `cos_sub_${registrationId}_${Math.floor(nowMs / 3_600_000)}${replacedSuffix}${expiryKey}${planned ? `_course${planned.monthsAtSignup}` : ""}`,
        },
      );
    } else {
      const isPrivate = courseType === "private";
      const finalAmount =
        courseType === "group"
          ? groupFullCourseUnitAmount(reg.level, reg.format, ownPrice)
          : courseType === "kids"
            ? kidsGroupFullCourseUnitAmount(reg.format)
            : Math.round(
                privateLessonUnitAmount(reg.format) *
                  quantity *
                  (1 - privateDiscountFor(quantity)),
              );
      const productName = isPrivate
        ? "Lecții private Arabă Libaneză"
        : courseType === "kids"
          ? "Grupa de copii Arabă Libaneză — curs plătit integral"
          : `Curs de grup Arabă Libaneză${reg.level ? ` — nivel ${reg.level}` : ""} — curs plătit integral`;

      session = await stripe.checkout.sessions.create(
        {
          mode: "payment",
          locale,
          ...expiryFields,
          customer: customerId,
          customer_email: customerId ? undefined : reg.email || undefined,
          success_url: successUrl,
          // A private purchase that started from the day-and-time picker goes
          // back there: nothing was booked, and the embedded /checkout page has
          // no slot to show.
          cancel_url:
            isPrivate && bookingMeta.booking_start_at
              ? `${origin}/cursuri/private?plata=anulata#register`
              : cancelUrl,
          line_items: [
            {
              quantity: isPrivate ? quantity : 1,
              price_data: {
                currency,
                product_data: { name: productName },
                unit_amount: isPrivate
                  ? Math.round(finalAmount / quantity)
                  : finalAmount,
              },
            },
          ],
          payment_intent_data: {
            metadata: {
              registration_id: registrationId,
              course_type: courseType,
              level: reg.level || "",
              format: reg.format || "",
              quantity: String(quantity),
            },
          },
          metadata: {
            registration_id: registrationId,
            course_type: courseType,
            // Private lessons: the day and time picked before paying. The
            // webhook books them once the payment clears — nothing is booked
            // for someone who leaves on Stripe's page.
            ...(isPrivate
              ? { ...bookingMeta, quantity: String(quantity) }
              : {}),
          },
        },
        // Hour-bucketed for the same reason as the subscription branch above.
        // The slot is part of the key, so picking another time in the same hour
        // opens a new session instead of Stripe replaying the old one.
        {
          idempotencyKey: `cos_pay_${registrationId}_${Math.floor(Date.now() / 3_600_000)}${replacedSuffix}${expiryKey}${
            isPrivate && bookingMeta.booking_start_at
              ? `_${bookingMeta.booking_start_at}${bookingMeta.booking_weekly ? "_w" : ""}`
              : ""
          }`,
        },
      );
    }

    // Persist the session id so /payment-status and repeated calls can find
    // it. The webhook already marks the registration paid on
    // checkout.session.completed by matching registration_id metadata.
    // Never downgrade a row the webhook (or the owner) settled meanwhile
    // (audit A5), as create-subscription already does.
    await supabaseAdmin
      .from("registrations")
      .update({
        stripe_session_id: session.id,
        payment_status: "pending",
      })
      .eq("id", registrationId)
      .not("payment_status", "in", '("paid","free","refunded")');

    return new Response(
      JSON.stringify({ url: session.url, sessionId: session.id }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("create-checkout-session error:", message);
    // The visitor gets a plain message; Stripe's and the server's own text
    // stays in the log (audit P1: raw error text was shown on the page).
    return new Response(JSON.stringify({ error: PUBLIC_PAYMENT_ERROR }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});

const COURSE_OVER_ERROR =
  "Cursul acestei grupe s-a încheiat, așa că nu mai e nimic de plătit. Scrie-ne pe WhatsApp și îți găsim o grupă nouă. / This group's course has ended, so there is nothing left to pay. Message us on WhatsApp and we will find you a new group.";

const PUBLIC_PAYMENT_ERROR =
  "Plata nu a putut fi pregătită. Încearcă din nou peste un minut sau scrie-ne pe WhatsApp. / The payment could not be prepared. Please try again in a minute or message us on WhatsApp.";
