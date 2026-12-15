import { cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderRoute, currentPath } from "./helpers/appRouter";
import { isGroupLevel } from "@/pages/courses/CursGrupLevel";

/**
 * Legacy aliases and unknown group levels are answered with a 301 from the
 * route's beforeLoad, so the server sends a real redirect. They used to be a
 * <Navigate> inside the 404 view and inside the level page: the server
 * answered 404 (or 200) and only the browser moved on.
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

beforeAll(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.setItem("site-language", "ro");
});
afterEach(cleanup);

describe("server-side 301s", () => {
  it("the catch-all route 301s aliases and 404s the rest", () => {
    const src = read("src/routes/$.tsx");
    expect(src).toContain("resolveRedirect(location.pathname)");
    expect(src).toMatch(/redirect\(\{ href: target, statusCode: 301 \}\)/);
    expect(src).toContain("throw notFound()");
  });

  it("the 404 view and the level page no longer redirect in the browser", () => {
    for (const f of [
      "src/pages/NotFound.tsx",
      "src/pages/courses/CursGrupLevel.tsx",
    ]) {
      expect(read(f), f).not.toMatch(/<Navigate\b/);
    }
    expect(read("src/pages/NotFound.tsx")).not.toContain("resolveRedirect");
  });

  it.each([
    ["src/routes/cursuri/grup/$level.tsx", "/cursuri/grup"],
    ["src/routes/en/courses/group/$level.tsx", "/en/courses/group"],
  ])("%s 301s an unknown level to its hub", (file, hub) => {
    expect(read(file)).toContain(
      `throw redirect({ href: "${hub}", statusCode: 301 })`,
    );
  });

  it("knows the group levels in any casing", () => {
    for (const l of ["a1", "A2", "b1", "B2", "c1", "C2"]) {
      expect(isGroupLevel(l), l).toBe(true);
    }
    for (const l of ["a3", "x", "", "a1b"]) {
      expect(isGroupLevel(l), l).toBe(false);
    }
  });

  it("an alias lands on its page", async () => {
    const { router } = renderRoute("/pricing");
    await waitFor(() => expect(currentPath(router)).toBe("/preturi"), {
      timeout: 8000,
    });
  });

  it("an unknown level lands on the group hub", async () => {
    const { router } = renderRoute("/cursuri/grup/z9");
    await waitFor(() => expect(currentPath(router)).toBe("/cursuri/grup"), {
      timeout: 8000,
    });
  });

  it("an unknown path still shows the 404 page", async () => {
    const { router } = renderRoute("/no-such-page-anywhere");
    const h1 = await screen.findByRole(
      "heading",
      { level: 1 },
      { timeout: 8000 },
    );
    expect(h1.textContent).toContain("Nu am găsit");
    expect(currentPath(router)).toBe("/no-such-page-anywhere");
  });
});
