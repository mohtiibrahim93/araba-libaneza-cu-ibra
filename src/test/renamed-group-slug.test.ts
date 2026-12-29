import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { isNotFound, isRedirect } from "@tanstack/react-router";

/**
 * The English A1 online group's page address carries its start date. It
 * read 21 November 2026 until the start moved to 9 January 2027 (QA, 28 Nov
 * 2026, item 8), then the start moved again, to 13 February 2027 (owner,
 * 29 Dec 2026). Each old address answers with one permanent redirect to the
 * current one.
 */
const OLD = "a1-online-engleza-grupa-1-21-noiembrie-2026";
const JAN = "a1-online-engleza-grupa-1-9-ianuarie-2027";
const NEW = "a1-online-engleza-grupa-1-13-februarie-2027";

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

describe("the old addresses of the English A1 online group", () => {
  it("knows the new slug, from both old ones, with no chain", () => {
    expect(renamedGroupSlug(OLD)).toBe(NEW);
    expect(renamedGroupSlug(JAN)).toBe(NEW);
    expect(renamedGroupSlug(JAN.toUpperCase())).toBe(NEW);
    expect(renamedGroupSlug(NEW)).toBeNull();
  });

  it("sends the 9 January address to the new page too, in both languages", async () => {
    const ro = (await caught(loadGroupForPage(JAN))) as Response & {
      options: { href: string };
    };
    expect(isRedirect(ro)).toBe(true);
    expect(ro.status).toBe(301);
    expect(ro.options.href).toBe(`/cursuri/curs/${NEW}`);
    const en = (await caught(loadGroupForPage(JAN, "en"))) as Response & {
      options: { href: string };
    };
    expect(en.status).toBe(301);
    expect(en.options.href).toBe(`/en/courses/course/${NEW}`);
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
    await expect(loadGroupForPage(JAN)).resolves.toMatchObject({
      level: "A1",
    });
    expect(db.slugs).toEqual([JAN]);
  });

  it("leaves any other unknown address a 404", async () => {
    expect(isNotFound(await caught(loadGroupForPage("nu-exista-grupa")))).toBe(
      true,
    );
  });
});

describe("the first migration, 21 November → 9 January", () => {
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
    expect(sql).toContain(`update public.group_cohorts set slug = '${JAN}'`);
    expect(sql).toContain(`where slug = '${OLD}'`);
    expect(sql).toContain(
      `and not exists ( select 1 from public.group_cohorts taken where taken.slug = '${JAN}' )`,
    );
    expect(sql.match(/\bupdate\b/gi)).toHaveLength(1);
    expect(sql).not.toMatch(/\b(delete|insert|alter|drop)\b/i);
  });
});

describe("the move to 13 February 2027", () => {
  const dir = resolve(process.cwd(), "supabase/migrations");
  const file = readdirSync(dir).find((f) =>
    f.endsWith("_move_english_a1_group_to_13_february_2027.sql"),
  );
  const sql = () =>
    readFileSync(resolve(dir, file!), "utf8")
      .replace(/--.*$/gm, "")
      .replace(/\s+/g, " ");
  const GROUP = "5051a24d-92a9-4147-b83f-1d4f8c49ae21";

  it("lives in supabase/migrations, after the earlier ones", () => {
    expect(file).toBeDefined();
    expect(file).toMatch(/^\d{14}_[a-z0-9_]+\.sql$/);
    expect(file!.slice(0, 14) > "20261218170500").toBe(true);
  });

  it("moves the same group to Saturday and Sunday 14:00–15:30 from 13 February", () => {
    const s = sql();
    expect(s).toContain("start_date = '2027-02-13'");
    expect(s).toContain("start_time = '14:00', end_time = '15:30'");
    expect(s).toContain("end_date = '2027-05-30'");
    expect(s).toContain("end_date_is_estimate = true");
    expect(s).toContain(
      "Sâmbătă 14:00–15:30 & Duminică 14:00–15:30 · predare în engleză · start sâmbătă, 13 februarie 2027 · 32 de lecții · maximum 6 cursanți",
    );
    expect(s).toContain(
      "Saturday 14:00–15:30 & Sunday 14:00–15:30 · starts Saturday 13 February 2027 · 32 lessons · max 6 students · taught in English",
    );
    expect(s).toContain(`where id = '${GROUP}' and start_date = '2027-01-09'`);
    expect(s).toContain(
      `when not exists ( select 1 from public.group_cohorts taken where taken.slug = '${NEW}' ) then '${NEW}'`,
    );
  });

  it("updates in place: no new group, no prices, seats, students or payments", () => {
    const s = sql();
    expect(s.match(/\bupdate\b/gi)).toHaveLength(2);
    expect(s).not.toMatch(/\b(delete|insert|alter|drop|truncate)\b/i);
    expect(s).not.toMatch(
      /price|max_seats|session_count|registrations|payments/i,
    );
    expect(s).toContain(
      `update public.cohort_meetings set start_time = '14:00', end_time = '15:30' where cohort_id = '${GROUP}' and weekday in (0, 6)`,
    );
  });

  it("gives 32 weekend lessons from 13 February to 30 May 2027", () => {
    const days: string[] = [];
    for (
      let d = new Date("2027-02-13T12:00:00Z");
      days.length < 32;
      d.setUTCDate(d.getUTCDate() + 1)
    ) {
      if (d.getUTCDay() === 6 || d.getUTCDay() === 0)
        days.push(d.toISOString().slice(0, 10));
    }
    expect(days[0]).toBe("2027-02-13");
    expect(days[1]).toBe("2027-02-14");
    expect(days[31]).toBe("2027-05-30");
  });
});
