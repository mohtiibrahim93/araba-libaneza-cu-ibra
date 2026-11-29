import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadEdgeModule } from "./helpers/edge-handler";
import {
  forceDeleteConfirmed,
  type DeletePreview,
} from "@/components/admin/ForceDeleteDialog";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

const { moneyReceived, paymentsReceivedLei } = loadEdgeModule(
  "supabase/functions/_shared/money-received.ts",
  {},
) as {
  moneyReceived: (
    r: Record<string, unknown>,
    p: Record<string, unknown>[],
  ) => { blocked: boolean; receivedLei: number; stripeWithoutRows: boolean };
  paymentsReceivedLei: (p: Record<string, unknown>[]) => number;
};

describe("money received rule", () => {
  it("does not block a bare subscription id or an abandoned checkout", () => {
    for (const payment_status of [
      "pending",
      "unpaid",
      "expired",
      "failed",
      "free",
      "card_saved",
    ]) {
      expect(
        moneyReceived({ payment_status }, []).blocked,
        payment_status,
      ).toBe(false);
    }
    for (const subscription_status of [
      "incomplete",
      "incomplete_expired",
      "canceled",
    ]) {
      expect(
        moneyReceived({ payment_status: "pending", subscription_status }, [])
          .blocked,
      ).toBe(false);
    }
  });

  it("blocks when money was received or is being charged", () => {
    const blocked = [
      { payment_status: "paid" },
      { payment_status: "refunded" },
      { payment_status: "past_due" },
      { paid_at: "2026-11-01T10:00:00Z" },
      { refunded_at: "2026-11-01T10:00:00Z" },
      { refunded_amount: 10 },
      { no_show_fee_status: "paid" },
      { subscription_status: "active" },
      { subscription_status: "trialing" },
      { subscription_status: "past_due" },
      { subscription_status: "unpaid" },
    ];
    for (const r of blocked) expect(moneyReceived(r, []).blocked).toBe(true);
    expect(
      moneyReceived({}, [{ amount_lei: 250, kind: "month" }]).blocked,
    ).toBe(true);
  });

  it("ignores granted months and sums real payments", () => {
    expect(
      moneyReceived({}, [{ amount_lei: 0, kind: "credit", method: "credit" }])
        .blocked,
    ).toBe(false);
    expect(
      paymentsReceivedLei([
        { amount_lei: "100.50", kind: "month", method: "cash" },
        { amount_lei: 200, kind: "full", method: "transfer" },
        { amount_lei: 0, kind: "credit", method: "credit" },
      ]),
    ).toBe(300.5);
  });

  it("flags a Stripe payment with no payment rows", () => {
    expect(
      moneyReceived({ payment_status: "paid" }, []).stripeWithoutRows,
    ).toBe(true);
  });
});

describe("force delete: server", () => {
  const fn = read("supabase/functions/admin-registrations/index.ts");

  it("has a read-only preview_delete behind the admin gate", () => {
    const i = fn.indexOf('action === "preview_delete"');
    expect(i).toBeGreaterThan(fn.indexOf("if (!isAdmin)"));
    const block = fn.slice(i, i + 400);
    expect(block).toContain("loadDeleteFacts");
    expect(block).not.toMatch(/\.(delete|update|insert)\(/);
  });

  it("deletes credits first and audits counts only", () => {
    const i = fn.indexOf('.from("student_credits")\n            .delete()');
    expect(i).toBeGreaterThan(0);
    expect(i).toBeLessThan(fn.indexOf("force_delete", i));
    const audit = fn.slice(
      fn.indexOf("payments_count"),
      fn.indexOf("payments_count") + 400,
    );
    expect(audit).toContain("credits_lei");
    expect(audit).not.toMatch(/name|email|phone/);
  });
});

describe("force delete: UI", () => {
  const admin = read("src/pages/Admin.tsx");
  const dlg = read("src/components/admin/ForceDeleteDialog.tsx");

  it("is shown only to the owner and no longer hidden behind DEV", () => {
    expect(admin).toContain("{isOwner && (");
    expect(admin).toContain("data?.isOwner === true");
    expect(admin).not.toContain("import.meta.env.DEV");
    expect(admin).toContain("au primit bani");
  });

  it("previews the loss and warns about money", () => {
    expect(dlg).toContain('action: "preview_delete"');
    expect(dlg).toContain("`A plătit ${totalReceived} lei.`");
    expect(dlg).toContain('"A plătit prin Stripe."');
    expect(dlg).toContain("Termeni, secțiunea 4");
    expect(dlg).toContain("disabled={!ok}");
  });

  it("asks for the name for one record and the count for several", () => {
    const one = [{ name: " Ana Pop " }] as DeletePreview[];
    expect(forceDeleteConfirmed("ana pop", one, 1)).toBe(true);
    expect(forceDeleteConfirmed("ana", one, 1)).toBe(false);
    expect(forceDeleteConfirmed("", one, 1)).toBe(false);
    const many = [{ name: "A" }, { name: "B" }] as DeletePreview[];
    expect(forceDeleteConfirmed("2", many, 2)).toBe(true);
    expect(forceDeleteConfirmed("A", many, 2)).toBe(false);
  });
});
