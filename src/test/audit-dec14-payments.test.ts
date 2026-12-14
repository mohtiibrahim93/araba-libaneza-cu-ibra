import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Audit 14 Dec 2026, package A (payments & refunds). */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const fn = (name: string) => read(`supabase/functions/${name}/index.ts`);

describe("A1: create-checkout takes only the kids deposit", () => {
  const src = fn("create-checkout");
  it("refuses every other course type with 410", () => {
    expect(src).toContain('const ACCEPTED_COURSE_TYPE = "kids_deposit";');
    const gate = src.slice(src.indexOf("if (courseType !== ACCEPTED_COURSE_TYPE)"));
    expect(gate.slice(0, 400)).toContain("status: 410");
  });
  it("has no group/private pricing left", () => {
    for (const s of ["groupMonthlyUnitAmount", "privateLessonUnitAmount", "privateDiscountFor", '"group"', '"private"'])
      expect(src).not.toContain(s);
  });
  it("the webhook still records the deposit", () => {
    expect(fn("stripe-webhook")).toContain('session.metadata?.course_type === "kids_deposit"');
  });
});
