import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { Stripe, stripeClient } from "../_shared/stripe.ts";
import { flagOverCapacity } from "../_shared/group-holds.ts";
import { recordOnlineGroupMonths } from "../_shared/group-online-months.ts";
import { GROUP_MONTH_PURPOSE } from "../_shared/month-payment.ts";
import {
  CATCH_UP_KIND,
  CATCH_UP_PURPOSE,
  recordCatchUpPayment,
} from "../_shared/catch-up-fee.ts";
import { isLiveSubscription } from "../_shared/subscription-status.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { buildCorsHeaders } from "../_shared/cors.ts";
import { sendTemplateEmail } from "../_shared/managed-email.ts";
import { privateLessonStarts } from "../_shared/private-series.ts";
import { mergeChargeRefund } from "../_shared/refund-ledger.ts";
import { ADMIN_RECIPIENT } from "../_shared/admin-recipient.ts";

// Where the owner reads their mail. Same address notify-registration uses.
/** Money that already settled; a late failure/expiry event must never overwrite it. */
// free (given by the owner) and card_saved (a trial's saved card) are not
// money in flight either: an expired or declined event must not downgrade them.
const SETTLED_PAYMENT_STATES = '("paid","refunded","free","card_saved")';

type PaidRegistration = {
  id: string;
  email: string | null;
  name: string;
  phone: string | null;
  language: string | null;
};

/**
 * Books the lesson(s) of a paid private purchase from the slot carried in the
 * Stripe metadata — a Checkout Session's (hosted) or a PaymentIntent's
 * (embedded). One implementation for both events. It cannot double-book when
 * both arrive or an event is redelivered: booking-create refuses a slot that
 * is taken and refuses more lessons than the package, and a refusal caused by
 * this registration's own existing booking is not treated as a failure.
 */
async function bookPrivateLessons(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  updated: PaidRegistration,
  meta: Record<string, string>,
): Promise<void> {
  const starts = privateLessonStarts({
    booking_start_at: meta.booking_start_at,
    booking_weekly: meta.booking_weekly,
    quantity: meta.quantity,
  });
  if (starts.length === 0) return;
  const format = meta.booking_format || "online";
  const language = meta.booking_language || updated.language || "ro";
  const seriesNote =
    starts.length > 1
      ? `Serie săptămânală: ${starts.length} lecții, aceeași zi și oră.`
      : null;
  // All at once rather than one after another: a 20-lesson series booked
  // in sequence could outlast Stripe's wait for this response, and a
  // redelivered event is skipped by the log above — the late weeks
  // would silently never be booked.
  const bookOne = async (
    startAt: string,
    i: number,
  ): Promise<string | null> => {
    const res = await fetch(
      `${Deno.env.get("SUPABASE_URL")}/functions/v1/booking-create`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
        },
        body: JSON.stringify({
          registration_id: updated.id,
          event_type: meta.booking_event_type || "paid",
          start_at: startAt,
          format,
          student_name: updated.name,
          student_email: updated.email,
          student_phone: updated.phone || undefined,
          notes:
            [seriesNote, meta.booking_notes].filter(Boolean).join(" ") ||
            undefined,
          language,
          gdpr_consent: true,
          // One confirmation for the purchase, not one per week.
          quiet: i > 0,
        }),
      },
    ).catch((e) => {
      console.error(
        `Registration ${updated.id}: booking-create call failed`,
        e,
      );
      return null;
    });
    if (res && res.ok) return null;
    const detail = res
      ? `${res.status} ${await res.text().catch(() => "")}`.slice(0, 200)
      : "booking-create could not be reached";
    // A redelivered event (or the other of the two payment events) finds its
    // own booking already there; that is not a failure worth an alarm.
    if (
      res?.status === 409 &&
      (detail.includes("conflict") || detail.includes("lessons_used_up"))
    ) {
      const { data: own } = await supabase
        .from("bookings")
        .select("id")
        .eq("registration_id", updated.id)
        .eq("start_at", new Date(startAt).toISOString())
        .eq("status", "confirmed")
        .maybeSingle();
      if (own) return null;
    }
    return `${startAt} — ${detail}`;
  };
  const failed = (
    await Promise.all(starts.map((iso, i) => bookOne(iso, i)))
  ).filter((f): f is string => f !== null);
  if (failed.length > 0) {
    // Paid, told it is confirmed, and one or more lessons are not in the
    // calendar. Never throw (Stripe would redo the payment update);
    // tell the owner, with what is needed to book them by hand.
    console.error(
      `Registration ${updated.id}: ${failed.length} private lesson(s) not booked`,
    );
    await sendTemplateEmail("admin-trial-booking-failed", ADMIN_RECIPIENT, {
      templateData: {
        kind: "private",
        name: updated.name,
        email: updated.email,
        phone: updated.phone,
        startAt: failed.map((f) => f.split(" — ")[0]).join(", "),
        format,
        registrationId: updated.id,
        reason: failed.join(" | ").slice(0, 900),
      },
      idempotencyKey: `private-booking-failed-${updated.id}`,
    }).catch((e) =>
      console.error(
        `Registration ${updated.id}: could not send the failure alert`,
        e,
      ),
    );
  }
}

/** Audit action: a sign-up's money came in on a subscription it does not point at. */
const SECOND_SUBSCRIPTION_PAID = "second_subscription_paid";

/**
 * A paid subscription that no sign-up holds, recorded on the sign-up its
 * metadata names. A sign-up with no subscription saved takes this one; a
 * sign-up that points at another subscription keeps pointing at it (its own
 * charges follow that one), is marked paid (the money arrived) and an audit
 * entry tells the owner a second subscription was paid, to refund or cancel
 * one of them. Returns the rows marked paid and whether it was the second
 * case. Failures are thrown: this is the only record of the money.
 */
async function paySubscriptionOwner(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  input: {
    registrationId: string;
    subId: string;
    paidPatch: Record<string, unknown>;
    /** Written only when the sign-up takes this subscription as its own. */
    linkPatch: Record<string, unknown>;
    alert: Record<string, unknown>;
  },
): Promise<{
  rows: Array<{ id: string; form_type: string | null }>;
  elsewhere: boolean;
}> {
  const { data: reg, error: regErr } = await supabase
    .from("registrations")
    .select("id, stripe_subscription_id")
    .eq("id", input.registrationId)
    .maybeSingle();
  if (regErr) throw regErr;
  if (!reg) return { rows: [], elsewhere: false };
  const stored: string | null = reg.stripe_subscription_id ?? null;
  const elsewhere = !!stored && stored !== input.subId;
  let update = supabase
    .from("registrations")
    .update(
      elsewhere
        ? input.paidPatch
        : {
            ...input.paidPatch,
            ...input.linkPatch,
            stripe_subscription_id: input.subId,
          },
    )
    .eq("id", reg.id);
  // Only from what was just read: a subscription saved in between is not
  // overwritten (the event fails and is read again on Stripe's retry).
  update = stored
    ? update.eq("stripe_subscription_id", stored)
    : update.is("stripe_subscription_id", null);
  const { data: rows, error } = await update.select("id, form_type");
  if (error) throw error;
  if (!(rows ?? []).length)
    throw new Error(
      `Registration ${reg.id}: its subscription changed while ${input.subId} was being recorded`,
    );
  if (elsewhere) {
    console.error(
      `Registration ${reg.id}: paid on ${input.subId}, but it points at ${stored}`,
    );
    const { error: auditErr } = await supabase.from("audit_logs").insert({
      actor: "system",
      action: SECOND_SUBSCRIPTION_PAID,
      registration_id: reg.id,
      details: {
        paid_subscription: input.subId,
        registration_subscription: stored,
        ...input.alert,
      },
    });
    if (auditErr) throw auditErr;
  }
  return { rows: rows ?? [], elsewhere };
}

/** Audit action: a one-time payment landed on a sign-up already paid by another one. */
const SECOND_ONE_TIME_PAYMENT = "second_payment_paid";

/**
 * A one-time payment (embedded PaymentIntent or hosted Checkout) that lands
 * on a sign-up already paid through a DIFFERENT instrument is a double
 * payment (audit 14 Dec 2026, A4): the owner is told through audit_logs, to
 * refund one. The same payment seen twice (the Checkout session and its own
 * PaymentIntent) is not. `before` is the row as it was before this event.
 */
async function alertSecondOneTimePayment(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  stripe: Stripe,
  before: {
    id: string;
    payment_status: string | null;
    stripe_session_id: string | null;
  } | null,
  paid: { sessionId?: string | null; paymentIntentId?: string | null },
) {
  if (!before || before.payment_status !== "paid") return;
  const stored = before.stripe_session_id ?? "";
  if (!stored) return;
  if (stored === paid.sessionId || stored === paid.paymentIntentId) return;
  try {
    if (stored.startsWith("cs_") && paid.paymentIntentId) {
      const s = await stripe.checkout.sessions.retrieve(stored);
      const pi =
        typeof s.payment_intent === "string"
          ? s.payment_intent
          : s.payment_intent?.id;
      if (pi === paid.paymentIntentId) return;
    }
  } catch (e) {
    console.warn(`Registration ${before.id}: stored session not read`, e);
  }
  console.error(
    `Registration ${before.id}: second one-time payment (${paid.sessionId ?? paid.paymentIntentId}); already paid by ${stored}`,
  );
  const { error } = await supabase.from("audit_logs").insert({
    actor: "system",
    action: SECOND_ONE_TIME_PAYMENT,
    registration_id: before.id,
    details: {
      paid_session: paid.sessionId ?? null,
      paid_payment_intent: paid.paymentIntentId ?? null,
      registration_payment: stored,
    },
  });
  if (error)
    console.error(
      `Registration ${before.id}: second payment not audited`,
      error,
    );
}

serve(async (req) => {
  // Stripe calls this server-to-server (no browser Origin), so CORS is not
  // the real protection here — the Stripe signature check below is.
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response("Method not allowed", {
      status: 405,
      headers: corsHeaders,
    });
  }

  const stripe = stripeClient();

  const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET") || "";
  const signature = req.headers.get("stripe-signature");

  if (!signature) {
    console.error("Missing stripe-signature header");
    return new Response(JSON.stringify({ error: "Missing signature" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const rawBody = await req.text();

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      rawBody,
      signature,
      webhookSecret,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid signature";
    console.error("Webhook signature verification failed:", message);
    // Anyone can reach this URL: the SDK's text stays in the log.
    return new Response(JSON.stringify({ error: "Invalid signature" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  );

  // Event log + idempotency: record every verified event once; a redelivery
  // (same evt_ id) short-circuits so double-processing can't corrupt counters.
  // Best-effort — if the log write itself fails we still process the event.
  //
  // The row is a claim, not a receipt: it is written before processing, so if
  // processing then fails the claim is released (see the catch below). Leaving
  // it in place made Stripe's retry look like a duplicate and the event was
  // dropped for good — a paid registration never marked paid.
  let claimed = false;
  try {
    const { data: logged, error: logErr } = await supabase
      .from("stripe_events")
      .upsert(
        {
          id: event.id,
          type: event.type,
          summary: {
            object: (event.data.object as { object?: string })?.object ?? null,
            object_id: (event.data.object as { id?: string })?.id ?? null,
          },
        },
        { onConflict: "id", ignoreDuplicates: true },
      )
      .select("id");
    if (!logErr && (logged ?? []).length === 0) {
      console.log(`Event ${event.id} already processed, skipping (idempotent)`);
      return new Response(JSON.stringify({ received: true, duplicate: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    claimed = !logErr;
  } catch (logCatch) {
    console.warn("stripe_events log failed, processing anyway:", logCatch);
  }

  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const session = event.data.object as Stripe.Checkout.Session;
        const registrationId = session.metadata?.registration_id;
        const sessionId = session.id;
        const paid = session.payment_status === "paid";

        // Setup-mode sessions (free-trial card-on-file) carry no payment —
        // payment_status is "no_payment_required". Record the saved card and
        // stop; nothing here is "paid".
        if (session.mode === "setup") {
          if (registrationId) {
            const { data: trialRow } = await supabase
              .from("registrations")
              .select("id, payment_status, name, email, phone, language")
              .eq("id", registrationId)
              .maybeSingle();
            // The card's fingerprint identifies the card across Stripe
            // customers: one free trial per card, not only per email.
            let cardFingerprint: string | null = null;
            const setupIntentId =
              typeof session.setup_intent === "string"
                ? session.setup_intent
                : session.setup_intent?.id;
            if (setupIntentId) {
              try {
                const intent = await stripe.setupIntents.retrieve(
                  setupIntentId,
                  { expand: ["payment_method"] },
                );
                const method = intent.payment_method;
                cardFingerprint =
                  method && typeof method !== "string"
                    ? (method.card?.fingerprint ?? null)
                    : null;
              } catch (e) {
                console.error(
                  `Registration ${registrationId}: could not read the card fingerprint`,
                  e,
                );
              }
            }
            // Paid, refunded or given free by the owner stays as it is: a
            // saved card is not a payment (audit A9).
            if (
              trialRow &&
              !["paid", "refunded", "free"].includes(
                String(trialRow.payment_status ?? ""),
              )
            ) {
              await supabase
                .from("registrations")
                .update({
                  payment_status: "card_saved",
                  stripe_session_id: sessionId,
                  ...(cardFingerprint
                    ? { card_fingerprint: cardFingerprint }
                    : {}),
                })
                .eq("id", registrationId);
              console.log(
                `Registration ${registrationId}: trial card saved (setup session ${sessionId})`,
              );
            }

            // The trial slot is booked HERE, not before the redirect. The card
            // is the commitment: booking first and asking for the card after
            // meant the confirmation email went out to people who then closed
            // the tab, and five of the first six trials ever booked carried no
            // card at all.
            //
            // Doing it in the webhook rather than on the browser's return is
            // what makes it survive a closed tab — Stripe retries this event,
            // the browser gets one chance.
            const startAt = session.metadata?.booking_start_at;
            if (trialRow && startAt) {
              // booking-create is the only place a booking is made: it holds
              // the conflict checks, the Zoom link and both emails. Calling it
              // keeps one implementation rather than a second one here that
              // would drift.
              const res = await fetch(
                `${Deno.env.get("SUPABASE_URL")}/functions/v1/booking-create`,
                {
                  method: "POST",
                  headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
                  },
                  body: JSON.stringify({
                    registration_id: registrationId,
                    event_type: session.metadata?.booking_event_type || "trial",
                    start_at: startAt,
                    format: session.metadata?.booking_format || "online",
                    student_name: trialRow.name,
                    student_email: trialRow.email,
                    student_phone: trialRow.phone || undefined,
                    notes: session.metadata?.booking_notes || undefined,
                    language:
                      session.metadata?.booking_language ||
                      trialRow.language ||
                      "ro",
                    // Consent was given on the form, before the redirect to
                    // Stripe; the booking is the same submission finishing.
                    gdpr_consent: true,
                    ...(cardFingerprint
                      ? { card_fingerprint: cardFingerprint }
                      : {}),
                  }),
                },
              ).catch((e) => {
                console.error(
                  `Registration ${registrationId}: booking-create call failed`,
                  e,
                );
                return null;
              });
              if (res && res.ok) {
                console.log(
                  `Registration ${registrationId}: trial booked for ${startAt} after card save`,
                );
                await supabase
                  .from("registrations")
                  .update({ trial_booking_error: null })
                  .eq("id", registrationId)
                  .not("trial_booking_error", "is", null);
              } else {
                // Never throw: Stripe would retry the whole event and the card
                // update above would run again. The card is saved either way.
                const body = res ? await res.text().catch(() => "") : "";
                const code = (() => {
                  try {
                    return JSON.parse(body)?.code;
                  } catch {
                    return undefined;
                  }
                })();
                // A refused trial is not a failure to fix by hand: say why, in
                // the owner's words, so he knows to offer a paid lesson.
                const detail =
                  code === "trial_card_used"
                    ? "Cardul a mai fost folosit pentru o probă gratuită, cu alt email. Nu s-a programat: proba se poate face doar plătit."
                    : code === "trial_used"
                      ? "Acest email și-a folosit deja proba gratuită. Nu s-a programat: proba se poate face doar plătit."
                      : res
                        ? `${res.status} ${body}`.slice(0, 300)
                        : "booking-create could not be reached";
                console.error(
                  `Registration ${registrationId}: booking-create failed — ${detail}`,
                );

                // Read by /proba-confirmata (through get-checkout-session),
                // which then says the time was not booked instead of
                // "booked". Best-effort: never throws.
                const failCode =
                  typeof code === "string" && code ? code : "failed";
                const { error: markErr } = await supabase
                  .from("registrations")
                  // "<code>:<session id>", so a refusal of an earlier
                  // attempt is never read as this one's.
                  .update({
                    trial_booking_error: `${failCode.slice(0, 40)}:${sessionId}`,
                  })
                  .eq("id", registrationId);
                if (markErr)
                  console.error(
                    `Registration ${registrationId}: could not record the trial failure`,
                    markErr,
                  );
                // The visitor believed the lesson was booked: tell them too,
                // in their language, with a link to pick another time. Only
                // for a refusal (a 4xx with a code), not when booking-create
                // could not be reached — then the owner fixes it by hand.
                if (res && typeof code === "string" && code) {
                  await sendTemplateEmail("trial-slot-taken", trialRow.email, {
                    templateData: {
                      name: trialRow.name,
                      reason: code,
                      lang:
                        (session.metadata?.booking_language ||
                          trialRow.language) === "en"
                          ? "en"
                          : "ro",
                    },
                    idempotencyKey: `trial-slot-taken-${registrationId}-${startAt}`,
                  }).catch((e) =>
                    console.error(
                      `Registration ${registrationId}: could not tell the visitor`,
                      e,
                    ),
                  );
                }

                // This is the one failure that strands a person: the card is on
                // file and they have been told their spot is confirmed, but no
                // booking exists and nothing else will notice. Mail it to the
                // owner with everything needed to create it by hand, because
                // the booking that would have held them is not there to look up.
                await sendTemplateEmail(
                  "admin-trial-booking-failed",
                  ADMIN_RECIPIENT,
                  {
                    templateData: {
                      name: trialRow.name,
                      email: trialRow.email,
                      phone: trialRow.phone,
                      startAt,
                      format: session.metadata?.booking_format || "online",
                      registrationId,
                      reason: detail,
                    },
                    idempotencyKey: `trial-booking-failed-${registrationId}`,
                  },
                ).catch((e) =>
                  // A failed alert must not take the handler down with it; the
                  // log line above is still the backstop.
                  console.error(
                    `Registration ${registrationId}: could not send the failure alert`,
                    e,
                  ),
                );
              }
            }
          }
          break;
        }

        if (!paid) {
          console.log(
            `Session ${sessionId} not paid yet (status=${session.payment_status}), skipping`,
          );
          break;
        }

        // The kids seat deposit is not the course: it gets its own marker and
        // payment_status (the course's money) is left as it was, so the course
        // stays payable. Owner's decision, 27 October 2026.
        if (session.metadata?.course_type === "kids_deposit") {
          const depositMatch = registrationId
            ? { column: "id", value: registrationId }
            : { column: "deposit_session_id", value: sessionId };
          const { error: depositErr } = await supabase
            .from("registrations")
            .update({
              deposit_paid_at: new Date().toISOString(),
              deposit_amount: session.amount_total ?? null,
              deposit_session_id: sessionId,
            })
            .eq(depositMatch.column, depositMatch.value)
            .is("deposit_paid_at", null);
          if (depositErr) {
            console.error("Failed to record the kids deposit:", depositErr);
            throw depositErr;
          }
          console.log(`Kids deposit recorded for session ${sessionId}`);
          break;
        }

        // Match by registration_id from metadata first, fallback to session_id
        const matchColumn = registrationId ? "id" : "stripe_session_id";
        const matchValue = registrationId || sessionId;

        // Subscription-mode hosted-checkout fallback: persist the subscription
        // id (so invoice.paid can match it), set months_total from metadata,
        // and end the sub at cancel_at. A subscription that follows the
        // course (owner, 29 Nov 2026) carries its exact cancel_at in its
        // metadata, worked out with the charges (_shared/group-billing-
        // timing.ts); an older one ends start + months_total months. This
        // mirrors what create-subscription does for the embedded flow.
        const subId =
          typeof session.subscription === "string"
            ? session.subscription
            : session.subscription?.id;
        let monthsTotal: number | null = null;
        let monthsPaid: number | null = null;
        let paidInvoiceList: Stripe.Invoice[] = [];
        let subscriptionStatus: string | null = null;
        // The sign-up the subscription itself names (create-checkout-session
        // puts it in subscription_data.metadata).
        let subscriptionRegistrationId: string | null = null;
        if (session.mode === "subscription" && subId) {
          const rawMonths = Number.parseInt(
            String(session.metadata?.months_total ?? ""),
            10,
          );
          monthsTotal =
            Number.isFinite(rawMonths) && rawMonths > 0 ? rawMonths : null;
          try {
            // Skip if already set, so webhook redelivery can't drift the
            // end date.
            const sub = await stripe.subscriptions.retrieve(subId);
            // Stripe's own word ("trialing" while the month paid at sign-up
            // runs, a live, paid subscription like "active"; "canceled" if
            // it has already ended), never a guess.
            subscriptionStatus = sub.status;
            subscriptionRegistrationId = sub.metadata?.registration_id || null;
            const planned = Number.parseInt(
              String(sub.metadata?.cancel_at ?? ""),
              10,
            );
            // An ended subscription charges nothing more: no end to set.
            if (
              !sub.cancel_at &&
              !["canceled", "incomplete_expired"].includes(sub.status)
            ) {
              let cancelAt: number | null = null;
              if (Number.isFinite(planned) && planned > 0) cancelAt = planned;
              else if (monthsTotal) {
                const start = sub.start_date ?? Math.floor(Date.now() / 1000);
                const d = new Date(start * 1000);
                d.setMonth(d.getMonth() + monthsTotal);
                cancelAt = Math.floor(d.getTime() / 1000);
              }
              if (cancelAt)
                await stripe.subscriptions.update(subId, {
                  cancel_at: cancelAt,
                  proration_behavior: "none",
                });
            }
          } catch (subErr) {
            // Without its end date the subscription would charge forever:
            // fail the event, so its idempotency claim is released (the
            // catch at the end of this handler) and Stripe sends it again;
            // the !sub.cancel_at check keeps a retry from moving an end
            // date already set.
            console.error("Failed to set cancel_at on subscription:", subErr);
            throw subErr;
          }
          // Set months_paid here too: invoice.paid for the first invoice can
          // arrive before this event, when the row didn't yet carry the
          // subscription id, so its months_paid update matched nothing.
          // Only invoices that took money count.
          monthsPaid = 1;
          try {
            const paidInvoices = await stripe.invoices.list({
              subscription: subId,
              status: "paid",
              limit: 100,
            });
            // Oldest first, so the sign-up invoice (months 1 to the one
            // joined in) is recorded before the monthly ones; Stripe lists
            // the newest first.
            paidInvoiceList = oldestFirst(
              paidInvoices.data.filter(
                (inv: Stripe.Invoice) => (inv.amount_paid ?? 0) > 0,
              ),
            );
            monthsPaid = Math.max(1, monthsInInvoices(paidInvoiceList));
          } catch (listErr) {
            console.warn(
              "could not count paid invoices, defaulting months_paid:",
              listErr,
            );
          }
        }

        // The subscription the sign-up held before this one: if it is live
        // (paid) too, two subscriptions were paid for one sign-up.
        let previousSubscription: string | null = null;
        if (subId) {
          const { data: before } = await supabase
            .from("registrations")
            .select("stripe_subscription_id")
            .eq(matchColumn, matchValue)
            .maybeSingle();
          previousSubscription = before?.stripe_subscription_id ?? null;
        }

        // The row as it was, to spot a second one-time payment (A4).
        const { data: rowBefore } =
          session.mode === "payment"
            ? await supabase
                .from("registrations")
                .select("id, payment_status, stripe_session_id")
                .eq(matchColumn, matchValue)
                .maybeSingle()
            : { data: null };

        const sessionPatch = {
          payment_status: "paid",
          paid_at: new Date().toISOString(),
          lead_status: "converted",
          stripe_session_id: sessionId,
          ...(subId
            ? {
                stripe_subscription_id: subId,
                ...(subscriptionStatus
                  ? { subscription_status: subscriptionStatus }
                  : {}),
              }
            : {}),
          ...(monthsTotal ? { months_total: monthsTotal } : {}),
          ...(monthsPaid ? { months_paid: monthsPaid } : {}),
        };
        let { data: updated, error: updateError } = await supabase
          .from("registrations")
          .update(sessionPatch)
          .eq(matchColumn, matchValue)
          .select("id, email, name, phone, language, form_type")
          .maybeSingle();

        if (updateError) {
          console.error("Failed to mark registration as paid:", updateError);
          throw updateError;
        }
        // Not found by the session: the sign-up the subscription names.
        if (
          !updated &&
          subscriptionRegistrationId &&
          !(matchColumn === "id" && matchValue === subscriptionRegistrationId)
        ) {
          const { data: before } = await supabase
            .from("registrations")
            .select("stripe_subscription_id")
            .eq("id", subscriptionRegistrationId)
            .maybeSingle();
          previousSubscription = before?.stripe_subscription_id ?? null;
          ({ data: updated, error: updateError } = await supabase
            .from("registrations")
            .update(sessionPatch)
            .eq("id", subscriptionRegistrationId)
            .select("id, email, name, phone, language, form_type")
            .maybeSingle());
          if (updateError) {
            console.error("Failed to mark registration as paid:", updateError);
            throw updateError;
          }
        }

        if (!updated) {
          console.warn(
            `No registration found for ${matchColumn}=${matchValue}`,
          );
        } else {
          console.log(`Registration ${updated.id} marked as paid`);
        }
        if (updated && session.mode === "payment")
          await alertSecondOneTimePayment(supabase, stripe, rowBefore, {
            sessionId,
            paymentIntentId:
              typeof session.payment_intent === "string"
                ? session.payment_intent
                : (session.payment_intent?.id ?? null),
          });
        if (
          updated &&
          subId &&
          previousSubscription &&
          previousSubscription.startsWith("sub_") &&
          previousSubscription !== subId
        ) {
          let previousStatus = "unread";
          try {
            previousStatus = (
              await stripe.subscriptions.retrieve(previousSubscription)
            ).status;
          } catch (e) {
            console.warn(
              `Subscription ${previousSubscription}: status not read`,
              e,
            );
          }
          // Live (paid, or being charged), or not known: the owner is told.
          // One that ended unpaid was simply replaced.
          if (
            previousStatus === "unread" ||
            isLiveSubscription(previousStatus)
          ) {
            const { error: auditErr } = await supabase
              .from("audit_logs")
              .insert({
                actor: "system",
                action: SECOND_SUBSCRIPTION_PAID,
                registration_id: updated.id,
                details: {
                  paid_subscription: subId,
                  registration_subscription: previousSubscription,
                  registration_subscription_status: previousStatus,
                  session: sessionId,
                },
              });
            if (auditErr)
              console.error(
                `Registration ${updated.id}: second subscription not audited`,
                auditErr,
              );
          }
        }

        // Private lessons: the day and time were picked before paying, and are
        // booked only now that the payment has cleared — the same rule as the
        // trial's card, for the same reason: a slot held for someone who left
        // on Stripe's page is a lesson nobody else could take.
        if (updated && session.metadata?.course_type === "private") {
          await bookPrivateLessons(supabase, updated, session.metadata ?? {});
        }
        // Group months paid on the site, as "Card online" (owner, 4 Nov
        // 2026). A one-time payment is the whole course; its ref is the
        // payment intent, the same one payment_intent.succeeded would use.
        if (updated?.form_type === "group") {
          if (subId)
            await recordOnlineGroupMonths(
              supabase,
              updated.id,
              paidInvoiceList.map(invoiceAsPayment),
              "one_month_each",
            );
          else
            await recordOnlineGroupMonths(
              supabase,
              updated.id,
              [
                {
                  ref:
                    (typeof session.payment_intent === "string"
                      ? session.payment_intent
                      : session.payment_intent?.id) ?? sessionId,
                  amountLei: (session.amount_total ?? 0) / 100,
                  paidAt: new Date().toISOString(),
                },
              ],
              "whole_course",
            );
        }
        // A group payment is accepted even when it came after its seat hold
        // ran out and the group filled up meanwhile; the owner is told
        // (owner, 2 Nov 2026: no silent refund).
        if (updated?.form_type === "group")
          await flagOverCapacity(supabase, updated.id);
        break;
      }

      case "checkout.session.async_payment_failed":
      case "checkout.session.expired": {
        const session = event.data.object as Stripe.Checkout.Session;
        const newStatus =
          event.type === "checkout.session.expired" ? "expired" : "failed";

        // Never overwrite money that already settled: a late or redelivered
        // event for an old session must not turn paid/refunded into failed.
        const { error: updateError } = await supabase
          .from("registrations")
          .update({ payment_status: newStatus })
          .eq("stripe_session_id", session.id)
          .not("payment_status", "in", SETTLED_PAYMENT_STATES);

        if (updateError) {
          console.error(
            `Failed to mark registration as ${newStatus}:`,
            updateError,
          );
        }
        break;
      }

      case "payment_intent.succeeded": {
        const intent = event.data.object as Stripe.PaymentIntent;
        // The trial's no-show fee (charged from the admin) is not payment for
        // lessons: it is recorded in no_show_fee_*, never in payment_status,
        // and the student is not "converted".
        if (intent.metadata?.purpose === "trial_no_show_fee") {
          if (intent.metadata?.registration_id)
            await supabase
              .from("registrations")
              .update({
                no_show_fee_status: "paid",
                no_show_fee_intent_id: intent.id,
                no_show_fee_amount: intent.amount_received || intent.amount,
                no_show_fee_error: null,
              })
              .eq("id", intent.metadata.registration_id)
              .or("no_show_fee_status.is.null,no_show_fee_status.eq.failed");
          break;
        }
        // One month of a group course, paid from the student's account
        // (create-month-payment): recorded as "Card online" for the lowest
        // month still open, and nothing else. The sign-up is already paid, so
        // its payment_status, seat and confirmation emails are not touched.
        // This is the only record of the money, so a failure is thrown and
        // Stripe sends the event again; stripe_ref keeps a repeat from
        // recording the month twice.
        if (intent.metadata?.purpose === GROUP_MONTH_PURPOSE) {
          if (intent.metadata?.registration_id)
            await recordOnlineGroupMonths(
              supabase,
              intent.metadata.registration_id,
              [
                {
                  ref: intent.id,
                  amountLei: (intent.amount_received || intent.amount) / 100,
                  paidAt: new Date(event.created * 1000).toISOString(),
                },
              ],
              "one_month_each",
              { rethrow: true },
            );
          else
            console.error(
              `Month payment ${intent.id} carries no registration id`,
            );
          break;
        }
        // The catch-up fee, paid from the student's account (create-catch-up-
        // payment; owner, 2 Dec 2026): one "catch_up" payment row and the fee
        // marked paid, nothing else. It is not a month and not the sign-up's
        // money: payment_status, the months and the seat are not touched.
        // The only record of the money, so a failure is thrown and Stripe
        // sends the event again; stripe_ref keeps a repeat from recording it
        // twice. Stripe does not keep events in order: the payment is read
        // again, and one already refunded in full is recorded as refunded.
        if (intent.metadata?.purpose === CATCH_UP_PURPOSE) {
          if (intent.metadata?.registration_id) {
            // Unread, a refund that came first would be overwritten by
            // "paid": fail the event so Stripe sends it again.
            const current = await stripe.paymentIntents.retrieve(intent.id, {
              expand: ["latest_charge"],
            });
            const charge = current.latest_charge;
            const refunded =
              !!charge &&
              typeof charge === "object" &&
              (charge.refunded === true ||
                (charge.amount > 0 &&
                  (charge.amount_refunded ?? 0) >= charge.amount));
            await recordCatchUpPayment(
              supabase,
              intent.metadata.registration_id,
              {
                ref: intent.id,
                amountLei: (intent.amount_received || intent.amount) / 100,
                paidAt: new Date(event.created * 1000).toISOString(),
                refunded,
              },
            );
          } else
            console.error(
              `Catch-up payment ${intent.id} carries no registration id`,
            );
          break;
        }
        // Subscription-invoice PaymentIntents are handled by invoice.paid (which
        // also advances months_paid); skip them here to avoid double-processing.
        if (intent.invoice) {
          console.log(
            `PI ${intent.id} belongs to invoice ${intent.invoice}, handled via invoice.paid`,
          );
          break;
        }
        const registrationId = intent.metadata?.registration_id;
        const matchColumn = registrationId ? "id" : "stripe_session_id";
        const matchValue = registrationId || intent.id;
        // The row as it was, to spot a second one-time payment (A4).
        const { data: rowBefore } = await supabase
          .from("registrations")
          .select("id, payment_status, stripe_session_id")
          .eq(matchColumn, matchValue)
          .maybeSingle();

        const { data: updated, error: updateError } = await supabase
          .from("registrations")
          .update({
            payment_status: "paid",
            paid_at: new Date().toISOString(),
            lead_status: "converted",
            stripe_session_id: intent.id,
          })
          .eq(matchColumn, matchValue)
          .select("id, email, name, phone, language, form_type")
          .maybeSingle();

        if (updateError) {
          console.error(
            "Failed to mark registration as paid (PI):",
            updateError,
          );
          throw updateError;
        }
        if (!updated) {
          console.warn(
            `No registration found for PI ${matchColumn}=${matchValue}`,
          );
        }
        if (updated)
          await alertSecondOneTimePayment(supabase, stripe, rowBefore, {
            paymentIntentId: intent.id,
          });

        // Embedded private payment (the day-and-time picker): the slot rides on
        // the PaymentIntent's metadata. A hosted-Checkout payment's intent
        // carries no booking_start_at, so this books nothing there — that
        // purchase is booked on checkout.session.completed instead.
        if (
          updated &&
          intent.metadata?.course_type === "private" &&
          intent.metadata?.booking_start_at
        ) {
          await bookPrivateLessons(supabase, updated, intent.metadata ?? {});
        }
        if (updated?.form_type === "group") {
          await recordOnlineGroupMonths(
            supabase,
            updated.id,
            [
              {
                ref: intent.id,
                amountLei: (intent.amount_received || intent.amount) / 100,
                paidAt: new Date().toISOString(),
              },
            ],
            "whole_course",
          );
          await flagOverCapacity(supabase, updated.id);
        }
        break;
      }

      case "payment_intent.payment_failed": {
        const intent = event.data.object as Stripe.PaymentIntent;
        // A declined no-show fee is already recorded by the admin action; it
        // says nothing about the student's payments for lessons.
        if (intent.metadata?.purpose === "trial_no_show_fee") break;
        // A declined month payment (create-month-payment) or catch-up fee
        // leaves the sign-up as it is: the student is enrolled and simply
        // tries the card again.
        if (intent.metadata?.purpose === GROUP_MONTH_PURPOSE) break;
        if (intent.metadata?.purpose === CATCH_UP_PURPOSE) break;
        const registrationId = intent.metadata?.registration_id;
        const matchColumn = registrationId ? "id" : "stripe_session_id";
        const matchValue = registrationId || intent.id;
        // Stripe does not guarantee event order: a declined first attempt can
        // arrive after the retry that succeeded. Settled money stays settled.
        await supabase
          .from("registrations")
          .update({ payment_status: "failed" })
          .eq(matchColumn, matchValue)
          .not("payment_status", "in", SETTLED_PAYMENT_STATES);
        break;
      }

      case "invoice.paid": {
        // Each paid monthly invoice for a group subscription: mark the
        // registration paid and set months_paid to the months the paid
        // invoices cover (set, not increment, so redelivery of this event
        // stays idempotent). Only an invoice that took money counts: a
        // 0-lei invoice moves nothing and pays no month.
        const invoice = event.data.object as Stripe.Invoice;
        const subId = invoiceSubscriptionId(invoice);
        if (!subId) break;
        if (!((invoice.amount_paid ?? 0) > 0)) {
          console.log(
            `Invoice ${invoice.id} paid 0; nothing recorded for ${subId}`,
          );
          break;
        }

        let monthsPaid = invoiceMonths(invoice);
        let paidCount = 1;
        // Every paid invoice of the subscription, oldest first: one that was
        // missed or arrives late (the sign-up's, say) is recorded in its
        // place, before the months after it. Already recorded ones are
        // skipped by their stripe_ref (recordOnlineGroupMonths).
        let toRecord: Stripe.Invoice[] = [invoice];
        try {
          const paidInvoices = await stripe.invoices.list({
            subscription: subId,
            status: "paid",
            limit: 100,
          });
          const withMoney = paidInvoices.data.filter(
            (inv: Stripe.Invoice) => (inv.amount_paid ?? 0) > 0,
          );
          paidCount = Math.max(1, withMoney.length);
          monthsPaid = Math.max(monthsPaid, monthsInInvoices(withMoney));
          toRecord = oldestFirst(
            withMoney.some((inv: Stripe.Invoice) => inv.id === invoice.id)
              ? withMoney
              : [...withMoney, invoice],
          );
        } catch (listErr) {
          console.warn(
            "could not count paid invoices, defaulting months_paid:",
            listErr,
          );
        }
        // Stripe's own word: "trialing" while the month paid at sign-up
        // runs (a live, paid subscription), "active" after, "canceled" once
        // it has ended. "active" only when Stripe cannot be read: an invoice
        // was just paid.
        let subscriptionStatus = "active";
        let subscriptionMeta: Record<string, string> = {};
        try {
          const current = await stripe.subscriptions.retrieve(subId);
          subscriptionStatus = current.status;
          subscriptionMeta = (current.metadata ?? {}) as Record<string, string>;
        } catch (e) {
          console.warn(`Subscription ${subId}: status not re-read`, e);
        }

        const paidPatch = {
          payment_status: "paid",
          paid_at: new Date().toISOString(),
          lead_status: "converted",
        };
        const { data: updatedRows, error: updateError } = await supabase
          .from("registrations")
          .update({
            ...paidPatch,
            months_paid: monthsPaid,
            subscription_status: subscriptionStatus,
          })
          .eq("stripe_subscription_id", subId)
          .select("id, form_type");
        if (updateError) {
          console.error("Failed to record invoice.paid:", updateError);
          throw updateError;
        }
        let paidRows = updatedRows;
        // No sign-up holds this subscription: one replaced by a newer one
        // (create-subscription) and still paid from a tab left open, or one
        // whose id was never saved. The money is the sign-up's all the same
        // (the subscription's own metadata names it): recorded there, never
        // dropped. When the sign-up points at another subscription, it keeps
        // pointing at it, and the owner is told two were made and this one
        // was paid (audit "second_subscription_paid").
        let paidElsewhere = false;
        if ((paidRows ?? []).length === 0) {
          const registrationId =
            invoiceSubscriptionMetadata(invoice).registration_id ||
            subscriptionMeta.registration_id ||
            "";
          const fallback = registrationId
            ? await paySubscriptionOwner(supabase, {
                registrationId,
                subId,
                paidPatch,
                linkPatch: {
                  months_paid: monthsPaid,
                  subscription_status: subscriptionStatus,
                },
                alert: {
                  invoice: invoice.id ?? null,
                  amount_lei: (invoice.amount_paid ?? 0) / 100,
                },
              })
            : null;
          paidRows = fallback?.rows ?? [];
          paidElsewhere = fallback?.elsewhere ?? false;
          if (!paidRows.length)
            console.warn(
              `Invoice ${invoice.id}: no registration for subscription ${subId}`,
            );
        }
        // Each paid invoice is one month, "Card online". Paid on a
        // subscription the sign-up no longer points at, this is the only
        // record of the money: a failure is thrown, so Stripe sends it again.
        for (const row of (paidRows ?? []) as {
          id: string;
          form_type: string | null;
        }[])
          if (row.form_type === "group")
            await recordOnlineGroupMonths(
              supabase,
              row.id,
              toRecord.map(invoiceAsPayment),
              "one_month_each",
              paidElsewhere ? { rethrow: true } : {},
            );
        // The first payment is when the seat is taken; later months change
        // nothing about the group's size.
        if (paidCount === 1)
          for (const row of (paidRows ?? []) as {
            id: string;
            form_type: string | null;
          }[])
            if (row.form_type === "group")
              await flagOverCapacity(supabase, row.id);
        break;
      }

      case "invoice.payment_failed": {
        const invoice = event.data.object as Stripe.Invoice;
        const subId = invoiceSubscriptionId(invoice);
        if (!subId) break;
        // Ask Stripe for the invoice as it is now: a failed attempt that was
        // later paid (or an event delivered late) must not mark a paying
        // student past due.
        try {
          const current = invoice.id
            ? await stripe.invoices.retrieve(invoice.id)
            : null;
          if (current && current.status !== "open") {
            console.log(
              `Invoice ${invoice.id} is ${current.status} now; past_due not applied`,
            );
            break;
          }
        } catch (e) {
          console.warn(
            `Invoice ${invoice.id}: could not re-check status, applying past_due`,
            e,
          );
        }
        // A renewal that fails on a paying student is past_due; the FIRST
        // invoice of a subscription that was never paid (default_incomplete,
        // card declined at sign-up) is a failed attempt, not a lapsed
        // student (audit A6).
        await supabase
          .from("registrations")
          .update({ payment_status: "past_due" })
          .eq("stripe_subscription_id", subId)
          .eq("payment_status", "paid");
        await supabase
          .from("registrations")
          .update({ payment_status: "failed" })
          .eq("stripe_subscription_id", subId)
          .not(
            "payment_status",
            "in",
            '("paid","past_due","refunded","free","card_saved")',
          );
        break;
      }

      case "customer.subscription.updated": {
        // A subscription can lapse (past_due, or Stripe's "unpaid" after the
        // retries run out) without an invoice.payment_failed reaching us.
        // Read it from Stripe as it is now, since events can arrive out of
        // order. subscription_status keeps Stripe's own word; payment_status
        // only moves to past_due (Stripe's "unpaid" is a lapsed renewal, not
        // our "unpaid", which means no payment was ever attempted).
        const subscription = event.data.object as Stripe.Subscription;
        let status: string = subscription.status;
        try {
          status = (await stripe.subscriptions.retrieve(subscription.id))
            .status;
        } catch (e) {
          console.warn(
            `Subscription ${subscription.id}: could not re-check status, using the event's`,
            e,
          );
        }
        await supabase
          .from("registrations")
          .update({ subscription_status: status })
          .eq("stripe_subscription_id", subscription.id);
        if (status === "past_due" || status === "unpaid") {
          await supabase
            .from("registrations")
            .update({ payment_status: "past_due" })
            .eq("stripe_subscription_id", subscription.id)
            .neq("payment_status", "refunded");
        }
        break;
      }

      case "customer.subscription.deleted": {
        // Fires when the subscription ends — either naturally at cancel_at after
        // the final month, or from an admin cancellation.
        const subscription = event.data.object as Stripe.Subscription;
        await supabase
          .from("registrations")
          .update({ subscription_status: "canceled" })
          .eq("stripe_subscription_id", subscription.id);
        break;
      }

      case "charge.refunded": {
        const charge = event.data.object as Stripe.Charge;
        const intentId =
          typeof charge.payment_intent === "string"
            ? charge.payment_intent
            : charge.payment_intent?.id;
        if (!intentId) break;
        // Find the registration however it was paid: the embedded card form
        // and /checkout use a PaymentIntent (registration id in its metadata,
        // stripe_session_id = the intent id); hosted Checkout uses a session.
        // What was refunded is on the PaymentIntent (its purpose and
        // sign-up). Unread, a catch-up fee or a month paid from the account
        // would be taken for the sign-up's own payment, or found nowhere and
        // dropped: fail the event (the catch below releases its claim) so
        // Stripe sends it again.
        const intent = await stripe.paymentIntents.retrieve(intentId);
        let registrationId: string | null =
          intent.metadata?.registration_id || null;
        const noShowFee = intent.metadata?.purpose === "trial_no_show_fee";
        const monthPayment = intent.metadata?.purpose === GROUP_MONTH_PURPOSE;
        const catchUpFee = intent.metadata?.purpose === CATCH_UP_PURPOSE;
        if (!registrationId) {
          const { data: byIntent } = await supabase
            .from("registrations")
            .select("id")
            .eq("stripe_session_id", intentId)
            .maybeSingle();
          registrationId = byIntent?.id ?? null;
        }
        // A subscription month: under the basil API the invoice's
        // PaymentIntent carries no registration_id and no `invoice` field, so
        // a refund made in the Stripe dashboard was dropped (audit A8). Find
        // the invoice through its payment, then the sign-up through the
        // subscription. Defensive: a failed lookup falls through to the
        // checks below. (Not verified against a live basil payload.)
        let invoiceCharge = false;
        if (!registrationId && !noShowFee && !monthPayment && !catchUpFee) {
          try {
            // Older API versions still put the invoice on the intent.
            const legacyInvoice = (
              intent as unknown as { invoice?: string | { id?: string } | null }
            ).invoice;
            let invoiceId: string | null =
              typeof legacyInvoice === "string"
                ? legacyInvoice
                : (legacyInvoice?.id ?? null);
            if (!invoiceId) {
              // deno-lint-ignore no-explicit-any
              const payments = await (stripe as any).invoicePayments.list({
                payment: { type: "payment_intent", payment_intent: intentId },
                limit: 1,
              });
              const inv = payments?.data?.[0]?.invoice;
              invoiceId = typeof inv === "string" ? inv : (inv?.id ?? null);
            }
            if (invoiceId) {
              const invoice = await stripe.invoices.retrieve(invoiceId);
              const subId = invoiceSubscriptionId(invoice);
              if (subId) {
                invoiceCharge = true;
                const { data: bySub } = await supabase
                  .from("registrations")
                  .select("id")
                  .eq("stripe_subscription_id", subId)
                  .maybeSingle();
                registrationId =
                  bySub?.id ??
                  (invoiceSubscriptionMetadata(invoice).registration_id ||
                    null);
              }
            }
          } catch (e) {
            console.warn(`Refund for ${intentId}: invoice lookup failed`, e);
          }
        }
        if (!registrationId) {
          const sessions = await stripe.checkout.sessions.list({
            payment_intent: intentId,
            limit: 1,
          });
          if (sessions.data.length > 0) {
            const { data: bySession } = await supabase
              .from("registrations")
              .select("id")
              .eq("stripe_session_id", sessions.data[0].id)
              .maybeSingle();
            registrationId = bySession?.id ?? null;
          }
        }
        if (!registrationId) {
          console.warn(`Refund for ${intentId}: no registration found`);
          break;
        }
        // A refunded no-show fee: recorded on its own columns, leaving the
        // registration's lesson payments (refunded_at, payment_status) alone.
        if (noShowFee) {
          const { error: feeErr } = await supabase
            .from("registrations")
            .update({
              no_show_fee_refunded_amount: charge.amount_refunded,
              ...(charge.amount_refunded >= charge.amount
                ? { no_show_fee_status: "refunded" }
                : {}),
            })
            .eq("id", registrationId)
            .eq("no_show_fee_intent_id", intentId);
          if (feeErr) throw feeErr;
          break;
        }
        // A refunded catch-up fee is not the sign-up's money: in full, the fee
        // reads "refunded"; payment_status and the refund columns of the
        // course stay as they are. Only when this payment is the one that
        // settled it (its paid_at is the fee's): a second payment refunded
        // after the fee was paid in cash leaves the fee paid. A refund that
        // arrives before the payment is recorded changes nothing here; the
        // payment is then recorded as refunded (recordCatchUpPayment).
        // Partial refunds of the fee are not tracked (the row keeps the full
        // amount); the owner sees them in Stripe.
        if (catchUpFee) {
          if (charge.amount_refunded >= charge.amount) {
            const { data: feeRow, error: rowErr } = await supabase
              .from("registration_payments")
              .select("paid_at")
              .eq("registration_id", registrationId)
              .eq("kind", CATCH_UP_KIND)
              .eq("stripe_ref", intentId)
              .maybeSingle();
            if (rowErr) throw rowErr;
            if (feeRow?.paid_at) {
              const { error: feeErr } = await supabase
                .from("registrations")
                .update({ catch_up_fee_status: "refunded" })
                .eq("id", registrationId)
                .eq("catch_up_fee_status", "paid")
                .eq("catch_up_fee_paid_at", feeRow.paid_at);
              if (feeErr) throw feeErr;
            }
          }
          break;
        }
        // A partial refund keeps the registration paid and records the amount;
        // only a full refund is "refunded". Amounts are Stripe minor units,
        // like the admin refund. The admin refund already wrote these fields
        // when it started the refund, so this is idempotent for it.
        // One month paid from the student's account is never the whole
        // sign-up: refunding it records the amount and keeps the sign-up paid.
        // One subscription month is not the whole sign-up either.
        const fullyRefunded =
          !monthPayment &&
          !invoiceCharge &&
          charge.amount_refunded >= charge.amount;
        // refunded_amount is the sum over every refunded charge, kept per
        // charge in refunded_by_charge (audit A8: each event used to
        // overwrite it with its own charge's amount).
        const { data: ledgerRow, error: ledgerErr } = await supabase
          .from("registrations")
          .select("refunded_by_charge, refunded_amount")
          .eq("id", registrationId)
          .maybeSingle();
        if (ledgerErr) throw ledgerErr;
        let stored = ledgerRow?.refunded_by_charge ?? {};
        // A row refunded before the ledger existed: its old total belongs to
        // another charge only when this one is a month (a one-time payment
        // has a single charge, whose amount_refunded already includes it).
        if (
          (monthPayment || invoiceCharge) &&
          Object.keys(stored).length === 0 &&
          Number(ledgerRow?.refunded_amount) > 0
        )
          stored = { legacy: Number(ledgerRow?.refunded_amount) };
        const { ledger, total } = mergeChargeRefund(
          stored,
          charge.id,
          charge.amount_refunded,
        );
        const { error: refundErr } = await supabase
          .from("registrations")
          .update({
            refunded_amount: total,
            refunded_by_charge: ledger,
            refunded_at: new Date(event.created * 1000).toISOString(),
            ...(fullyRefunded ? { payment_status: "refunded" } : {}),
          })
          .eq("id", registrationId);
        if (refundErr) throw refundErr;
        break;
      }

      default:
        console.log(`Unhandled event type: ${event.type}`);
    }

    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Webhook processing error";
    console.error("Webhook handler error:", message);
    // Release the claim so Stripe's retry is processed instead of skipped.
    if (claimed) {
      const { error: releaseErr } = await supabase
        .from("stripe_events")
        .delete()
        .eq("id", event.id);
      if (releaseErr)
        console.error(
          `Event ${event.id}: could not release the idempotency claim`,
          releaseErr,
        );
    }
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});

// An invoice's subscription moved across Stripe API versions: before basil
// it is `invoice.subscription` (an id, or the object when expanded); from
// 2025-03-31.basil it is `invoice.parent.subscription_details.subscription`.
// Both are read, so the webhook works whichever version sends the event.
type InvoiceShape = {
  subscription?: string | { id?: string } | null;
  subscription_details?: { metadata?: Record<string, string> | null } | null;
  parent?: {
    subscription_details?: {
      subscription?: string | { id?: string } | null;
      metadata?: Record<string, string> | null;
    } | null;
  } | null;
};

/** The subscription an invoice belongs to, in either API shape. */
function invoiceSubscriptionId(inv: Stripe.Invoice): string | null {
  const shape = inv as unknown as InvoiceShape;
  const sub =
    shape.parent?.subscription_details?.subscription ?? shape.subscription;
  if (!sub) return null;
  return typeof sub === "string" ? sub : (sub.id ?? null);
}

/** The subscription's metadata as the invoice carries it, in either shape. */
function invoiceSubscriptionMetadata(
  inv: Stripe.Invoice,
): Record<string, string> {
  const shape = inv as unknown as InvoiceShape;
  return (
    shape.parent?.subscription_details?.metadata ??
    shape.subscription_details?.metadata ??
    {}
  );
}

/** Whether this is the invoice the subscription was created with (the sign-up). */
const isSignupInvoice = (inv: Stripe.Invoice) =>
  inv.billing_reason === "subscription_create";

/**
 * Months one paid invoice covers: the sign-up invoice of a subscription
 * that follows the course pays its signup_months (months 1 to the one
 * joined in, owner 2 Dec 2026; at most the course's months), every other
 * monthly invoice one.
 */
function invoiceMonths(inv: Stripe.Invoice): number {
  if (!isSignupInvoice(inv)) return 1;
  const meta = invoiceSubscriptionMetadata(inv);
  const n = Number.parseInt(String(meta.signup_months ?? ""), 10);
  const total = Number.parseInt(String(meta.months_total ?? ""), 10);
  // The database holds at most 60 months a row.
  const most = Number.isFinite(total) && total >= 1 ? Math.min(total, 60) : 60;
  return Number.isFinite(n) && n >= 1 && n <= most ? n : 1;
}

/**
 * Invoices in the order Stripe made them (it lists the newest first): the
 * sign-up's first, then the months in order.
 */
function oldestFirst(list: Stripe.Invoice[]): Stripe.Invoice[] {
  return [...list].sort((a, b) => (a.created ?? 0) - (b.created ?? 0));
}

/** Months covered by a list of paid invoices. */
function monthsInInvoices(list: Stripe.Invoice[]): number {
  return list.reduce((sum, inv) => sum + invoiceMonths(inv), 0);
}

/** A paid Stripe invoice as the month(s) of online payment it covers. */
function invoiceAsPayment(inv: Stripe.Invoice) {
  const paidAt = inv.status_transitions?.paid_at ?? inv.created;
  const firstMonth = Number.parseInt(
    String(invoiceSubscriptionMetadata(inv).first_month ?? ""),
    10,
  );
  return {
    ref: inv.id ?? `invoice-${paidAt}`,
    amountLei: (inv.amount_paid ?? 0) / 100,
    paidAt: new Date(paidAt * 1000).toISOString(),
    months: invoiceMonths(inv),
    // A sign-up made before 2 Dec 2026 that joined a group under way paid
    // from the month joined (first_month above 1): recorded as it was sold,
    // the months before granted. New sign-ups pay from month 1 and carry
    // first_month 1, so nothing is granted for them.
    ...(isSignupInvoice(inv) && Number.isFinite(firstMonth) && firstMonth > 1
      ? { startsAtMonth: firstMonth }
      : {}),
  };
}
