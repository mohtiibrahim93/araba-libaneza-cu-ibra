import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Review of 15 December 2026, package B (database, row security, privacy).
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const migrations = readdirSync(resolve(process.cwd(), "supabase/migrations"));

/** Every column of registrations, from the generated types. */
const registrationColumns = (() => {
  const types = read("src/integrations/supabase/types.ts");
  const start = types.indexOf("      registrations: {");
  const insert = types.indexOf("Insert: {", start);
  const end = types.indexOf("}", insert);
  return new Set(
    [...types.slice(insert, end).matchAll(/\n\s+(\w+)\??:/g)].map((m) => m[1]),
  );
})();

/** The registrations columns a public form's row object names. */
const formInsertColumns = (
  file: string,
  marker = '.from("registrations").insert({',
) => {
  const src = read(file);
  const at = src.indexOf(marker);
  expect(at).toBeGreaterThan(-1);
  const open = src.indexOf("{", at);
  let depth = 0;
  let end = open;
  for (; end < src.length; end++) {
    if (src[end] === "{") depth++;
    if (src[end] === "}" && --depth === 0) break;
  }
  const body = src
    .slice(open, end + 1)
    .replace(/\/\/.*$/gm, "")
    .replace(/"[^"]*"/g, '""');
  const keys = new Set<string>();
  for (const m of body.matchAll(/(\w+)\s*:/g)) keys.add(m[1]!);
  for (const m of body.matchAll(/^\s*(\w+),\s*$/gm)) keys.add(m[1]!);
  return [...keys].filter((k) => registrationColumns.has(k));
};

describe("a sign-up from the website cannot write internal columns", () => {
  const name = "20261215020000_registrations_public_insert_columns.sql";
  const sql = read(`supabase/migrations/${name}`);
  const allowList = [
    ...sql
      .match(/public_columns constant text\[\] := array\[([^\]]*)\]/)![1]!
      .matchAll(/'(\w+)'/g),
  ].map((m) => m[1]);

  it("is a new migration", () => {
    expect(migrations).toContain(name);
  });

  it("keeps exactly the columns the two public forms send", () => {
    // The level-check callback form no longer inserts from the browser (it
    // goes through trial-registration since audit C13); its columns were a
    // subset of these, so the list is unchanged.
    // The registration form now sends its row to registration-submit (audit
    // F9), which makes the id itself and takes only the columns of
    // _shared/public-registration.ts — the same list as this migration.
    const sent = new Set(
      formInsertColumns(
        "src/components/RegistrationFormSection.tsx",
        "const registration = {",
      ),
    );
    expect([...allowList].filter((c) => c !== "id").sort()).toEqual(
      [...sent].sort(),
    );
    const shared = read("supabase/functions/_shared/public-registration.ts");
    const tsList = [
      ...shared
        .slice(shared.indexOf("PUBLIC_REGISTRATION_COLUMNS = ["))
        .split("] as const")[0]!
        .matchAll(/"(\w+)"/g),
    ].map((m) => m[1]);
    expect(tsList).toEqual(allowList);
    expect(read("src/pages/VerificareNivel.tsx")).not.toContain(
      '.from("registrations").insert(',
    );
  });

  it("resets everything else, seat_hold_until and student_id included", () => {
    for (const internal of [
      "seat_hold_until",
      "student_id",
      "payment_status",
      "canceled_at",
      "refunded_at",
      "anonymized_at",
      "card_fingerprint",
      "source",
      "payment_method",
      "stripe_subscription_id",
      "months_paid",
      "catch_up_fee_status",
      "followup_snoozed_until",
      "contact_email",
    ]) {
      expect(registrationColumns.has(internal)).toBe(true);
      expect(allowList).not.toContain(internal);
    }
    // every other column goes back to its default, read from the catalog
    expect(sql).toContain("pg_get_expr(d.adbin, d.adrelid)");
    expect(sql).toContain("a.attname::text <> all (public_columns)");
    expect(sql).toContain("NEW := jsonb_populate_record(NEW, v_reset)");
  });

  it("keeps lead_status only as new or incomplete", () => {
    expect(sql).toContain(
      "if NEW.lead_status is null or NEW.lead_status not in ('new', 'incomplete') then",
    );
    expect(sql).toContain("NEW.lead_status := 'new';");
  });

  it("acts only for browser callers and leaves the service role alone", () => {
    expect(sql).toContain("security invoker");
    expect(sql).toContain(
      "if current_user::text not in ('anon', 'authenticated') then",
    );
  });

  it("fires before the other BEFORE INSERT triggers (they run in name order)", () => {
    const trigger = "a_reset_public_registration_internal_columns";
    expect(sql).toContain(
      `create trigger ${trigger}\n  before insert on public.registrations`,
    );
    const others: string[] = [];
    for (const m of migrations) {
      const text = read(`supabase/migrations/${m}`);
      for (const t of text.matchAll(
        /create trigger (\w+)\s+before insert on public\.registrations/gi,
      ))
        others.push(t[1]!);
    }
    expect(others).toContain("trg_registrations_attach_student");
    for (const o of others.filter((o) => o !== trigger))
      expect(trigger < o).toBe(true);
  });
});

describe("anonymize clears every copy of the person's details", () => {
  const sql = read(
    "supabase/migrations/20261215020100_anonymize_registrations_everywhere.sql",
  );
  const fn = read("supabase/functions/admin-registrations/index.ts");
  const action = fn.slice(
    fn.indexOf('if (action === "anonymize"'),
    fn.indexOf("// Recent admin activity (audit trail)."),
  );

  it("clears the registration, the contact email included", () => {
    for (const s of [
      "email = null",
      "contact_email = null",
      "phone = 'anonimizat'",
      "notes = null",
      "child_age = null",
      "anonymized_at = now()",
    ])
      expect(sql).toContain(s);
  });

  it("clears the lessons, the credits, the requests and the excusal reasons", () => {
    expect(sql).toMatch(
      /update public\.bookings\s+set student_name = placeholder,\s+student_email = '',\s+student_phone = null,\s+google_contact_email = null,\s+notes = null,\s+appeal_text = null/,
    );
    expect(sql).toMatch(
      /update public\.student_credits\s+set holder_name = placeholder,\s+holder_email = null/,
    );
    expect(sql).toMatch(
      /update public\.cancellation_requests\s+set name = null,\s+email = null/,
    );
    expect(sql).toMatch(/update public\.lesson_excusals\s+set reason = null/);
    expect(sql).toMatch(
      /update public\.students s\s+set full_name = placeholder/,
    );
  });

  it("is for the service role only", () => {
    expect(sql).toContain("security definer");
    expect(sql).toContain(
      "revoke all on function public.anonymize_registrations(uuid[], text) from public, anon, authenticated;",
    );
    expect(sql).toContain(
      "grant execute on function public.anonymize_registrations(uuid[], text) to service_role;",
    );
  });

  it("the admin action calls it instead of clearing a few columns itself", () => {
    expect(action).toContain(
      'supabase.rpc(\n        "anonymize_registrations"',
    );
    expect(action).toContain("p_actor: callerEmail!");
    expect(action).not.toContain('.from("registrations")');
    expect(action).not.toContain('.from("cancellation_requests")');
  });
});

describe("smaller database fixes", () => {
  it("the second rate_limit_events migration is idempotent, so a fresh replay passes (owner, 16 Dec 2026)", () => {
    expect(
      read("supabase/migrations/20260701155030_f4a1e8b2-9c3d-4e6a-8b1f-7d2e5c9a3b6f.sql"),
    ).toContain("CREATE TABLE public.rate_limit_events (");
    const second = read(
      "supabase/migrations/20260702095246_fe241130-ef21-4248-a8b8-1406ebc73eda.sql",
    );
    expect(second).toContain("CREATE TABLE IF NOT EXISTS public.rate_limit_events (");
    expect(second).toContain("CREATE INDEX IF NOT EXISTS rate_limit_events_bucket_created_idx");
    const doc = read("docs/MIGRATIONS_REPLAY.md");
    expect(doc).toContain("20260702095246");
    expect(doc).toContain("Fixed on 16 December 2026");
  });

  it("drops the policy for the service role, which never applied", () => {
    expect(
      read(
        "supabase/migrations/20261215020200_drop_noop_service_role_update_policy.sql",
      ),
    ).toContain(
      'drop policy if exists "Service role can update payment status" on public.registrations;',
    );
  });

  it("has no drizzle config or schema", () => {
    expect(existsSync(resolve(process.cwd(), "drizzle.config.ts"))).toBe(false);
    expect(existsSync(resolve(process.cwd(), "drizzle"))).toBe(false);
  });

  it("keeps real student names out of the calendar test fixtures", () => {
    for (const f of [
      "src/test/calendar-auto-import.test.ts",
      "src/test/cohort-sessions.test.ts",
      "src/test/package-lessons.test.ts",
    ])
      expect(read(f)).not.toMatch(/\bIoana?\b|\bRadu\b|\bDiana\b|\bcarlo\b/);
  });

  it("keeps the owner's personal address out of the repository notes", () => {
    for (const f of [
      "README.md",
      ".lovable/plan/plan-pe-valuri-admin-live-contact-plăți-rezervări-2026-09-23.md",
    ])
      expect(read(f)).not.toMatch(/mohtiibrahim[+@]/);
  });
});
