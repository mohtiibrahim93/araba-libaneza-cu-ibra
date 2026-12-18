import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { resolveRedirect } from "@/lib/redirects";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

describe("catch-all redirect stays on this site", () => {
  it.each([
    "/%2Fevil.com/A",
    "/%5Cevil.com/A",
    "/%09/evil.com/A",
    "//Evil.com",
    "/%2F%2Fevil.com/A",
  ])("%s is not redirected", (path) => {
    expect(resolveRedirect(path)).toBeNull();
  });

  it("still fixes casing and aliases", () => {
    expect(resolveRedirect("/Blog/")).toBe("/blog");
    expect(resolveRedirect("/Pricing")).toBe("/preturi");
    expect(resolveRedirect("/blog")).toBeNull();
  });
});

describe("privacy request limit", () => {
  it("is never keyed on the submitted email", () => {
    const src = read("supabase/functions/gdpr-request/index.ts");
    expect(src).not.toContain("gdpr:email:");
    expect(src).toContain("gdpr:ip:");
  });
});

describe("find_or_create_student", () => {
  it("does not change an existing student in its newest definition", () => {
    const dir = "supabase/migrations";
    const latest = readdirSync(resolve(process.cwd(), dir))
      .sort()
      .filter((f) =>
        read(`${dir}/${f}`).includes(
          "FUNCTION public.find_or_create_student",
        ),
      )
      .pop();
    if (!latest) throw new Error("find_or_create_student migration is missing");
    const sql = read(`${dir}/${latest}`);
    const body = sql.slice(sql.indexOf("FUNCTION public.find_or_create_student"));
    expect(body).not.toMatch(/UPDATE\s+public\.students/i);
  });
});
