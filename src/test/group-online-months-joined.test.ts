import { describe, expect, it } from "vitest";
import {
  JOINED_LATER_NOTE,
  recordOnlineGroupMonths,
} from "../../supabase/functions/_shared/group-online-months";
import { groupMonths } from "../../supabase/functions/_shared/group-months";

/**
 * Billing that follows the course (owner, 29 Nov 2026), as the webhook
 * records it. Someone joining a group already under way pays every month
 * from month 1 (owner, 2 Dec 2026): the sign-up invoice is recorded as paid
 * months 1 to the one joined in, nothing granted, and the following months
 * follow in order. A sign-up made before that rule (it paid from the month
 * joined, `startsAtMonth`) is still recorded as it was sold, the months
 * before granted. A sign-up that paid two months (the next one started
 * within 48 hours) covers both.
 */
type Row = Record<string, unknown>;

function fakeDb(tables: Record<string, Row[]>) {
  const from = (table: string) => {
    const filters: Array<[string, unknown]> = [];
    let update: Row | null = null;
    const rows = () =>
      (tables[table] ?? []).filter((r) =>
        filters.every(([k, v]) => r[k] === v),
      );
    const q: Record<string, unknown> = {
      select: () => q,
      eq: (k: string, v: unknown) => (filters.push([k, v]), q),
      maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
      update: (v: Row) => ((update = v), q),
      insert: async (v: Row) => {
        const list = (tables[table] ??= []);
        if (
          v["stripe_ref"] &&
          list.some((r) => r["stripe_ref"] === v["stripe_ref"])
        )
          return { error: { code: "23505" } };
        list.push({ ...v });
        return { error: null };
      },
      then: (ok: (v: unknown) => void) => {
        if (update) for (const r of rows()) Object.assign(r, update);
        ok({ data: rows(), error: null });
      },
    };
    return q;
  };
  return { from, tables };
}

const setup = () =>
  fakeDb({
    registrations: [
      {
        id: "r1",
        form_type: "group",
        level: "A1",
        cohort_id: "c1",
        months_total: 4,
      },
    ],
    group_cohorts: [{ id: "c1", level: "A1", start_date: "2027-01-09" }],
    registration_payments: [],
  });

const payments = (db: ReturnType<typeof setup>) =>
  (db.tables["registration_payments"] ?? []).map((r) => ({
    kind: r["kind"],
    method: r["method"],
    amount_lei: r["amount_lei"],
    month_from: r["month_from"],
    month_to: r["month_to"],
  }));

describe("months recorded for a subscription that follows the course", () => {
  it("joined in month 3: the sign-up pays months 1–3, nothing granted, the next invoice month 4", async () => {
    const db = setup();
    await recordOnlineGroupMonths(
      db,
      "r1",
      [
        {
          ref: "in_signup",
          amountLei: 1500,
          paidAt: "2027-03-20T10:00:00Z",
          months: 3,
        },
      ],
      "one_month_each",
    );
    await recordOnlineGroupMonths(
      db,
      "r1",
      [{ ref: "in_april", amountLei: 500, paidAt: "2027-04-09T08:00:00Z" }],
      "one_month_each",
    );
    expect(payments(db)).toEqual([
      {
        kind: "month",
        method: "card_online",
        amount_lei: 1500,
        month_from: 1,
        month_to: 3,
      },
      {
        kind: "month",
        method: "card_online",
        amount_lei: 500,
        month_from: 4,
        month_to: 4,
      },
    ]);
    expect(
      (db.tables["registration_payments"] ?? []).some(
        (r) => r["kind"] === "credit" || r["note"] === JOINED_LATER_NOTE,
      ),
    ).toBe(false);
    const summary = groupMonths({
      total: 4,
      startDate: "2027-01-09",
      rows: db.tables["registration_payments"] as never,
      today: "2027-04-20",
    });
    expect(summary.status).toBe("up_to_date");
    expect(summary.granted).toBe(0);
    // Months actually paid: all four.
    expect(db.tables["registrations"]?.[0]?.["months_paid"]).toBe(4);
  });

  it("the owner's example: joining in month 2 pays months 1–2 (1,000 lei); months_paid is 2", async () => {
    const db = setup();
    await recordOnlineGroupMonths(
      db,
      "r1",
      [
        {
          ref: "in_signup",
          amountLei: 1000,
          paidAt: "2027-02-20T10:00:00Z",
          months: 2,
        },
      ],
      "one_month_each",
    );
    expect(payments(db)).toEqual([
      {
        kind: "month",
        method: "card_online",
        amount_lei: 1000,
        month_from: 1,
        month_to: 2,
      },
    ]);
    expect(db.tables["registrations"]?.[0]?.["months_paid"]).toBe(2);
  });

  it("a catch-up fee row is no month: it neither blocks nor shifts the months", async () => {
    const db = setup();
    db.tables["registration_payments"]!.push({
      registration_id: "r1",
      kind: "catch_up",
      method: "cash",
      amount_lei: 200,
      paid_at: "2027-02-01T10:00:00Z",
      month_from: null,
      month_to: null,
    });
    await recordOnlineGroupMonths(
      db,
      "r1",
      [{ ref: "in_signup", amountLei: 500, paidAt: "2027-01-20T10:00:00Z" }],
      "one_month_each",
    );
    expect(payments(db).filter((p) => p.kind === "month")).toEqual([
      {
        kind: "month",
        method: "card_online",
        amount_lei: 500,
        month_from: 1,
        month_to: 1,
      },
    ]);
    expect(db.tables["registrations"]?.[0]?.["months_paid"]).toBe(1);
  });

  it("an older sign-up that joined in month 3 (paid from it): months 1–2 granted, as it was sold", async () => {
    const db = setup();
    await recordOnlineGroupMonths(
      db,
      "r1",
      [
        {
          ref: "in_signup",
          amountLei: 500,
          paidAt: "2027-03-20T10:00:00Z",
          startsAtMonth: 3,
        },
      ],
      "one_month_each",
    );
    await recordOnlineGroupMonths(
      db,
      "r1",
      [{ ref: "in_april", amountLei: 500, paidAt: "2027-04-09T08:00:00Z" }],
      "one_month_each",
    );
    expect(payments(db)).toEqual([
      {
        kind: "credit",
        method: "credit",
        amount_lei: 0,
        month_from: 1,
        month_to: 2,
      },
      {
        kind: "month",
        method: "card_online",
        amount_lei: 500,
        month_from: 3,
        month_to: 3,
      },
      {
        kind: "month",
        method: "card_online",
        amount_lei: 500,
        month_from: 4,
        month_to: 4,
      },
    ]);
    expect(db.tables["registration_payments"]?.[0]?.["note"]).toBe(
      JOINED_LATER_NOTE,
    );
    // Every month accounted for: nothing left to pay on the account page.
    const summary = groupMonths({
      total: 4,
      startDate: "2027-01-09",
      rows: db.tables["registration_payments"] as never,
      today: "2027-04-20",
    });
    expect(summary.status).toBe("up_to_date");
    expect(summary.nextUncovered).toBeNull();
    expect(db.tables["registrations"]?.[0]?.["months_paid"]).toBe(4);
  });

  it("a redelivered sign-up event records nothing twice", async () => {
    const db = setup();
    const signup = {
      ref: "in_signup",
      amountLei: 500,
      paidAt: "2027-03-20T10:00:00Z",
      startsAtMonth: 3,
    };
    await recordOnlineGroupMonths(db, "r1", [signup], "one_month_each");
    await recordOnlineGroupMonths(db, "r1", [signup], "one_month_each");
    expect(db.tables["registration_payments"]).toHaveLength(2);
  });

  it("the month joined only counts while nothing is recorded yet", async () => {
    const db = setup();
    db.tables["registration_payments"]!.push({
      registration_id: "r1",
      kind: "month",
      method: "cash",
      amount_lei: 500,
      paid_at: "2027-01-10T10:00:00Z",
      month_from: 1,
      month_to: 1,
    });
    await recordOnlineGroupMonths(
      db,
      "r1",
      [
        {
          ref: "in_x",
          amountLei: 500,
          paidAt: "2027-03-20T10:00:00Z",
          startsAtMonth: 3,
        },
      ],
      "one_month_each",
    );
    expect(payments(db).map((p) => [p.month_from, p.month_to])).toEqual([
      [1, 1],
      [2, 2],
    ]);
  });

  it("a sign-up that paid two months covers both", async () => {
    const db = setup();
    await recordOnlineGroupMonths(
      db,
      "r1",
      [
        {
          ref: "in_two",
          amountLei: 1000,
          paidAt: "2027-02-08T12:00:00Z",
          months: 2,
        },
      ],
      "one_month_each",
    );
    expect(payments(db)).toEqual([
      {
        kind: "month",
        method: "card_online",
        amount_lei: 1000,
        month_from: 1,
        month_to: 2,
      },
    ]);
    expect(db.tables["registrations"]?.[0]?.["months_paid"]).toBe(2);
  });

  it("a normal sign-up still pays month 1, the next invoices months 2, 3, 4", async () => {
    const db = setup();
    for (const [ref, paidAt] of [
      ["in_1", "2026-11-28T21:30:00Z"],
      ["in_2", "2027-02-09T08:00:00Z"],
      ["in_3", "2027-03-09T08:00:00Z"],
      ["in_4", "2027-04-09T08:00:00Z"],
    ] as const)
      await recordOnlineGroupMonths(
        db,
        "r1",
        [{ ref, amountLei: 500, paidAt }],
        "one_month_each",
      );
    expect(payments(db).map((p) => p.month_from)).toEqual([1, 2, 3, 4]);
    expect(payments(db).every((p) => p.kind === "month")).toBe(true);
  });
});
