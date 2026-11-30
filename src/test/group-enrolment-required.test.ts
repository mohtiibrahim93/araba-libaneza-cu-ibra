import { describe, expect, it } from "vitest";
import { loadEdgeModule } from "./helpers/edge-handler";
const helper = () =>
  loadEdgeModule("supabase/functions/_shared/group-enrolment.ts", {});
const cohort = {
  id: "g",
  form_type: "group",
  level: "A1",
  format: "online",
  status: "forming",
  is_active: true,
  max_seats: 6,
};
const registration = {
  id: "reg",
  form_type: "group",
  cohort_id: "g",
  level: "A1",
  format: "online",
};
// The seat decision is the database's (hold_group_seat locks the group); here
// it answers true for a free seat and false when taken >= max_seats.
const holds: Array<{ name: string; args: unknown }> = [];
type RequestRow = { registration_id: string; kind: string };
const db = (
  row: unknown = cohort,
  taken = 0,
  countError: unknown = null,
  requests: RequestRow[] = [],
  requestError: unknown = null,
) => ({
  from: (table: string) =>
    table === "cancellation_requests"
      ? {
          select: () => ({
            eq: (_col: string, id: string) => ({
              in: (_k: string, kinds: string[]) => ({
                limit: async () => ({
                  data: requestError
                    ? null
                    : requests.filter(
                        (q) =>
                          q.registration_id === id && kinds.includes(q.kind),
                      ),
                  error: requestError,
                }),
              }),
            }),
          }),
        }
      : {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: row, error: null }),
            }),
          }),
        },
  rpc: async (name: string, args: unknown) => {
    holds.push({ name, args });
    return { data: countError ? null : taken < 6, error: countError };
  },
});
describe("exact group required before payment", () => {
  it("rejects a group registration without a group", async () => {
    const { groupEnrolmentError } = helper() as any;
    expect(
      await groupEnrolmentError(db(), { ...registration, cohort_id: null }),
    ).toBeTruthy();
  });
  it("rejects missing, mismatched and closed groups", async () => {
    const { groupEnrolmentError } = helper() as any;
    for (const row of [
      null,
      { ...cohort, is_active: false },
      { ...cohort, level: "A2" },
      { ...cohort, format: "fizic" },
      { ...cohort, status: "completed" },
    ]) {
      expect(await groupEnrolmentError(db(row), registration)).toBeTruthy();
    }
  });
  it("accepts an exact available group and leaves private/trial unchanged", async () => {
    const { groupEnrolmentError } = helper() as any;
    expect(await groupEnrolmentError(db(), registration)).toBeNull();
    expect(
      await groupEnrolmentError(db(), { form_type: "private" }),
    ).toBeNull();
    expect(await groupEnrolmentError(db(), { form_type: "trial" })).toBeNull();
  });
});

describe("group capacity before payment", () => {
  it("refuses to open payment for a full group", async () => {
    const { groupEnrolmentError } = helper() as any;
    expect(await groupEnrolmentError(db(cohort, 6), registration)).toBe(
      "The selected group is full",
    );
    expect(await groupEnrolmentError(db(cohort, 7), registration)).toBe(
      "The selected group is full",
    );
  });
  it("allows the last free seat and holds it for 2 hours while paying (owner, 2 Nov 2026)", async () => {
    const { groupEnrolmentError } = helper() as any;
    holds.length = 0;
    expect(await groupEnrolmentError(db(cohort, 5), registration)).toBeNull();
    expect(holds).toEqual([
      {
        name: "hold_group_seat",
        args: { p_registration: "reg", p_minutes: 120 },
      },
    ]);
  });
  it("lets a student who already holds a seat pay, even when the group is full, without a new hold", async () => {
    const { groupEnrolmentError } = helper() as any;
    holds.length = 0;
    for (const lead_status of ["qualified", "converted"]) {
      expect(
        await groupEnrolmentError(db(cohort, 6), {
          ...registration,
          lead_status,
        }),
      ).toBeNull();
    }
    expect(holds).toEqual([]);
  });
  it("fails closed when the seat count cannot be read", async () => {
    const { groupEnrolmentError } = helper() as any;
    expect(
      await groupEnrolmentError(
        db(cohort, 0, { message: "boom" }),
        registration,
      ),
    ).toBeTruthy();
  });
});

describe("no payment after a withdrawal (owner, 30 Nov 2026)", () => {
  const WITHDRAWN =
    "Ai cerut retragerea din acest curs. Dacă vrei să revii, scrie-ne. / You asked to withdraw from this course. If you'd like to come back, write to us.";

  it("refuses a sign-up with a withdrawal or a cancellation, before any seat hold", async () => {
    const { groupEnrolmentError, WITHDRAWN_PAYMENT_ERROR } = helper() as any;
    expect(WITHDRAWN_PAYMENT_ERROR).toBe(WITHDRAWN);
    for (const kind of ["withdrawal", "cancellation"]) {
      holds.length = 0;
      expect(
        await groupEnrolmentError(
          db(cohort, 0, null, [{ registration_id: "reg", kind }]),
          registration,
        ),
      ).toBe(WITHDRAWN);
      expect(holds).toEqual([]);
    }
  });

  it("also for a student already holding a seat, and for private lessons", async () => {
    const { groupEnrolmentError } = helper() as any;
    const asked = [{ registration_id: "reg", kind: "withdrawal" }];
    expect(
      await groupEnrolmentError(db(cohort, 0, null, asked), {
        ...registration,
        lead_status: "converted",
      }),
    ).toBe(WITHDRAWN);
    expect(
      await groupEnrolmentError(db(cohort, 0, null, asked), {
        id: "reg",
        form_type: "private",
      }),
    ).toBe(WITHDRAWN);
  });

  it("a move request, or another sign-up's withdrawal, does not stop the payment", async () => {
    const { groupEnrolmentError } = helper() as any;
    expect(
      await groupEnrolmentError(
        db(cohort, 0, null, [
          { registration_id: "reg", kind: "transfer" },
          { registration_id: "other", kind: "withdrawal" },
        ]),
        registration,
      ),
    ).toBeNull();
  });

  it("fails closed when the requests cannot be read", async () => {
    const { groupEnrolmentError } = helper() as any;
    holds.length = 0;
    const out = await groupEnrolmentError(
      db(cohort, 0, null, [], { message: "boom" }),
      registration,
    );
    expect(out).toBeTruthy();
    expect(out).not.toBe(WITHDRAWN);
    expect(holds).toEqual([]);
  });

  it("every payment function returns it to /checkout as the error, which the page shows", async () => {
    const { readFileSync } = await import("node:fs");
    const read = (p: string) => readFileSync(p, "utf8");
    for (const fn of [
      "create-subscription",
      "create-checkout-session",
      "create-payment-intent",
      "create-checkout",
    ]) {
      const src = read(`supabase/functions/${fn}/index.ts`);
      expect(src).toMatch(/const groupError = await groupEnrolmentError\(/);
      expect(src).toMatch(
        /if \(groupError\)\s*return new Response\(JSON\.stringify\(\{ error: groupError \}\)/,
      );
    }
    // The embedded form shows the server's error as it is; the hosted
    // fallback shows it in its message.
    const page = read("src/pages/Checkout.tsx");
    expect(page).toContain(
      '(typeof body?.error === "string" && body.error) ||',
    );
    expect(page).toContain("setError(msg);");
    expect(page).toContain(
      "const serverMsg = await readInvokeError(invokeError);",
    );
  });
});
