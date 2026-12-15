import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * The build-time prerender scripts were retired (owner approval, Dec 2026):
 * under TanStack Start every head comes from src/lib/seoHead.ts through the
 * routes' head(), and nothing ran the scripts any more.
 */
const root = (p: string) => resolve(process.cwd(), p);

describe("retired prerender scripts", () => {
  it("are gone, and nothing still points at them", () => {
    expect(existsSync(root("scripts/seoPrerender.ts"))).toBe(false);
    expect(existsSync(root("scripts/prerenderBody.tsx"))).toBe(false);
    expect(readFileSync(root("knip.json"), "utf8")).not.toContain(
      "seoPrerender",
    );
    expect(readFileSync(root("package.json"), "utf8")).not.toMatch(
      /seoPrerender|prerenderBody/,
    );
  });
});
