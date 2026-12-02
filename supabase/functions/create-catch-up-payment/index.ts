// Pay the catch-up fee by card (owner, 2 Dec 2026).
//
// A group student who missed lessons without a good reason owes a one-time
// catch-up fee (CATCH_UP_FEE_LEI, 200 lei), once the owner has marked it in
// the admin ("Recuperare 200 lei de plătit"). They can pay it in cash or by
// transfer to the owner, or by card from "Contul meu": this function
// prepares that card payment, ONE PaymentIntent for the fee, and the Stripe
// webhook records it as a "catch_up" payment row and marks the fee paid
// (_shared/catch-up-fee.ts decides who may pay and how much).
//
// Like create-month-payment it never writes to the sign-up: payment_status,
// the months and the seat belong to the course's own money (AGENTS.md), and
// a payment started and abandoned must change nothing.
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { buildCorsHeaders } from "../_shared/cors.ts";
import { verifiedRegistrationOwner } from "../_shared/verified-registration-owner.ts";
import { withdrawnPaymentError } from "../_shared/group-enrolment.ts";
import {
  CATCH_UP_KIND,
  CATCH_UP_PURPOSE,
  catchUpPaymentCheck,
  catchUpPaymentInFlight,
  type CatchUpRefusal,
} from "../_shared/catch-up-fee.ts";

/** A Stripe payment the student can still finish. */
const OPEN_STATES = [
  "requires_payment_method",
  "requires_confirmation",
  "requires_action",
];

/** How long a payment that went through may take to show as paid. */
const RECORDING_WINDOW_MS = 60 * 60 * 1000;

/** Why there is nothing to pay, in both languages (the page has its own text). */
const REFUSALS: Record<CatchUpRefusal, string> = {
  not_group:
    "Recuperarea se plătește doar la cursurile de grup. / The catch-up is paid only on group courses.",
  withdrawn:
    "Înscrierea nu mai este activă. / This sign-up is no longer active.",
  not_owed:
    "Nu este nimic de plătit pentru recuperare. / There is nothing to pay for the catch-up.",
};

/** What the student's bank statement and Stripe receipt say it was. */
const DESCRIPTION = {
  ro: "Recuperarea lecțiilor pierdute",
  en: "Catch-up for missed lessons",
} as const;

serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  try {
    const body = await req.json().catch(() => null);
    const registrationId = body?.registrationId;
    if (
      typeof registrationId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        registrationId,
      )
    ) {
      return json({ error: "registrationId is required" }, 400);
    }
    const lang: "ro" | "en" = body?.lang === "en" ? "en" : "ro";

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );
    const { data: reg, error: regErr } = await supabaseAdmin
      .from("registrations")
      .select(
        "id, form_type, payment_status, email, name, canceled_at, anonymized_at, catch_up_fee_status",
      )
      .eq("id", registrationId)
      .maybeSingle();

    // Only the student: signed in, with the sign-up's own confirmed address.
    if (
      regErr ||
      !reg ||
      !(await verifiedRegistrationOwner(req, reg, supabaseAdmin.auth))
    ) {
      return json({ error: "Registration not found" }, 404);
    }

    // A withdrawal or cancellation sent from "Contul meu" ends payments here
    // too, like every other path that takes money for a sign-up.
    const withdrawn = await withdrawnPaymentError(supabaseAdmin, reg.id);
    if (withdrawn) {
      return json({ error: withdrawn, code: "withdrawn" }, 409);
    }

    const check = catchUpPaymentCheck(reg);
    if (!check.ok) {
      return json({ error: REFUSALS[check.reason], code: check.reason }, 409);
    }

    // The fee payments already recorded: a card payment that went through a
    // moment ago and is not among them yet is still being recorded.
    const { data: rows, error: rowsErr } = await supabaseAdmin
      .from("registration_payments")
      .select("stripe_ref")
      .eq("registration_id", reg.id)
      .eq("kind", CATCH_UP_KIND);
    if (rowsErr) throw new Error("Could not read the recorded payments");
    const recorded = new Set<string>(
      (rows ?? [])
        .map((r: { stripe_ref?: string | null }) => r.stripe_ref ?? "")
        .filter(Boolean),
    );

    const stripePublishableKey = Deno.env.get("STRIPE_PUBLISHABLE_KEY") || "";
    if (!stripePublishableKey.startsWith("pk_")) {
      throw new Error("Stripe publishable key is invalid.");
    }
    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") || "", {
      apiVersion: "2025-08-27.basil",
    });

    // The Stripe customer is the sign-up's own, verified email.
    const customerEmail: string = reg.email || "";
    let customerId: string | undefined;
    if (customerEmail) {
      const customers = await stripe.customers.list({
        email: customerEmail,
        limit: 1,
      });
      customerId =
        customers.data[0]?.id ??
        (
          await stripe.customers.create({
            email: customerEmail,
            name: reg.name || undefined,
          })
        ).id;
    }

    const currency = "ron";
    let intent: Stripe.PaymentIntent | null = null;
    if (customerId) {
      const recent = await stripe.paymentIntents.list({
        customer: customerId,
        limit: 20,
      });
      for (const pi of recent.data) {
        if (
          pi.metadata?.purpose !== CATCH_UP_PURPOSE ||
          pi.metadata?.registration_id !== reg.id
        )
          continue;
        // Paid within the last hour and not recorded yet (the webhook writes
        // it a few seconds after the payment): a second payment would charge
        // the student twice. The admin makes the same check before it
        // records the fee paid in cash (catchUpPaymentInFlight).
        if (
          catchUpPaymentInFlight(pi, reg.id, recorded, {
            withinMs: RECORDING_WINDOW_MS,
          })
        ) {
          return json(
            {
              error:
                "Plata recuperării a fost deja primită și se înregistrează. / The catch-up payment has already been received and is being recorded.",
              code: "processing",
            },
            409,
          );
        }
        if (!OPEN_STATES.includes(pi.status)) continue;
        // Never a second open payment for the same fee: the one already
        // open is handed back.
        if (
          !intent &&
          pi.amount === check.amountBani &&
          pi.currency === currency &&
          pi.client_secret
        ) {
          intent = pi;
          continue;
        }
        // Another open one (an earlier amount, or a duplicate): closed, so
        // it cannot be paid by mistake from a tab left open.
        try {
          await stripe.paymentIntents.cancel(pi.id);
        } catch (cancelErr) {
          console.warn(
            "old catch-up payment could not be cancelled:",
            cancelErr,
          );
        }
      }
    }

    if (!intent) {
      intent = await stripe.paymentIntents.create(
        {
          amount: check.amountBani,
          currency,
          customer: customerId,
          receipt_email: customerEmail || undefined,
          automatic_payment_methods: { enabled: true },
          description: DESCRIPTION[lang],
          metadata: {
            purpose: CATCH_UP_PURPOSE,
            course_type: "group",
            registration_id: reg.id,
          },
        },
        {
          // A double click within the same minute gets the same payment back.
          idempotencyKey: `cu_${reg.id}_${check.amountBani}_${Math.floor(Date.now() / 60000)}`,
        },
      );
    }

    return json({
      clientSecret: intent.client_secret,
      paymentIntentId: intent.id,
      amount: check.amountBani,
      currency,
      publishableKey: stripePublishableKey,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("create-catch-up-payment error:", message);
    return json({ error: PUBLIC_PAYMENT_ERROR }, 500);
  }
});

const PUBLIC_PAYMENT_ERROR =
  "Plata nu a putut fi pregătită. Încearcă din nou peste un minut sau scrie-ne pe WhatsApp. / The payment could not be prepared. Please try again in a minute or message us on WhatsApp.";
