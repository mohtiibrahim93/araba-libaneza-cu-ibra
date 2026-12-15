import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { translations } from "@/lib/i18n";
import { PRICE } from "@/lib/pricing";
import { isOpenLevel } from "@/lib/openLevels";

// Audit P2: prices typed into ~30 strings drifted. They now come from
// pricing.ts; today's values must read exactly as before.
describe("prices in the copy come from pricing.ts", () => {
  it("today's values", () => {
    expect(PRICE).toMatchObject({
      groupFromOnline: 500,
      groupFromFizic: 700,
      groupToOnline: 1000,
      privateOnline: 150,
      privateFizic: 210,
      kidsMonthly: 500,
      noShowFee: 150,
    });
  });

  it("render as they did", () => {
    expect(translations.ro.comparePrivatePrice).toBe(
      "150 LEI online · 210 LEI fizic / ședință",
    );
    expect(translations.ro.compareGroupPrice).toBe("500–1.000 LEI / lună");
    expect(translations.en.compareGroupPrice).toBe("500–1,000 LEI / month");
    expect(translations.en.heroTrustStudents).toBe("from 500 LEI/month");
  });

  it("open levels have one definition", () => {
    expect(isOpenLevel("a1")).toBe(true);
    expect(isOpenLevel("A2")).toBe(true);
    expect(isOpenLevel("B1")).toBe(false);
  });
});

// Audit F3: the display prices and the MCP get_pricing tool read the values
// Stripe charges, instead of keeping their own copies.
describe("one price table (supabase/functions/_shared/prices.ts)", () => {
  const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

  it("pricing.ts and get-pricing.ts import it and hold no table of their own", () => {
    for (const p of [
      "src/lib/pricing.ts",
      "src/lib/mcp/tools/get-pricing.ts",
    ]) {
      const s = read(p);
      expect(s, p).toMatch(/supabase\/functions\/_shared\/prices"/);
      expect(s, p).not.toMatch(/A1:\s*500/);
      expect(s, p).not.toMatch(/\* 1\.4|= 1\.4/);
      expect(s, p).not.toMatch(/rate: 0\.15/);
    }
  });

  it("get_pricing still answers today's values", async () => {
    const tool = (await import("@/lib/mcp/tools/get-pricing")).default as any;
    const out = await tool.handler({}, {} as never);
    const p = out.structuredContent;
    expect(p.groupMonthly.A1).toMatchObject({ online: 500, fizic: 700 });
    expect(p.groupMonthly.A2).toMatchObject({ online: 600, fizic: 840 });
    expect(p.groupMonthly.C2).toMatchObject({ online: 1000, fizic: 1400 });
    expect(p.privateLesson).toMatchObject({ online: 150, fizic: 210 });
    expect(p.kidsPrivateLesson).toMatchObject({ online: 150, fizic: 210 });
    expect(p.kidsGroupMonthly).toMatchObject({ online: 500, fizic: 700 });
  });
});
