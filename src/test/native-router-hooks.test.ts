import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { splitTarget } from "@/components/LocalizedLink";
import { resolve } from "node:path";

/**
 * useLocation, useParams and useNavigate come from @tanstack/react-router
 * itself, not from the react-router shim. The shim's useLocation also built
 * `search` as "?" + searchStr, and TanStack's searchStr already starts with
 * "?", so page_view paths read "/blog??page=2".
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

function sources(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(resolve(process.cwd(), dir), {
    withFileTypes: true,
  })) {
    const p = `${dir}/${e.name}`;
    if (e.isDirectory()) sources(p, out);
    else if (/\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}

describe("native router hooks", () => {
  it("nothing takes useLocation, useParams or useNavigate from the shim", () => {
    const offenders = sources("src")
      .filter((f) => !f.startsWith("src/test/") && !f.includes("router-compat"))
      .filter((f) =>
        /import\s*\{[^}]*\b(useLocation|useParams|useNavigate)\b[^}]*\}\s*from\s*"@\/lib\/router-compat"/.test(
          read(f),
        ),
      );
    expect(offenders).toEqual([]);
  });

  it("page_view paths use searchStr as is (it carries its own '?')", () => {
    const src = read("src/hooks/useRouteAnalytics.ts");
    expect(src).toContain("location.pathname + location.searchStr");
    expect(src).not.toContain('"?" + location');
  });

  it("the react-router shim is gone; LocalizedLink renders TanStack's Link", () => {
    expect(
      existsSync(resolve(process.cwd(), "src/lib/router-compat.tsx")),
    ).toBe(false);
    expect(read("src/components/LocalizedLink.tsx")).toContain(
      'import { Link as RouterLink } from "@tanstack/react-router";',
    );
  });

  it("LocalizedLink splits one target string into path, search and hash", () => {
    expect(splitTarget("/blog?page=2")).toEqual({
      pathname: "/blog",
      search: { page: "2" },
      hash: undefined,
    });
    expect(splitTarget("/#faq")).toEqual({
      pathname: "/",
      search: undefined,
      hash: "faq",
    });
    expect(splitTarget("#faq").pathname).toBe(".");
    expect(splitTarget("/checkout?a=1&b=x#top")).toEqual({
      pathname: "/checkout",
      search: { a: "1", b: "x" },
      hash: "top",
    });
  });
});
