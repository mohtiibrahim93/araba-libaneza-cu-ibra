import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { code } from "./helpers/sourceText";
import {
  leadSegment,
  isClosedLeadStatus,
} from "../../supabase/functions/_shared/lead-segment";
import { holdsSeat } from "../../supabase/functions/_shared/cohort-seat";
import { leadSegment as tableSegment } from "@/components/admin/types";

/** Audit E (admin panel), 15 December 2026. */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const fn = read("supabase/functions/admin-registrations/index.ts");
const admin = read("src/pages/Admin.tsx");

const action = (name: string) => {
  const start = fn.indexOf(`if (action === "${name}")`);
  expect(start, name).toBeGreaterThan(-1);
  const next = fn.indexOf("if (action === ", start + 20);
  return fn.slice(start, next);
};

describe("one rule for Cursanți / Închise", () => {
  it("the table and the function use the same shared rule", () => {
    expect(tableSegment).toBe(leadSegment);
    expect(fn).toContain('from "../_shared/lead-segment.ts"');
    expect(fn).not.toContain("DROPPED_LEADS");
  });
  it("a withdrawn or refunded student is not a student", () => {
    expect(
      leadSegment({ lead_status: "converted", payment_status: "paid" }),
    ).toBe("students");
    expect(
      leadSegment({
        lead_status: "converted",
        payment_status: "paid",
        canceled_at: "2026-12-01T00:00:00Z",
      }),
    ).toBe("closed");
    expect(
      leadSegment({ lead_status: "converted", payment_status: "refunded" }),
    ).toBe("closed");
  });
  it("closed is the server's list of leads given up on", () => {
    for (const s of ["no_response", "not_suitable", "spam"])
      expect(isClosedLeadStatus(s)).toBe(true);
    expect(isClosedLeadStatus(null)).toBe(false);
    expect(leadSegment({ lead_status: "no_response" })).toBe("closed");
  });
});

describe("one seat rule", () => {
  it("matches cohort_seats_taken for one person", () => {
    expect(holdsSeat({ lead_status: "qualified" })).toBe(true);
    expect(holdsSeat({ payment_status: "free" })).toBe(true);
    expect(holdsSeat({ lead_status: "new", payment_status: "paid" })).toBe(
      true,
    );
    expect(holdsSeat({ lead_status: "new", payment_status: "unpaid" })).toBe(
      false,
    );
    expect(
      holdsSeat({ lead_status: "converted", canceled_at: "2026-12-01" }),
    ).toBe(false);
    expect(
      holdsSeat({ lead_status: "converted", payment_status: "refunded" }),
    ).toBe(false);
  });
  it("move_to_cohort and the Minim atins email use it", () => {
    expect(action("move_to_cohort")).toContain("holdsSeat(reg)");
    expect(code(fn)).toContain(code("(regs ?? []).filter(holdsSeat)"));
  });
});

describe("update_status", () => {
  const src = action("update_status");
  it("accepts incomplete, so Undo back to it works", () => {
    expect(src).toMatch(/ALLOWED_LEAD_STATUSES = \[\s*"incomplete",/);
  });
  it("records who changed it and answers 404 for a missing row", () => {
    expect(src).toContain("changed_by: callerEmail!");
    expect(src).not.toContain('changed_by: "admin"');
    expect(src).not.toContain(".single()");
    expect(src).toContain("404");
  });
});

describe("mark_paid_offline writes the status history", () => {
  it("inserts converted into lead_status_history", () => {
    const src = action("mark_paid_offline");
    expect(src).toContain('.from("lead_status_history")');
    expect(src).toContain('new_status: "converted"');
  });
});

describe("add_manual_registration", () => {
  const src = action("add_manual_registration");
  it("checks the group's seats like move_to_cohort", () => {
    expect(src).toContain('"cohort_seats_taken"');
    expect(src).toContain('code: "cohort_full"');
    expect(src).toContain("body.force !== true");
  });
  it("is in the audit log", () => {
    expect(src).toContain('action: "add_manual_registration"');
  });
  it("the forms confirm and retry with force", () => {
    const form = read("src/components/admin/ManualStudentForm.tsx");
    expect(form).toContain('data?.code === "cohort_full"');
    expect(form).toContain("await save(true)");
    expect(form).toContain("onClick={() => void save()}");
    const move = read("src/components/admin/MoveToCohort.tsx");
    const manual = move.slice(
      move.indexOf('action: "add_manual_registration"'),
    );
    expect(manual.slice(0, 500)).toContain("...(force ? { force: true } : {})");
  });
});

describe("no .single() where a missing row is a 404", () => {
  it("get_private_lead, mark_whatsapp_sent, resend_confirmation", () => {
    for (const name of [
      "get_private_lead",
      "mark_whatsapp_sent",
      "resend_confirmation",
    ]) {
      const src = action(name);
      expect(src, name).not.toContain(".single()");
      expect(src, name).toContain("404");
    }
  });
});

describe("dead and stale code", () => {
  it("upsert_manual_signup is gone", () => {
    expect(fn).not.toContain('"upsert_manual_signup"');
  });
  it("unused stats are gone", () => {
    expect(admin).toContain("return { total, incomplete };");
    expect(admin).not.toMatch(/activeSubs|newLeads/);
  });
});

describe("Admin.tsx lists", () => {
  it("loads once: ignores INITIAL_SESSION and TOKEN_REFRESHED", () => {
    expect(admin).toContain(
      'if (event === "INITIAL_SESSION" || event === "TOKEN_REFRESHED") return;',
    );
    expect(admin).toContain("if (user && user === loadedFor) return;");
  });
  it("reloads after adding a student and after Acasă actions", () => {
    expect(admin).toContain(
      "<ManualStudentForm onAdded={reloadRegistrations} />",
    );
    expect(admin).toContain("onChanged={reloadRegistrations}");
    const today = read("src/components/admin/TodayAdmin.tsx");
    expect(today).toContain("onChanged?.();");
  });
  it("Lead-uri private: the count is the list it opens", () => {
    expect(admin).toContain('if (status !== "incomplete") counts.total += 1;');
    expect(code(admin)).toContain(
      code(
        'setLeadStatusFilter(status === "all" ? "all" : status); // Every tab, so the list holds exactly the rows the card counts. setSegment("all");',
      ),
    );
  });
  it("the (filtered/total) denominator includes incomplete when filtering it", () => {
    expect(code(admin)).toContain(
      code(
        'leadStatusFilter === "incomplete" || selectedGroup ? registrations.length : stats.total',
      ),
    );
  });
  it("errors show the server's message", () => {
    for (const p of [
      "src/pages/Admin.tsx",
      "src/components/admin/TodayAdmin.tsx",
      "src/components/admin/GroupPayment.tsx",
    ])
      expect(read(p), p).toContain("await adminErrorText(");
    expect(admin).not.toContain(
      "err instanceof Error ? err.message : undefined",
    );
  });
});
