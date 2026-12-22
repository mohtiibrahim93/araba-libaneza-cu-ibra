/**
 * Payment scenarios against a throwaway local Supabase stack and Stripe TEST
 * mode (docs/E2E_PAYMENTS.md). Each scenario seeds its own group and sign-up,
 * calls the edge functions as the website does, pays with Stripe's test
 * PaymentMethods, waits for the webhook (forwarded by `stripe listen`) and
 * checks the database through the service role.
 *
 * The functions make their own Stripe customers (found or created by
 * email); every customer of the run's addresses is deleted at the end, which
 * cancels its subscriptions. Test clocks cannot be used: Stripe leaves
 * customers on a test clock out of customers.list, so the functions would
 * never use them.
 */
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  groupFullCourseUnitAmount,
  groupMonthlyUnitAmount,
  groupMonthsFor,
} from "../../supabase/functions/_shared/prices";
import { e2eEnv } from "../lib/env";
import {
  confirmIntent,
  deleteRunCustomers,
  intentIdFromSecret,
  rememberCustomerEmail,
  signatureHeader,
  stripe,
} from "../lib/stripe";
import {
  callFunction,
  confirmedUser,
  db,
  expectStatus,
  registration,
} from "../lib/supabase";
import { seedGroup, seedGroupSignup, trialSlot } from "../lib/seed";
import { pick, waitFor } from "../lib/wait";

const MONTHLY = groupMonthlyUnitAmount("A1", "online");
const FULL_COURSE = groupFullCourseUnitAmount("A1", "online");
const A1_MONTHS = groupMonthsFor("A1");

const SHOWN = [
  "payment_status",
  "months_paid",
  "subscription_status",
  "lead_status",
  "refunded_amount",
  "refunded_by_charge",
  "trial_booking_error",
];

function email(label: string): string {
  return `e2e-${e2eEnv().runId}-${label}@example.com`.toLowerCase();
}

async function payments(registrationId: string) {
  const { data, error } = await db()
    .from("registration_payments")
    .select("kind, method, amount_lei, month_from, month_to, stripe_ref")
    .eq("registration_id", registrationId)
    .order("month_from");
  if (error) throw new Error(`payments not read: ${error.message}`);
  return data ?? [];
}

/** Waits until the registration shows what the webhook should have written. */
function waitForRow(
  what: string,
  registrationId: string,
  done: (row: Record<string, unknown>) => boolean,
  timeoutMs = 90_000,
) {
  return waitFor(what, () => registration(registrationId), done, {
    timeoutMs,
    show: (row) => JSON.stringify(pick(row, SHOWN)),
  });
}

interface MonthlySignup {
  registrationId: string;
  token: string;
  subscriptionId: string;
  intentId: string;
  startDate: string;
}

/** A group sign-up on the monthly plan, up to the card form (create-subscription). */
async function monthlySignup(label: string): Promise<MonthlySignup> {
  const address = email(label);
  const group = await seedGroup(label);
  const registrationId = await seedGroupSignup({
    email: address,
    name: `E2E ${label}`,
    cohortId: group.id,
    plan: "monthly",
  });
  const token = await confirmedUser(address);
  rememberCustomerEmail(address);
  const res = await callFunction(
    "create-subscription",
    { email: address, name: `E2E ${label}`, registrationId, earlyStart: false },
    token,
  );
  expectStatus("create-subscription", res, 200);
  expect(
    res.body.amount,
    "first invoice = one month (group starts in 20 days)",
  ).toBe(MONTHLY);
  const row = await registration(registrationId);
  expect(row["payment_status"], "after create-subscription").toBe("pending");
  return {
    registrationId,
    token,
    subscriptionId: res.body.subscriptionId,
    intentId: intentIdFromSecret(res.body.clientSecret),
    startDate: group.startDate,
  };
}

/** monthlySignup, then the card (pm_card_visa) and the webhook's invoice.paid. */
async function paidMonthly(label: string): Promise<MonthlySignup> {
  const signup = await monthlySignup(label);
  const confirmed = await confirmIntent(signup.intentId, "pm_card_visa");
  if (!confirmed.ok) throw new Error(`test card refused: ${confirmed.code}`);
  await waitForRow(
    "invoice.paid to mark the sign-up paid with months_paid 1",
    signup.registrationId,
    (r) => r["payment_status"] === "paid" && r["months_paid"] === 1,
  );
  return signup;
}

describe.sequential("payments", () => {
  beforeAll(() => {
    e2eEnv();
  });
  afterAll(async () => {
    await deleteRunCustomers();
  });

  let monthly: MonthlySignup | null = null;

  test("a. group monthly subscription: first invoice paid → registration paid, months_paid 1, month 1 recorded", async () => {
    monthly = await paidMonthly("a-monthly");
    const row = await registration(monthly.registrationId);
    expect(row["stripe_subscription_id"]).toBe(monthly.subscriptionId);
    expect(row["lead_status"]).toBe("converted");
    expect(["trialing", "active"]).toContain(row["subscription_status"]);
    expect(row["months_total"]).toBe(A1_MONTHS);
    const rows = await waitFor(
      "the month-1 payment row",
      () => payments(monthly!.registrationId),
      (list) => list.length === 1,
    );
    expect(rows[0]).toMatchObject({
      kind: "month",
      method: "card_online",
      month_from: 1,
      month_to: 1,
    });
    expect(Number(rows[0]!.amount_lei)).toBe(MONTHLY / 100);
  });

  test("a2. next month charged (Stripe's course-anniversary charge, brought forward with trial_end=now) → months_paid 2", async () => {
    if (!monthly)
      throw new Error("depends on scenario a, which did not finish");
    // By design the month paid at sign-up runs as Stripe's "trial" and
    // month 2 is charged at trial_end, the course's first anniversary
    // (create-subscription, group-billing-timing.ts). A test clock cannot
    // move that date here (the function's customer is not on a clock), so
    // the run asks Stripe to end the trial now: the same charge, the same
    // invoice.paid, a few weeks early.
    await stripe("POST", `/subscriptions/${monthly.subscriptionId}`, {
      trial_end: "now",
      proration_behavior: "none",
    });
    await waitForRow(
      "invoice.paid for month 2",
      monthly.registrationId,
      (r) => r["months_paid"] === 2 && r["payment_status"] === "paid",
      120_000,
    );
    const row = await registration(monthly.registrationId);
    expect(row["subscription_status"]).toBe("active");
    const rows = await waitFor(
      "the month-2 payment row",
      () => payments(monthly!.registrationId),
      (list) => list.length === 2,
    );
    expect(rows.map((r) => [r.kind, r.month_from, r.month_to])).toEqual([
      ["month", 1, 1],
      ["month", 2, 2],
    ]);
    expect(rows.map((r) => Number(r.amount_lei))).toEqual([
      MONTHLY / 100,
      MONTHLY / 100,
    ]);
  });

  test("b. group pay-in-full → paid, one 'full' payment row for the whole course", async () => {
    const address = email("b-full");
    const group = await seedGroup("b-full");
    const registrationId = await seedGroupSignup({
      email: address,
      name: "E2E b-full",
      cohortId: group.id,
      plan: "full",
    });
    const token = await confirmedUser(address);
    rememberCustomerEmail(address);
    const res = await callFunction(
      "create-payment-intent",
      {
        courseType: "group",
        email: address,
        name: "E2E b-full",
        registrationId,
        quantity: 1,
      },
      token,
    );
    expectStatus("create-payment-intent", res, 200);
    expect(res.body.amount, "whole course with the upfront discount").toBe(
      FULL_COURSE,
    );
    const confirmed = await confirmIntent(
      res.body.paymentIntentId,
      "pm_card_visa",
    );
    if (!confirmed.ok) throw new Error(`test card refused: ${confirmed.code}`);
    await waitForRow(
      "payment_intent.succeeded to mark the sign-up paid",
      registrationId,
      (r) => r["payment_status"] === "paid",
    );
    const row = await registration(registrationId);
    expect(row["stripe_session_id"]).toBe(res.body.paymentIntentId);
    expect(row["lead_status"]).toBe("converted");
    const rows = await waitFor(
      "the full-course payment row",
      () => payments(registrationId),
      (list) => list.length === 1,
    );
    expect(rows[0]).toMatchObject({
      kind: "full",
      method: "card_online",
      month_from: 1,
      month_to: A1_MONTHS,
      stripe_ref: res.body.paymentIntentId,
    });
    expect(Number(rows[0]!.amount_lei)).toBe(FULL_COURSE / 100);
  });

  test("c. free trial card setup → card_saved and the trial booked (hosted page's completion sent as a signed event)", async () => {
    const address = email("c-trial");
    // The trial form (useTrialRegistration) creates the lead anonymously.
    const lead = await callFunction("trial-registration", {
      form_type: "trial",
      name: "E2E Trial",
      email: address,
      phone: "+40712345678",
      format: "online",
      language: "ro",
    });
    expectStatus("trial-registration", lead, 200);
    const registrationId: string = lead.body.id;
    const token = await confirmedUser(address);
    rememberCustomerEmail(address);
    const startAt = trialSlot();
    const res = await callFunction(
      "create-checkout-session",
      {
        registrationId,
        setup: true,
        email: address,
        booking: {
          event_type: "trial",
          start_at: startAt,
          format: "online",
          language: "ro",
        },
      },
      token,
    );
    expectStatus("create-checkout-session (setup)", res, 200);
    const session = await stripe(
      "GET",
      `/checkout/sessions/${res.body.sessionId}`,
    );
    expect(session["mode"]).toBe("setup");
    // The customer the function found or made for this email.
    const customerId: string = session["customer"];
    const customer = await stripe("GET", `/customers/${customerId}`);
    expect(customer["email"]).toBe(address);

    // Stripe's hosted page needs a browser; what it does on submit is save
    // the card through a SetupIntent. That part is real (pm_card_visa) ...
    const setupIntent = await stripe("POST", "/setup_intents", {
      customer: customerId,
      payment_method: "pm_card_visa",
      payment_method_types: ["card"],
      usage: "off_session",
      confirm: true,
    });
    expect(setupIntent["status"]).toBe("succeeded");
    // ... and the completion event is the session as Stripe sends it, signed
    // with the same secret `stripe listen` uses.
    const event = {
      id: `evt_e2e_${e2eEnv().runId}_trial`,
      object: "event",
      api_version: "2025-08-27.basil",
      created: Math.floor(Date.now() / 1000),
      livemode: false,
      pending_webhooks: 1,
      request: { id: null, idempotency_key: null },
      type: "checkout.session.completed",
      data: {
        object: {
          ...session,
          status: "complete",
          setup_intent: setupIntent["id"],
        },
      },
    };
    const payload = JSON.stringify(event);
    const delivered = await fetch(
      `${e2eEnv().supabaseUrl}/functions/v1/stripe-webhook`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "stripe-signature": signatureHeader(payload, e2eEnv().webhookSecret),
        },
        body: payload,
      },
    );
    expect(delivered.status, await delivered.clone().text()).toBe(200);

    const row = await waitForRow(
      "the webhook to record the saved card",
      registrationId,
      (r) => r["payment_status"] === "card_saved",
    );
    expect(row["stripe_session_id"]).toBe(session["id"]);
    expect(row["card_fingerprint"], "card fingerprint recorded").toBeTruthy();
    expect(row["trial_booking_error"]).toBeNull();
    const { data: bookings, error } = await db()
      .from("bookings")
      .select("event_type_slug, start_at, status, google_event_id")
      .eq("registration_id", registrationId);
    if (error) throw new Error(`bookings not read: ${error.message}`);
    expect(bookings, "exactly one trial booking").toHaveLength(1);
    expect(bookings![0]).toMatchObject({
      event_type_slug: "trial",
      status: "confirmed",
    });
    expect(new Date(bookings![0]!.start_at as string).toISOString()).toBe(
      startAt,
    );
  });

  test("d. refund of one subscription month (Stripe API, as from the dashboard) → refunded_by_charge / refunded_amount, sign-up stays paid", async () => {
    const signup = await paidMonthly("d-refund");
    const sub = await stripe("GET", `/subscriptions/${signup.subscriptionId}`);
    const invoiceId: string =
      typeof sub["latest_invoice"] === "string"
        ? sub["latest_invoice"]
        : sub["latest_invoice"]["id"];
    const invoicePayments = await stripe("GET", "/invoice_payments", {
      invoice: invoiceId,
    });
    const intentId: string =
      invoicePayments["data"]?.[0]?.payment?.payment_intent;
    if (!intentId)
      throw new Error(`no PaymentIntent found for invoice ${invoiceId}`);
    const intent = await stripe("GET", `/payment_intents/${intentId}`);
    const chargeId: string = intent["latest_charge"];
    await stripe("POST", "/refunds", {
      charge: chargeId,
      reason: "requested_by_customer",
    });
    const row = await waitForRow(
      "charge.refunded to record the month's refund",
      signup.registrationId,
      (r) => Number(r["refunded_amount"]) === MONTHLY,
    );
    expect(row["refunded_by_charge"]).toEqual({ [chargeId]: MONTHLY });
    expect(row["refunded_at"]).toBeTruthy();
    // AGENTS.md: payment_status tracks the money of the whole sign-up; one
    // subscription month refunded is not the sign-up refunded.
    expect(row["payment_status"]).toBe("paid");
  });

  test("e. student cancels (Contul meu) → subscription ends at the end of the paid period", async () => {
    const signup = await paidMonthly("e-cancel");
    const preview = await callFunction(
      "student-cancel",
      { action: "preview", registrationId: signup.registrationId, lang: "ro" },
      signup.token,
    );
    expectStatus("student-cancel preview", preview, 200);
    const kind = preview.body.options?.withdrawalUntil
      ? "withdrawal"
      : preview.body.options?.cancel
        ? "cancellation"
        : null;
    if (!kind)
      throw new Error(
        `no cancel option offered: ${JSON.stringify(preview.body.options)}`,
      );
    const request = await callFunction(
      "student-cancel",
      {
        action: "request",
        registrationId: signup.registrationId,
        kind,
        confirm: true,
        name: "E2E e-cancel",
        lang: "ro",
      },
      signup.token,
    );
    expectStatus("student-cancel request", request, 200);
    const sub = await stripe("GET", `/subscriptions/${signup.subscriptionId}`);
    const periodEnd: number = sub["items"]["data"][0]["current_period_end"];
    expect(sub["cancel_at"], "cancel_at = end of the period already paid").toBe(
      periodEnd,
    );
    expect(["trialing", "active"]).toContain(sub["status"]);
    const { data: requests } = await db()
      .from("cancellation_requests")
      .select("kind, subscription_stopped_at")
      .eq("registration_id", signup.registrationId);
    expect(requests).toHaveLength(1);
    expect(requests![0]!.kind).toBe(kind);
    expect(requests![0]!.subscription_stopped_at).toBeTruthy();
    const row = await registration(signup.registrationId);
    expect(row["payment_status"], "the month paid stays paid").toBe("paid");
  });

  test("f. first invoice declined (pm_card_chargeDeclined) → payment_status 'failed', not past_due", async () => {
    const signup = await monthlySignup("f-declined");
    const confirmed = await confirmIntent(
      signup.intentId,
      "pm_card_chargeDeclined",
    );
    expect(confirmed.ok, "the test card must be declined").toBe(false);
    const row = await waitForRow(
      "invoice.payment_failed to mark the attempt failed",
      signup.registrationId,
      (r) => r["payment_status"] !== "pending",
    );
    expect(row["payment_status"]).toBe("failed");
    expect(row["months_paid"]).toBe(0);
  });

  test("g. a second payment on a sign-up already paid → refused with 409 by every payment function", async () => {
    const address = email("g-second");
    const group = await seedGroup("g-second");
    const registrationId = await seedGroupSignup({
      email: address,
      name: "E2E g-second",
      cohortId: group.id,
      plan: "full",
    });
    const token = await confirmedUser(address);
    rememberCustomerEmail(address);
    const first = await callFunction(
      "create-payment-intent",
      {
        courseType: "group",
        email: address,
        name: "E2E g-second",
        registrationId,
        quantity: 1,
      },
      token,
    );
    expectStatus("create-payment-intent (first)", first, 200);
    const confirmed = await confirmIntent(
      first.body.paymentIntentId,
      "pm_card_visa",
    );
    if (!confirmed.ok) throw new Error(`test card refused: ${confirmed.code}`);
    await waitForRow(
      "the first payment",
      registrationId,
      (r) => r["payment_status"] === "paid",
    );

    const again = {
      "create-payment-intent": await callFunction(
        "create-payment-intent",
        {
          courseType: "group",
          email: address,
          name: "E2E g-second",
          registrationId,
          quantity: 1,
        },
        token,
      ),
      "create-subscription": await callFunction(
        "create-subscription",
        {
          email: address,
          name: "E2E g-second",
          registrationId,
          changePlan: "monthly",
        },
        token,
      ),
      "create-checkout-session": await callFunction(
        "create-checkout-session",
        { registrationId, email: address },
        token,
      ),
    };
    for (const [name, res] of Object.entries(again))
      expectStatus(`${name} (second)`, res, 409);
    const row = await registration(registrationId);
    expect(row["payment_status"]).toBe("paid");
    expect(row["plan"], "a refused second attempt changes nothing").toBe(
      "full",
    );
  });

  test("h. no real side effects: no email sent, no calendar event made", async () => {
    const { count: sent, error } = await db()
      .from("email_send_log")
      .select("id", { count: "exact", head: true })
      .eq("status", "sent");
    if (error) throw new Error(`email_send_log not read: ${error.message}`);
    expect(sent, "emails sent").toBe(0);
    const { count: synced } = await db()
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .not("google_event_id", "is", null);
    expect(synced, "bookings with a Google Calendar event").toBe(0);
  });
});
