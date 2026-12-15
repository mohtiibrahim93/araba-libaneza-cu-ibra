import { describe, expect, it } from "vitest";
import { displayPaymentStatus } from "@/components/admin/types";
import { describeRegistrationCourse } from "@/lib/adminCourseFilters";

describe("a free trial reads Gratuit in the admin", () => {
  it("shows an unpaid trial as free, in the label and the Plată filter", () => {
    const r = { form_type: "trial", payment_status: "unpaid" };
    expect(displayPaymentStatus(r)).toBe("free");
    expect(describeRegistrationCourse(r).payment).toBe("free");
  });
  it("keeps a trial with a saved card as card_saved", () => {
    expect(
      displayPaymentStatus({
        form_type: "trial",
        payment_status: "card_saved",
      }),
    ).toBe("card_saved");
  });
  it("keeps an unpaid group course as unpaid", () => {
    expect(
      displayPaymentStatus({ form_type: "group", payment_status: "unpaid" }),
    ).toBe("unpaid");
  });
});

import { readFileSync } from "node:fs";
describe("a booked trial is not written as free", () => {
  // "free" is set by the admin only (AGENTS.md); a trial is booked by the
  // webhook after the card is saved, so the old unpaid → free write never
  // ran for one. The admin shows an unpaid trial as free on display (above).
  it("booking-create never sets payment_status", () => {
    const src = readFileSync(
      "supabase/functions/booking-create/index.ts",
      "utf8",
    );
    expect(src).not.toContain('payment_status: "free"');
  });
});
