import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  cardStillNeeded,
  isFreeTrialCancellation,
  removeTrialCardIfUnneeded,
  trialCardPageText,
  trialWhenLabel,
} from "../../supabase/functions/_shared/trial-card";
import { loadEdgeHandler } from "./helpers/edge-handler";

/**
 * The free trial's saved card (owner, 29 Nov 2026): Stripe's card page says
 * what is booked, in the visitor's language; a free cancellation removes the
 * card from Stripe when nothing else needs it; a late one keeps it.
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const NOW = new Date("2026-11-29T10:00:00Z");

describe("Stripe's card page for a trial", () => {
  it("names the trial, its day and time in Bucharest, 0 lei, then the card rule from /trial", () => {
    // 16:00 UTC on 3 December is 18:00 in Bucharest.
    const ro = trialCardPageText("2026-12-03T16:00:00Z", "ro");
    expect(ro).toBe(
      "Lecție de probă gratuită, joi, 3 decembrie 2026, la 18:00 (ora României), 0 lei. Cardul doar îți ține locul, nu se încasează nimic. Poți anula sau reprograma gratuit cu cel puțin 24 de ore înainte. Dacă anulezi cu mai puțin de 24 de ore înainte, sau nu te prezinți, se încasează 150 lei, pentru că ora a fost rezervată pentru tine.",
    );
    const en = trialCardPageText("2026-12-03T16:00:00Z", "en");
    expect(en).toBe(
      "Free trial lesson, Thursday, 3 December 2026, at 18:00 (Romania time), 0 lei. Your card only holds the spot; nothing is charged. You can cancel or reschedule free of charge at least 24 hours before. If you cancel less than 24 hours before, or you do not show up, 150 lei is charged, because the time was kept for you.",
    );
    for (const t of [ro, en]) expect(t.length).toBeLessThanOrEqual(1200);
  });

  it("uses the words of the notice on /trial", () => {
    const notice = read("src/components/NativeScheduler.tsx").replace(
      /\s+/g,
      " ",
    );
    for (const phrase of [
      "Cardul doar îți ține locul, nu se încasează nimic.",
      "Poți anula sau reprograma gratuit cu cel puțin 24 de ore înainte.",
      "Your card only holds the spot; nothing is charged.",
    ])
      expect(notice).toContain(phrase);
  });

  it("keeps Bucharest time across the summer change", () => {
    expect(trialWhenLabel("2027-07-01T15:00:00Z", "ro")).toBe(
      "joi, 1 iulie 2027, la 18:00 (ora României)",
    );
  });

  it("every hosted Checkout page gets the visitor's language; the trial one gets the summary", () => {
    const src = read("supabase/functions/create-checkout-session/index.ts");
    expect(src.split("          locale,").length - 1).toBe(3);
    expect(src).toContain(
      '(bookingMeta.booking_language || reg.language) === "en" ? "en" : "ro"',
    );
    expect(src).toContain("custom_text: { submit: { message: summary } }");
  });

  it("the kids deposit (create-checkout) too, from the sign-up's language", () => {
    const src = read("supabase/functions/create-checkout/index.ts");
    expect(src).toContain(
      'const locale: "ro" | "en" = existingReg?.language === "en" ? "en" : "ro";',
    );
    expect(src).toMatch(/mode: "payment",\s*locale,/);
    expect(src).toMatch(/\.select\(\s*"[^"]*, language",/);
  });
});

describe("which trial cancellations are free", () => {
  const free = (startAt: string, lateByStudent = false, slug = "trial") =>
    isFreeTrialCancellation({
      eventTypeSlug: slug,
      startAt,
      lateByStudent,
      now: NOW,
    });

  it("24 hours or more before, not counted as late", () => {
    expect(free("2026-11-30T10:00:00Z")).toBe(true);
    expect(free("2026-12-05T10:00:00Z")).toBe(true);
    expect(free("2026-11-30T09:59:00Z")).toBe(false);
    expect(free("2026-12-05T10:00:00Z", true)).toBe(false);
    expect(free("2026-12-05T10:00:00Z", false, "paid")).toBe(false);
  });
});

describe("whether the card is still needed", () => {
  const cancelled = {
    id: "b1",
    registration_id: "t1",
    status: "cancelled",
    end_at: "2026-12-05T11:00:00Z",
    event_type_slug: "trial",
    trial_outcome: null,
  };
  const trialReg = { id: "t1", payment_status: "card_saved" };
  const need = (over: {
    bookings?: object[];
    registrations?: object[];
    stripe?: string[];
  }) =>
    cardStillNeeded({
      cancelledBookingId: "b1",
      bookings: [cancelled, ...((over.bookings ?? []) as never[])],
      registrations: [trialReg, ...((over.registrations ?? []) as never[])],
      stripeSubscriptionStatuses: over.stripe ?? [],
      now: NOW,
    });

  it("not when the trial was all there was", () => {
    expect(need({})).toBeNull();
    // Past or cancelled lessons and finished courses need no card.
    expect(
      need({
        bookings: [
          { id: "b0", status: "completed", end_at: "2026-10-01T10:00:00Z" },
          { id: "b2", status: "cancelled", end_at: "2026-12-10T10:00:00Z" },
        ],
        registrations: [
          { id: "g0", payment_status: "paid", subscription_status: "canceled" },
        ],
        stripe: ["canceled", "incomplete_expired"],
      }),
    ).toBeNull();
  });

  it("when another lesson is booked from now on", () => {
    expect(
      need({
        bookings: [
          { id: "b2", status: "confirmed", end_at: "2026-12-10T11:00:00Z" },
        ],
      }),
    ).toBe("upcoming_booking");
  });

  it("when a lost trial's fee may still be charged", () => {
    expect(
      need({
        bookings: [
          {
            id: "b0",
            registration_id: "t0",
            status: "completed",
            end_at: "2026-10-01T10:00:00Z",
            event_type_slug: "trial",
            trial_outcome: "lost",
          },
        ],
        registrations: [{ id: "t0", payment_status: "card_saved" }],
      }),
    ).toBe("no_show_fee");
    expect(
      need({
        bookings: [
          {
            id: "b0",
            registration_id: "t0",
            status: "completed",
            end_at: "2026-10-01T10:00:00Z",
            event_type_slug: "trial",
            trial_outcome: "lost",
          },
        ],
        registrations: [
          {
            id: "t0",
            payment_status: "card_saved",
            no_show_fee_status: "paid",
          },
        ],
      }),
    ).toBeNull();
  });

  it("when a sign-up is unpaid or being paid", () => {
    for (const payment_status of ["unpaid", "pending"])
      expect(need({ registrations: [{ id: "g1", payment_status }] })).toBe(
        "unpaid_registration",
      );
  });

  it("when a card subscription is live, in the database or in Stripe", () => {
    expect(
      need({
        registrations: [
          { id: "g1", payment_status: "paid", subscription_status: "trialing" },
        ],
      }),
    ).toBe("live_subscription");
    for (const s of ["active", "trialing", "past_due", "unpaid"])
      expect(need({ stripe: [s] })).toBe("live_subscription");
  });
});

// ---------------------------------------------------------------------------
// Removing it, with Stripe and the database stubbed
// ---------------------------------------------------------------------------
function fakeDb(tables: Record<string, Record<string, unknown>[]>) {
  return {
    from: (table: string) => {
      const q: Record<string, unknown> = {
        select: () => q,
        ilike: () => q,
        is: () => q,
        then: (ok: (v: unknown) => void) =>
          ok({ data: tables[table] ?? [], error: null }),
      };
      return q;
    },
  };
}
function fakeStripe(over: { subs?: string[]; fail?: boolean } = {}) {
  const detached: string[] = [];
  return {
    detached,
    checkout: {
      sessions: {
        retrieve: async () => ({ mode: "setup", customer: "cus_trial" }),
      },
    },
    customers: {
      list: async () => ({ data: [] }),
      listPaymentMethods: async () => ({
        data: [{ id: "pm_card" }],
      }),
    },
    subscriptions: {
      list: async () => ({
        data: (over.subs ?? []).map((status) => ({ status })),
      }),
    },
    paymentMethods: {
      detach: async (id: string) => {
        if (over.fail) throw new Error("Stripe is down");
        detached.push(id);
      },
    },
  };
}
const booking = {
  id: "b1",
  registration_id: "t1",
  student_email: "student@example.test",
};
const tables = () => ({
  bookings: [
    {
      id: "b1",
      status: "cancelled",
      end_at: "2026-12-05T11:00:00Z",
      event_type_slug: "trial",
    },
  ],
  registrations: [
    {
      id: "t1",
      payment_status: "card_saved",
      stripe_session_id: "cs_test_setup",
    },
  ],
});

describe("removing the card after a free cancellation", () => {
  it("detaches the trial customer's saved card when nothing needs it", async () => {
    const stripe = fakeStripe();
    expect(
      await removeTrialCardIfUnneeded(fakeDb(tables()), stripe, booking, NOW),
    ).toBe("removed");
    expect(stripe.detached).toEqual(["pm_card"]);
  });

  it("keeps it when the customer has a live subscription", async () => {
    const stripe = fakeStripe({ subs: ["active"] });
    expect(
      await removeTrialCardIfUnneeded(fakeDb(tables()), stripe, booking, NOW),
    ).toBe("kept");
    expect(stripe.detached).toEqual([]);
  });

  it("keeps it when another lesson is booked", async () => {
    const t = tables();
    t.bookings.push({
      id: "b2",
      status: "confirmed",
      end_at: "2026-12-12T11:00:00Z",
      event_type_slug: "paid",
    });
    const stripe = fakeStripe();
    expect(
      await removeTrialCardIfUnneeded(fakeDb(t), stripe, booking, NOW),
    ).toBe("kept");
    expect(stripe.detached).toEqual([]);
  });

  it("a Stripe failure never throws: the card counts as kept", async () => {
    const stripe = fakeStripe({ fail: true });
    await expect(
      removeTrialCardIfUnneeded(fakeDb(tables()), stripe, booking, NOW),
    ).resolves.toBe("kept");
  });

  it("booking-manage does it only for a free trial cancellation, and says so in the email", () => {
    const src = read("supabase/functions/booking-manage/index.ts");
    expect(src).toMatch(
      /const freeTrial =\s*!internalCall\(req\) &&\s*isFreeTrialCancellation\(\{/,
    );
    expect(src).toContain("lateByStudent,");
    expect(src).toMatch(
      /if \(freeTrial\) \{[\s\S]*removeTrialCardIfUnneeded\(/,
    );
    expect(src).toContain(
      'card === "removed" ? "nothing_card_removed" : "nothing"',
    );
    for (const p of [
      "supabase/functions/_shared/transactional-email-templates/booking-cancelled.tsx",
      "src/lib/email-templates/booking-cancelled.tsx",
    ]) {
      const t = read(p);
      expect(t).toContain(
        '"Nu s-a perceput nimic, iar cardul salvat a fost șters."',
      );
      expect(t).toContain('nothing: "Nu s-a perceput nimic."');
      expect(t).toContain(
        '"Nothing was charged and your saved card has been removed."',
      );
      expect(t).toContain('nothing: "Nothing was charged."');
    }
  });

  it("/booking/manage asks before cancelling, in the page", () => {
    const page = read("src/pages/BookingManage.tsx");
    expect(page).not.toContain("confirm(t.manageConfirmCancel)");
    expect(page).toContain("onClick={() => setCancelAsk(true)}");
    expect(page).toContain(
      "<AlertDialogTitle>{t.manageConfirmCancel}</AlertDialogTitle>",
    );
    const i18n = read("src/lib/i18n.tsx");
    expect(i18n).toContain('manageCancelKeep: "Înapoi, păstrez programarea"');
    expect(i18n).toContain('manageCancelKeep: "Back, keep my booking"');
  });
});

// ---------------------------------------------------------------------------
// Review, 30 Nov 2026: only the student's own cancellation removes the card,
// and the Stripe customer is found whatever the case of the address.
// ---------------------------------------------------------------------------
describe("who cancels decides whether the card goes", () => {
  const SERVICE_KEY = "service-role-key-for-tests";
  function cancelTrial(asOwner: boolean) {
    const removals: string[] = [];
    const booking = {
      id: "b-trial",
      registration_id: "t1",
      event_type_slug: "trial",
      format: "online",
      status: "confirmed",
      // Far ahead: a free cancellation, not a late one.
      start_at: "2030-01-10T16:00:00Z",
      end_at: "2030-01-10T16:50:00Z",
      manage_token: "test-token-with-over-20-characters",
      google_event_id: null,
      google_sync_error: null,
      student_name: "Synthetic Student",
      student_email: "student@example.test",
      booking_event_types: { slug: "trial", duration_min: 50 },
    };
    const db = {
      from: () => {
        let mutation = false;
        const q: Record<string, unknown> = {
          select: () => q,
          is: () => q,
          eq: () => q,
          update: () => ((mutation = true), q),
          maybeSingle: async () => ({ data: booking, error: null }),
          then: (ok: (v: unknown) => unknown) =>
            Promise.resolve({
              data: mutation ? [booking] : [],
              error: null,
            }).then(ok),
        };
        return q;
      },
    };
    const handler = loadEdgeHandler(
      "supabase/functions/booking-manage/index.ts",
      {
        "https://esm.sh/@supabase/supabase-js@2.57.2": {
          createClient: () => db,
        },
        "https://esm.sh/stripe@18.5.0": { default: class {} },
        "../_shared/booking.ts": {
          json: (body: unknown, status = 200) =>
            new Response(JSON.stringify(body), { status }),
          gcalDeleteEvent: async () => true,
        },
        "../_shared/schedule-rules.ts": {},
        "../_shared/cors.ts": { buildCorsHeaders: () => ({}) },
        "../_shared/booking-emails.ts": {
          fmtBookingLocal: () => "test-time",
          manageUrl: () => "https://example.test/manage",
          sendBookingEmail: () => {},
          sendAdminBookingEmail: () => {},
        },
        "../_shared/trial-card.ts": {
          isFreeTrialCancellation,
          removeTrialCardIfUnneeded: async (
            _db: unknown,
            _stripe: unknown,
            b: { id: string },
          ) => {
            removals.push(b.id);
            return "removed";
          },
        },
      },
      {
        SUPABASE_URL: "https://example.test",
        SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
        STRIPE_SECRET_KEY: "sk_test",
      },
    );
    return handler(
      new Request(
        `https://example.test/booking-manage/${booking.manage_token}`,
        {
          method: "DELETE",
          headers: asOwner
            ? {
                Authorization: `Bearer ${SERVICE_KEY}`,
                "Content-Type": "application/json",
              }
            : {},
          ...(asOwner ? { body: JSON.stringify({ by: "admin" }) } : {}),
        },
      ),
    ).then(async (res) => ({
      status: res.status,
      body: await res.json(),
      removals,
    }));
  }

  it("the student's own free cancellation removes the saved card", async () => {
    const out = await cancelTrial(false);
    expect(out.status).toBe(200);
    expect(out.removals).toEqual(["b-trial"]);
    expect(out.body).toMatchObject({ ok: true, card_removed: true });
  });

  it("the owner cancelling or moving the trial from the admin keeps it", async () => {
    const out = await cancelTrial(true);
    expect(out.status).toBe(200);
    expect(out.removals).toEqual([]);
    expect(out.body).not.toHaveProperty("card_removed");
  });
});

describe("the Stripe customer is found whatever the case of the address", () => {
  function caseStripe(customerEmail: string) {
    const searched: string[] = [];
    const detached: string[] = [];
    return {
      searched,
      detached,
      checkout: { sessions: { retrieve: async () => ({}) } },
      customers: {
        // Stripe's email filter matches the address exactly, case included.
        list: async ({ email }: { email: string }) => {
          searched.push(email);
          return {
            data: email === customerEmail ? [{ id: "cus_found" }] : [],
          };
        },
        listPaymentMethods: async () => ({ data: [{ id: "pm_card" }] }),
      },
      subscriptions: { list: async () => ({ data: [] }) },
      paymentMethods: {
        detach: async (id: string) => {
          detached.push(id);
        },
      },
    };
  }
  // No setup session on the sign-up: the customer is looked up by address.
  const noSession = () => ({
    bookings: tables().bookings,
    registrations: [{ id: "t1", payment_status: "card_saved" }],
  });

  it("searches the address as stored, and also the lowercased one", async () => {
    const stripe = caseStripe("Student.Name@Example.test");
    const out = await removeTrialCardIfUnneeded(
      fakeDb(noSession()),
      stripe,
      { ...booking, student_email: " Student.Name@Example.test " },
      NOW,
    );
    expect(out).toBe("removed");
    expect(stripe.searched).toEqual([
      "Student.Name@Example.test",
      "student.name@example.test",
    ]);
    expect(stripe.detached).toEqual(["pm_card"]);
  });

  it("an address already in lowercase is searched once", async () => {
    const stripe = caseStripe("student@example.test");
    expect(
      await removeTrialCardIfUnneeded(
        fakeDb(noSession()),
        stripe,
        booking,
        NOW,
      ),
    ).toBe("removed");
    expect(stripe.searched).toEqual(["student@example.test"]);
  });

  it("a customer saved under the lowercased address is found too", async () => {
    const stripe = caseStripe("student.name@example.test");
    const out = await removeTrialCardIfUnneeded(
      fakeDb(noSession()),
      stripe,
      { ...booking, student_email: "Student.Name@Example.test" },
      NOW,
    );
    expect(out).toBe("removed");
    expect(stripe.searched).toEqual([
      "Student.Name@Example.test",
      "student.name@example.test",
    ]);
  });

  it("found under neither: nothing removed, the card is left alone", async () => {
    const stripe = caseStripe("someone-else@example.test");
    const out = await removeTrialCardIfUnneeded(
      fakeDb(noSession()),
      stripe,
      { ...booking, student_email: "Student.Name@Example.test" },
      NOW,
    );
    expect(out).toBe("none");
    expect(stripe.detached).toEqual([]);
  });
});
