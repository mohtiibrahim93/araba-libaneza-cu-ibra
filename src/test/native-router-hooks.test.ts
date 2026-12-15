import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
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
});
