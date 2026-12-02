import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { isNotFound, isRedirect } from "@tanstack/react-router";

/**
 * The English A1 online group starts on 9 January 2027, but its page address
 * still read 21 November 2026 (QA, 28 Nov 2026, item 8). The owner chose a
 * new address with a permanent redirect from the old one.
 */
const OLD = "a1-online-engleza-grupa-1-21-noiembrie-2026";
const NEW = "a1-online-engleza-grupa-1-9-ianuarie-2027";

const db = vi.hoisted(() => ({ rows: [] as unknown[], slugs: [] as string[] }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: (_k: string, slug: string) => ({
          limit: async () => {
            db.slugs.push(slug);
            return { data: db.rows, error: null };
          },
        }),
      }),
    }),
  },
}));

const { loadGroupForPage } = await import("@/lib/courseSlugExists");
const { renamedGroupSlug } = await import("@/lib/renamedGroupSlugs");

const caught = async (p: Promise<unknown>) => {
  try {
    await p;
    return null;
  } catch (e) {
    return e;
  }
};

beforeEach(() => {
  db.rows = [];
  db.slugs = [];
});

describe("the old address of the January group", () => {
  it("knows the new slug", () => {
    expect(renamedGroupSlug(OLD)).toBe(NEW);
    expect(renamedGroupSlug(NEW)).toBeNull();
  });

  it("redirects permanently to the new Romanian page once no group has it", async () => {
    const e = (await caught(loadGroupForPage(OLD))) as Response & {
      options: { href: string };
    };
    expect(isRedirect(e)).toBe(true);
    expect(e.status).toBe(301);
    expect(e.options.href).toBe(`/cursuri/curs/${NEW}`);
  });

  it("and the English one to the English page", async () => {
    const e = (await caught(loadGroupForPage(OLD, "en"))) as Response & {
      options: { href: string };
    };
    expect(isRedirect(e)).toBe(true);
    expect(e.status).toBe(301);
    expect(e.options.href).toBe(`/en/courses/course/${NEW}`);
    const route = readFileSync(
      resolve(process.cwd(), "src/routes/en/courses/course/$slug.tsx"),
      "utf8",
    );
    expect(route).toContain('loadGroupForPage(params.slug, "en")');
  });

  it("still serves the page while the database has the old slug", async () => {
    db.rows = [{ level: "A1", format: "online", start_date: "2027-01-09" }];
    await expect(loadGroupForPage(OLD)).resolves.toMatchObject({
      level: "A1",
    });
  });

  it("leaves any other unknown address a 404", async () => {
    expect(isNotFound(await caught(loadGroupForPage("nu-exista-grupa")))).toBe(
      true,
    );
  });
});

describe("the migration that renames it", () => {
  const dir = resolve(process.cwd(), "supabase/migrations");
  const file = readdirSync(dir).find((f) =>
    f.endsWith("_rename_january_2027_group_slug.sql"),
  );

  it("lives in supabase/migrations, named and ordered like the others", () => {
    expect(file).toBeDefined();
    expect(file).toMatch(/^\d{14}_[a-z0-9_]+\.sql$/);
    expect(file!.slice(0, 14) > "20261130101500").toBe(true);
  });

  it("changes only that row, and only while the new slug is free", () => {
    const sql = readFileSync(resolve(dir, file!), "utf8")
      .replace(/--.*$/gm, "")
      .replace(/\s+/g, " ");
    expect(sql).toContain(`update public.group_cohorts set slug = '${NEW}'`);
    expect(sql).toContain(`where slug = '${OLD}'`);
    expect(sql).toContain(
      `and not exists ( select 1 from public.group_cohorts taken where taken.slug = '${NEW}' )`,
    );
    expect(sql.match(/\bupdate\b/gi)).toHaveLength(1);
    expect(sql).not.toMatch(/\b(delete|insert|alter|drop)\b/i);
  });
});
