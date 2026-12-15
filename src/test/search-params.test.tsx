import { cleanup, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { parseSearchWith, stringifySearchWith } from "@tanstack/react-router";
import { renderRoute } from "./helpers/appRouter";
import {
  blogIndexSearch,
  checkoutSearch,
  myBookingsSearch,
} from "@/lib/searchSchemas";

/**
 * Pages read their query through validateSearch + useSearch, and the router
 * reads and writes search params as plain text (src/router.tsx).
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const parse = parseSearchWith((value) => value);
const stringify = stringifySearchWith(JSON.stringify);

beforeAll(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.setItem("site-language", "ro");
});
afterEach(cleanup);

describe("search params", () => {
  it("router.tsx parses and stringifies as plain text", () => {
    const src = read("src/router.tsx");
    expect(src).toContain("parseSearch: parseSearchWith((value) => value)");
    expect(src).toContain(
      "stringifySearch: stringifySearchWith(JSON.stringify)",
    );
  });

  it("keeps ?page=2 unquoted, whether the page is a number or text", () => {
    expect(stringify({ page: 2 })).toBe("?page=2");
    expect(stringify({ page: "2" })).toBe("?page=2");
  });

  it("does not turn a token that looks like a number into one", () => {
    expect(myBookingsSearch(parse("?token=1234e5")).token).toBe("1234e5");
    expect(myBookingsSearch(parse("?token=007")).token).toBe("007");
  });

  it("hands pages text, drops malformed values and keeps the rest", () => {
    expect(blogIndexSearch(parse("?page=2")).page).toBe("2");
    expect(checkoutSearch(parse("?fallback=1&quantity=3"))).toMatchObject({
      fallback: "1",
      quantity: "3",
    });
    expect(checkoutSearch({ plan: { a: 1 } }).plan).toBeUndefined();
    expect(checkoutSearch({ plan: ["full", "monthly"] }).plan).toBe("full");
    expect(
      (checkoutSearch(parse("?utm_source=x")) as Record<string, unknown>)[
        "utm_source"
      ],
    ).toBe("x");
  });

  it("no page reads useSearchParams any more", () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(resolve(process.cwd(), dir), {
        withFileTypes: true,
      })) {
        const p = `${dir}/${e.name}`;
        if (e.isDirectory()) walk(p);
        else if (
          /\.tsx?$/.test(e.name) &&
          !p.startsWith("src/test/") &&
          !p.includes("router-compat") &&
          read(p).includes("useSearchParams")
        )
          offenders.push(p);
      }
    };
    walk("src");
    expect(offenders).toEqual([]);
  });

  it("the blog's second page renders from ?page=2 and links on unquoted", async () => {
    const { router } = renderRoute("/blog?page=2");
    await screen.findByRole("heading", { level: 1 }, { timeout: 8000 });
    // The route's validateSearch hands the page the text "2".
    expect(router.state.matches.at(-1)?.search).toMatchObject({ page: "2" });
    await router.navigate({ to: "/blog", search: { page: "3" } } as never);
    expect(router.state.location.searchStr).toBe("?page=3");
  });
});
