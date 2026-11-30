import { groupEnrolmentError } from "../_shared/group-enrolment.ts";
import { earlyStartGate } from "../_shared/early-start.ts";
import { groupOwnPrice } from "../_shared/registration-plan.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { buildCorsHeaders, resolveReturnOrigin } from "../_shared/cors.ts";
import { verifiedRegistrationOwner } from "../_shared/verified-registration-owner.ts";
import {
  KIDS_DEPOSIT_SHARE,
  groupMonthlyUnitAmount,
  kidsDepositUnitAmount,
  privateDiscountFor,
  privateLessonUnitAmount,
} from "../_shared/prices.ts";

const COURSE_TYPES = ["group", "private"];

/** The children's course takes sign-ups and deposits only when this is true. */
const KIDS_COURSE_OPEN = false;

serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { courseType, email, name, registrationId, earlyStart } =
      await req.json();

    if (
      !courseType ||
      (!COURSE_TYPES.includes(courseType) && courseType !== "kids_deposit")
    ) {
      throw new Error("Invalid course type");
    }
    // Group/private amounts are derived from the registration row (level,
    // format, quantity persisted at submission time), so a registration is
    // mandatory for those flows.
    if (courseType !== "kids_deposit" && !registrationId) {
      throw new Error("registrationId is required");
    }
    // The children's course is not open (owner, 27 Oct 2026: notify-me only),
    // but its deposit was still payable, even without a registration (audit
    // P0-9). Flip KIDS_COURSE_OPEN when it opens; a deposit then needs a
    // registration like every other payment.
    if (
      courseType === "kids_deposit" &&
      (!KIDS_COURSE_OPEN || !registrationId)
    ) {
      return new Response(
        JSON.stringify({
          error: "Cursul pentru copii nu este deschis încă.",
          code: "kids_closed",
        }),
        {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 409,
        },
      );
    }

    // Validate registrationId format & state BEFORE talking to Stripe so an
    // unauthenticated caller can't disrupt an existing paid registration.
    let existingReg: {
      email: string | null;
      payment_status: string | null;
      stripe_session_id: string | null;
      form_type: string | null;
      level: string | null;
      format: string | null;
      quantity: number | null;
      language?: string | null;
    } | null = null;
    // The group's own monthly price, when the registration's group has one.
    let ownPrice: number | null = null;
    if (registrationId) {
      if (
        typeof registrationId !== "string" ||
        !/^[0-9a-f-]{36}$/i.test(registrationId)
      ) {
        return new Response(
          JSON.stringify({ error: "Invalid registrationId" }),
          {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
            status: 400,
          },
        );
      }
      const adminClient = createClient(
        Deno.env.get("SUPABASE_URL") ?? "",
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      );
      const { data: regRow } = await adminClient
        .from("registrations")
        .select(
          "id, email, created_at, payment_status, stripe_session_id, deposit_paid_at, deposit_session_id, form_type, level, cohort_id, format, quantity, lead_status, language",
        )
        .eq("id", registrationId)
        .maybeSingle();
      if (!regRow) {
        return new Response(
          JSON.stringify({ error: "Registration not found" }),
          {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
            status: 404,
          },
        );
      }
      // Verify control of the stored mailbox, not knowledge of its address.
      if (!(await verifiedRegistrationOwner(req, regRow, adminClient.auth))) {
        return new Response(
          JSON.stringify({
            error: "Sign in with your verified registration email to continue",
          }),
          {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
            status: 403,
          },
        );
      }
      const groupError = await groupEnrolmentError(adminClient, regRow);
      if (groupError)
        return new Response(JSON.stringify({ error: groupError }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      // The kids deposit is its own payment with its own marker
      // (deposit_paid_at / deposit_session_id), so it is checked against
      // those, never against the course's payment_status.
      const isDeposit = courseType === "kids_deposit";
      // "free": the owner gave it for free, so there is nothing to charge.
      // (A course already paid needs no seat deposit either.)
      if (
        regRow.payment_status === "paid" ||
        (regRow.payment_status === "free" && regRow.form_type !== "trial")
      ) {
        return new Response(JSON.stringify({ error: "Already paid" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 409,
        });
      }
      if (!isDeposit) {
        // A group that starts inside the 14-day withdrawal period is joined only
        // on the student's own request for the lessons to start in that time (the
        // box at checkout), so lessons held are paid if they withdraw (owner,
        // 17 Nov 2026; _shared/early-start.ts).
        const earlyStartRefusal = await earlyStartGate(
          adminClient,
          regRow,
          earlyStart,
        );
        if (earlyStartRefusal)
          return new Response(JSON.stringify(earlyStartRefusal), {
            status: 409,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
      }
      if (isDeposit && regRow.deposit_paid_at) {
        return new Response(JSON.stringify({ error: "Already paid" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 409,
        });
      }
      if (isDeposit ? regRow.deposit_session_id : regRow.stripe_session_id) {
        return new Response(
          JSON.stringify({ error: "Checkout already initiated" }),
          {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
            status: 409,
          },
        );
      }
      const expectedFormType =
        courseType === "kids_deposit" ? "kids" : courseType;
      if (regRow.form_type && regRow.form_type !== expectedFormType) {
        return new Response(JSON.stringify({ error: "Course type mismatch" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 400,
        });
      }
      existingReg = regRow;
      ownPrice = await groupOwnPrice(adminClient, regRow);
    }

    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") || "", {
      apiVersion: "2025-08-27.basil",
    });

    // The Stripe customer is the registration's own, verified email (audit
    // P1: it was matched by whatever email the browser sent, so one person's
    // payment could land on another person's Stripe customer).
    const customerEmail: string = existingReg?.email || email || "";
    // Check if customer exists
    let customerId: string | undefined;
    if (customerEmail) {
      const customers = await stripe.customers.list({
        email: customerEmail,
        limit: 1,
      });
      if (customers.data.length > 0) {
        customerId = customers.data[0].id;
      }
    }

    // Group/private amounts come from the server-side price table keyed by
    // the level + format on the registration row — the old fixed Stripe
    // price ID charged every group level the A1 rate. Private lessons take the
    // volume discount from _shared/prices.ts (-15% from 20 lessons).
    let lineItems;
    if (courseType === "kids_deposit") {
      // The deposit is a share of the month the family will actually be billed,
      // so an in-person seat holds a proportionally larger deposit.
      const depositBani = kidsDepositUnitAmount(existingReg?.format);
      const depositLei = Math.round(depositBani / 100);
      const pct = Math.round(KIDS_DEPOSIT_SHARE * 100);
      lineItems = [
        {
          price_data: {
            currency: "ron",
            product_data: {
              name: "Avans loc grupa Copii — Arabă Libaneză",
              description: `Avans rambursabil ${pct}% (${depositLei} LEI) pentru rezervarea locului în grupa de copii.`,
            },
            unit_amount: depositBani,
          },
          quantity: 1,
        },
      ];
    } else {
      const quantity = Math.max(
        1,
        Math.min(
          100,
          Number.parseInt(String(existingReg?.quantity ?? 1), 10) || 1,
        ),
      );
      const unitAmount =
        courseType === "group"
          ? groupMonthlyUnitAmount(
              existingReg?.level,
              existingReg?.format,
              ownPrice,
            )
          : privateLessonUnitAmount(existingReg?.format);
      // Only private lessons have a volume discount (20 -> -15%).
      // A `group && quantity >= 3 -> 0.9` branch used to live here, left over
      // from when a group "quantity" meant months; groups now always submit
      // quantity 1 and their upfront discount is groupFullCourseUnitAmount.
      const discountRate =
        courseType === "private" ? 1 - privateDiscountFor(quantity) : 1;
      const productName =
        courseType === "group"
          ? `Curs de grup Arabă Libaneză${existingReg?.level ? ` — nivel ${existingReg.level}` : ""}`
          : "Lecții private Arabă Libaneză";
      lineItems = [
        {
          price_data: {
            currency: "ron",
            product_data: { name: productName },
            unit_amount: Math.round(unitAmount * discountRate),
          },
          quantity,
        },
      ];
    }

    // Stripe's page in the visitor's language, like the other Checkout
    // sessions (create-checkout-session): the sign-up's.
    const locale: "ro" | "en" = existingReg?.language === "en" ? "en" : "ro";
    const session = await stripe.checkout.sessions.create(
      {
        customer: customerId,
        customer_email: customerId ? undefined : customerEmail || undefined,
        line_items: lineItems,
        mode: "payment",
        locale,
        success_url: `${resolveReturnOrigin(req)}/thank-you?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${resolveReturnOrigin(req)}/?payment=canceled`,
        metadata: {
          course_type: courseType,
          student_name: name || "",
          registration_id: registrationId || "",
        },
      },
      // Ties repeated calls for the same registration to the same session
      // instead of creating orphaned duplicate checkout sessions.
      registrationId
        ? { idempotencyKey: `cs_${registrationId}_${courseType}` }
        : undefined,
    );

    // Persist Stripe session id on the registration so the webhook can match it
    if (registrationId && existingReg) {
      const supabase = createClient(
        Deno.env.get("SUPABASE_URL") ?? "",
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      );
      // A deposit session is recorded apart and leaves payment_status alone:
      // that column tracks the course, which is still to be paid.
      const { error: updateError } =
        courseType === "kids_deposit"
          ? await supabase
              .from("registrations")
              .update({ deposit_session_id: session.id })
              .eq("id", registrationId)
              .is("deposit_session_id", null)
          : await supabase
              .from("registrations")
              .update({
                stripe_session_id: session.id,
                payment_status: "pending",
              })
              .eq("id", registrationId)
              .is("stripe_session_id", null)
              .neq("payment_status", "paid");
      if (updateError) {
        console.error(
          "Failed to attach stripe_session_id to registration:",
          updateError,
        );
      }
    }

    return new Response(
      JSON.stringify({ url: session.url, sessionId: session.id }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("Checkout error:", message);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});
