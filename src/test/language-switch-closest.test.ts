import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { languageCounterpart } from "@/lib/languageRoutes";
import { BLOG_POSTS } from "@/lib/blogPosts";

/**
 * Romanian-only pages switch to the English page about the same thing (QA,
 * 28 Nov 2026, item 22): /curs-araba-copii went to the general
 * /en/learn-lebanese-arabic, /arabizi to the resources article.
 *
 * /curs-araba-copii has left this list: it was merged into /cursuri/copii and
 * 301s there (Dec 2026), so it renders no page to switch from; /cursuri/copii
 * and /en/courses/children are a course pair (english-twins.test.ts,
 * kids-page-consolidation.test.tsx).
 */
const CLOSEST: Record<string, string> = {
  "/araba-in-familie": "/en/blog/araba-pentru-copii-ghidul-parintilor",
  "/araba-pentru-partener": "/en/blog/lebanese-family-vocabulary",
  "/arabizi": "/en/blog/ce-este-arabizi",
  "/fara-alfabet-arab": "/en/how-to-learn-lebanese-arabic",
  "/resurse": "/en/blog/lebanese-arabic-learning-resources",
  "/invata-araba-gratis": "/en/blog/lebanese-arabic-learning-resources",
};

/** The English page exists: its route file, or its article in the registry. */
function exists(path: string): boolean {
  const blog = path.match(/^\/en\/blog\/([a-z0-9-]+)$/);
  if (blog) return BLOG_POSTS.some((p) => p.slug === blog[1] && p.title.en);
  const file = resolve(process.cwd(), `src/routes${path}`);
  return existsSync(`${file}.tsx`) || existsSync(`${file}/index.tsx`);
}

describe("the language switch on a page with no English version", () => {
  for (const [ro, en] of Object.entries(CLOSEST)) {
    it(`${ro} switches to ${en}`, () => {
      expect(languageCounterpart(ro, "en")).toBe(en);
      expect(exists(en), `${en} is not a page`).toBe(true);
    });
  }

  it("sends none of them to the general English landing any more", () => {
    for (const ro of Object.keys(CLOSEST))
      expect(languageCounterpart(ro, "en")).not.toBe(
        "/en/learn-lebanese-arabic",
      );
  });
});
