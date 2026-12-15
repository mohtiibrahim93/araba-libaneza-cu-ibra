import { groupEnrolmentError } from "../_shared/group-enrolment.ts";
import { earlyStartGate } from "../_shared/early-start.ts";
import {
  applyPlanChange,
  groupOwnPrice,
  hasPlan,
  planOptions,
} from "../_shared/registration-plan.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { offeredSlot } from "../_shared/booking.ts";
import { closeOtherStripePayments } from "../_shared/stripe-close.ts";
import { buildCorsHeaders } from "../_shared/cors.ts";
import { verifiedRegistrationOwner } from "../_shared/verified-registration-owner.ts";
import { signRegistrationId } from "../_shared/registration-access.ts";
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

const COURSE_TYPES = ["group", "private", "kids"] as const;

serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const {
      courseType,
      email,
      name,
      registrationId,
      booking,
      changePlan,
      earlyStart,
    } = await req.json();

    if (!courseType || !COURSE_TYPES.includes(courseType)) {
      return new Response(JSON.stringify({ error: "Invalid course type" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 400,
      });
    }
    if (!registrationId || typeof registrationId !== "string") {
      return new Response(
        JSON.stringify({ error: "registrationId is required" }),
        {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 400,
        },
      );
    }

    // Validate the registration exists and is not already paid / in flight.
    // This prevents anonymous callers from creating Stripe intents for
    // unrelated registrations or overwriting their payment metadata.
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );
    const { data: regRow, error: regErr } = await supabaseAdmin
      .from("registrations")
      .select(
        "id, created_at, form_type, payment_status, stripe_session_id, stripe_subscription_id, email, quantity, level, cohort_id, format, lead_status, plan",
      )
      .eq("id", registrationId)
      .maybeSingle();

    // Only the registrant (matching email) may create/read a payment intent.
    if (
      regErr ||
      !regRow ||
      !(await verifiedRegistrationOwner(req, regRow, supabaseAdmin.auth))
    ) {
      return new Response(JSON.stringify({ error: "Registration not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const groupError = await groupEnrolmentError(supabaseAdmin, regRow);
    if (groupError)
      return new Response(JSON.stringify({ error: groupError }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    // A "trial" registration paying for a private lesson is the natural
    // conversion path (the free trial is once per person; after that the
    // same lead pays) — allow it instead of hard-matching form_type.
    const compatibleType =
      regRow.form_type === courseType ||
      (regRow.form_type === "trial" && courseType === "private");
    if (!compatibleType) {
      return new Response(JSON.stringify({ error: "Course type mismatch" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    // "free": the owner gave it for free, so there is nothing to charge.
    // A trial's "free" covers the trial only: a later paid lesson is still owed.
    if (
      regRow.payment_status === "paid" ||
      (regRow.payment_status === "free" && regRow.form_type !== "trial")
    ) {
      return new Response(
        JSON.stringify({ error: "Registration already paid" }),
        {
          status: 409,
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
      regRow,
      earlyStart,
    );
    if (earlyStartRefusal)
      return new Response(JSON.stringify(earlyStartRefusal), {
        status: 409,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });

    // Group / kids: the plan lives on the row. The buyer may switch it on
    // /checkout (changePlan, written to the row first). This function charges
    // the pay-in-full plan only; a monthly row belongs to create-subscription,
    // so refuse it and name the plan in force.
    const rowHasPlan = hasPlan(regRow.form_type);
    const plan = rowHasPlan
      ? await applyPlanChange(supabaseAdmin, regRow, changePlan)
      : null;
    // A group with its own monthly price is charged that price.
    const ownPrice = await groupOwnPrice(supabaseAdmin, regRow);
    const planFields = rowHasPlan
      ? { plan, planOptions: planOptions(regRow, ownPrice) }
      : {};
    if (rowHasPlan && plan !== "full") {
      return new Response(
        JSON.stringify({
          error: "This registration is set to the monthly subscription",
          code: "plan_mismatch",
          ...planFields,
        }),
        {
          status: 409,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    // Trust only the quantity persisted on the registration at submission
    // time (server-side, immutable post-insert) — never a client-supplied
    // value, which would let the amount charged be manipulated directly.
    const quantity = Math.max(
      1,
      Math.min(100, Number.parseInt(String(regRow.quantity ?? 1), 10) || 1),
    );
    // Group + kids reaching this function are the PAY-IN-FULL path (monthly
    // subscriptions live in create-subscription): the whole course billed at
    // once with the 15% upfront discount. Private: 15% off from 20 lessons.
    const groupMonths =
      courseType === "group"
        ? groupMonthsFor(regRow.level)
        : courseType === "kids"
          ? KIDS_GROUP_MONTHS
          : 1;
    const discountApplied =
      (courseType === "private" && privateDiscountFor(quantity) > 0) ||
      courseType === "group" ||
      courseType === "kids";

    // Private lessons from the day-and-time picker: the slot rides on the
    // PaymentIntent's metadata (same keys create-checkout-session puts on the
    // hosted session) and stripe-webhook books it on payment_intent.succeeded.
    // Nothing is booked before the payment clears.
    const bookingMeta: Record<string, string> = {};
    if (courseType === "private" && booking && typeof booking === "object") {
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
    const hasBooking = Boolean(bookingMeta.booking_start_at);

    // Audit P0-7: only a time this site would offer. The booking itself is
    // made by the webhook after payment, so this is the check before the card.
    if (
      bookingMeta.booking_start_at &&
      !(await offeredSlot(
        supabaseAdmin,
        bookingMeta.booking_event_type || "paid",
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

    const stripePublishableKey = Deno.env.get("STRIPE_PUBLISHABLE_KEY") || "";
    if (!stripePublishableKey.startsWith("pk_")) {
      throw new Error(
        "Stripe publishable key is invalid. Use a key that starts with pk_test_ or pk_live_.",
      );
    }

    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") || "", {
      apiVersion: "2025-08-27.basil",
    });

    // Unit amount comes from the server-side price table, keyed by the
    // level + format persisted on the registration row — the old fixed
    // Stripe price ID charged every group level the A1 rate. Kids is a
    // flat monthly (no level, physical-only).
    const unitAmount =
      courseType === "group"
        ? groupMonthlyUnitAmount(regRow.level, regRow.format, ownPrice)
        : courseType === "kids"
          ? kidsGroupMonthlyUnitAmount(regRow.format)
          : privateLessonUnitAmount(regRow.format);
    const currency = "ron";

    // The Stripe customer is the registration's own, verified email (audit
    // P1: it was matched by whatever email the browser sent, so one person's
    // payment could land on another person's Stripe customer).
    const customerEmail: string = regRow.email || "";
    // Find or create customer (best-effort)
    let customerId: string | undefined;
    if (customerEmail) {
      const customers = await stripe.customers.list({
        email: customerEmail,
        limit: 1,
      });
      if (customers.data.length > 0) {
        customerId = customers.data[0].id;
      } else {
        const customer = await stripe.customers.create({
          email: customerEmail,
          name: name || undefined,
        });
        customerId = customer.id;
      }
    }

    // Group / kids pay-in-full: whole course (monthly × months) −15%.
    // Private: unit × lesson quantity, −15% from 20 lessons.
    // All from the server price table, so display and charge cannot drift.
    const finalAmount =
      courseType === "group"
        ? groupFullCourseUnitAmount(regRow.level, regRow.format, ownPrice)
        : courseType === "kids"
          ? kidsGroupFullCourseUnitAmount(regRow.format)
          : Math.round(
              unitAmount * quantity * (1 - privateDiscountFor(quantity)),
            );

    // Two flows can open payments on one row (this embedded form, the hosted
    // Checkout page, the subscription form). Close what the others left open
    // before opening a new one (audit A4); if one of them took money, stop.
    if (
      !(await closeOtherStripePayments(stripe, regRow, "pi_").catch((e) => {
        console.warn("could not close the other open payments:", e);
        return false;
      }))
    ) {
      return new Response(
        JSON.stringify({ error: "A payment for this registration is already in progress" }),
        {
          status: 409,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    // If a PaymentIntent already exists for this registration, reuse it when
    // the amount still matches. Otherwise (e.g. price was updated after the
    // stale intent was created, or the customer changed quantity) cancel it
    // and create a fresh one with a distinct idempotency key so Stripe
    // doesn't reject the create with an idempotency-mismatch error.
    let idempotencySuffix = "";
    if (
      regRow.stripe_session_id &&
      regRow.stripe_session_id.startsWith("pi_")
    ) {
      try {
        const existing = await stripe.paymentIntents.retrieve(
          regRow.stripe_session_id,
        );
        // A group payment not finished in time is cancelled when its seat
        // hold runs out (_shared/group-holds.ts). A new attempt needs a new
        // intent; the unsalted key would hand back the cancelled one.
        if (existing?.status === "canceled")
          idempotencySuffix = `_after_${existing.id}`;
        if (
          existing &&
          existing.client_secret &&
          !["succeeded", "canceled"].includes(existing.status)
        ) {
          if (
            !hasBooking &&
            existing.amount === finalAmount &&
            existing.currency === currency
          ) {
            return new Response(
              JSON.stringify({
                clientSecret: existing.client_secret,
                paymentIntentId: existing.id,
                sig: await signRegistrationId(registrationId),
                amount: existing.amount,
                unitAmount,
                quantity,
                discountApplied,
                currency: existing.currency,
                publishableKey: stripePublishableKey,
                ...planFields,
              }),
              {
                headers: { ...corsHeaders, "Content-Type": "application/json" },
                status: 200,
              },
            );
          }
          // Amount drifted — try to update in place (cheapest option, keeps
          // the same client_secret); if the intent is past the updatable
          // state, cancel it and fall through to create a fresh one.
          try {
            const updated = await stripe.paymentIntents.update(existing.id, {
              amount: finalAmount,
              currency,
              metadata: {
                course_type: courseType,
                student_name: name || "",
                registration_id: registrationId,
                quantity: String(
                  courseType === "group" ? groupMonths : quantity,
                ),
                level: regRow.level || "",
                format: regRow.format || "",
                // Every discount is 15% (private from 20 lessons, group/kids
                // paid in full); "10" was left from an older rule (audit A11).
                discount_applied: discountApplied ? "15" : "0",
                // A new pick replaces the old one; "" clears a key in Stripe,
                // so switching weekly off really switches it off.
                ...(hasBooking
                  ? { booking_weekly: "", booking_notes: "", ...bookingMeta }
                  : {}),
              },
            });
            return new Response(
              JSON.stringify({
                clientSecret: updated.client_secret,
                paymentIntentId: updated.id,
                sig: await signRegistrationId(registrationId),
                amount: updated.amount,
                unitAmount,
                quantity,
                discountApplied,
                currency: updated.currency,
                publishableKey: stripePublishableKey,
                ...planFields,
              }),
              {
                headers: { ...corsHeaders, "Content-Type": "application/json" },
                status: 200,
              },
            );
          } catch (updateErr) {
            console.warn(
              "intent update failed, will cancel and recreate:",
              updateErr,
            );
            try {
              await stripe.paymentIntents.cancel(existing.id);
            } catch (cancelErr) {
              console.warn(
                "intent cancel failed, proceeding anyway:",
                cancelErr,
              );
            }
            // Salt the idempotency key so the new create doesn't collide
            // with the previous one.
            idempotencySuffix = `_${Date.now()}`;
          }
        }
      } catch (retrieveErr) {
        console.warn(
          "existing intent retrieve failed, will create new:",
          retrieveErr,
        );
      }
    }

    // Idempotency key ties repeated calls (double-click, retry after a
    // network blip) for the same registration to the same Stripe intent
    // instead of creating orphaned duplicates.
    const intent = await stripe.paymentIntents.create(
      {
        amount: finalAmount,
        currency,
        customer: customerId,
        receipt_email: customerEmail || undefined,
        automatic_payment_methods: { enabled: true },
        metadata: {
          course_type: courseType,
          student_name: name || "",
          registration_id: registrationId || "",
          quantity: String(courseType === "group" ? groupMonths : quantity),
          level: regRow.level || "",
          format: regRow.format || "",
          discount_applied: discountApplied ? "15" : "0",
          ...bookingMeta,
        },
      },
      {
        // The slot is part of the key, so a different pick is a new intent
        // rather than an idempotency mismatch against the old one.
        idempotencyKey: `pi_${registrationId}${idempotencySuffix}${
          hasBooking
            ? `_${bookingMeta.booking_start_at}${bookingMeta.booking_weekly ? "_w" : ""}`
            : ""
        }`,
      },
    );

    // Persist the new intent id — this covers first-time create AND the
    // recreate-after-cancel path above, so a stale id doesn't linger.
    // Never downgrade a row the webhook (or the owner) settled meanwhile
    // (audit A5), as create-subscription already does.
    await supabaseAdmin
      .from("registrations")
      .update({
        stripe_session_id: intent.id,
        payment_status: "pending",
      })
      .eq("id", registrationId)
      .not("payment_status", "in", '("paid","free","refunded")');

    return new Response(
      JSON.stringify({
        clientSecret: intent.client_secret,
        paymentIntentId: intent.id,
        // The status page proves the payment with this signed id; the return
        // link carried no proof, so an embedded card payment never showed as
        // paid and the purchase event never fired (audit P0-4).
        sig: await signRegistrationId(registrationId),
        amount: finalAmount,
        unitAmount,
        quantity,
        discountApplied,
        currency,
        publishableKey: stripePublishableKey,
        ...planFields,
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("create-payment-intent error:", message);
    // The visitor gets a plain message; Stripe's and the server's own text
    // stays in the log (audit P1: raw error text was shown on the page).
    return new Response(JSON.stringify({ error: PUBLIC_PAYMENT_ERROR }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});

const PUBLIC_PAYMENT_ERROR =
  "Plata nu a putut fi pregătită. Încearcă din nou peste un minut sau scrie-ne pe WhatsApp. / The payment could not be prepared. Please try again in a minute or message us on WhatsApp.";
