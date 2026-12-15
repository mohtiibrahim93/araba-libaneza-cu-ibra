import { describe, expect, it, vi } from "vitest";
import * as React from "react";
import { render } from "@react-email/components";
import { createRequire } from "node:module";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, normalize, resolve } from "node:path";
import ts from "typescript";
import { loadEdgeHandler, loadEdgeModule } from "./helpers/edge-handler";

/**
 * Registration confirmations (owner, 30 Nov 2026):
 * - "Gestionează înscrierea" / "Manage your registration" opens Contul meu,
 *   /contul-meu or /en/my-account by the email's language. It opened the home
 *   page.
 * - An English email never shows a Romanian date or day name. The group start
 *   date was always "9 ian. 2027" and a kids slot "sâmbătă, 11:00".
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const SITE = "https://centruldearabalibaneza.com";

type Reg = Record<string, unknown>;
type EmailData = {
  manageUrl?: string;
  startDateLabel?: string;
  scheduleLabel?: string;
};

function notify(reg: Reg, rows: Record<string, Reg>) {
  vi.spyOn(console, "log").mockImplementation(() => {});
  const sendTemplateEmail = vi.fn(async () => ({ sent: true }));
  const db = {
    auth: {},
    from: (table: string) => {
      const q: Record<string, unknown> = {
        select: () => q,
        eq: () => q,
        in: () => q,
        maybeSingle: async () => ({
          data: table === "registrations" ? reg : (rows[table] ?? null),
          error: null,
        }),
        // email_send_log: nothing tried yet.
        then: (ok: (v: unknown) => unknown) =>
          Promise.resolve({ data: [], error: null }).then(ok),
      };
      return q;
    },
  };
  const handler = loadEdgeHandler(
    "supabase/functions/notify-registration/index.ts",
    {
      "https://esm.sh/@supabase/supabase-js@2.57.2": { createClient: () => db },
      "../_shared/cors.ts": { buildCorsHeaders: () => ({}) },
      "../_shared/managed-email.ts": { sendTemplateEmail },
      "../_shared/registration-access.ts": {
        signRegistrationId: async () => "sig",
      },
      "../_shared/verified-registration-owner.ts": {
        verifiedRegistrationOwner: async () => true,
      },
      "../_shared/transactional-email-templates/language.ts": loadEdgeModule(
        "supabase/functions/_shared/transactional-email-templates/language.ts",
        {},
      ),
    },
    { SUPABASE_URL: "https://example.test", SUPABASE_SERVICE_ROLE_KEY: "k" },
  );
  return handler(
    new Request("https://example.test/notify-registration", {
      method: "POST",
      body: JSON.stringify({ registrationId: reg["id"] }),
    }),
  ).then(() => {
    const calls = sendTemplateEmail.mock.calls as unknown as Array<
      [string, string, { templateData: EmailData }]
    >;
    return calls.find(([name]) =>
      name.endsWith("registration-confirmation"),
    )![2].templateData;
  });
}

const reg = (over: Reg): Reg => ({
  id: "00000000-0000-4000-8000-000000000001",
  created_at: new Date().toISOString(),
  name: "Synthetic Student",
  phone: "+40700000000",
  email: "student@example.test",
  payment_status: "unpaid",
  ...over,
});
const cohort = {
  group_cohorts: {
    start_date: "2027-01-09",
    schedule_label_ro: "sâmbătă, 15:00–16:30",
    schedule_label_en: "Saturdays, 15:00–16:30",
  },
};
const kidsSlot = {
  kids_class_slots: { weekday: 6, start_time: "11:00:00", duration_min: 60 },
};

describe("the manage link in the registration confirmations", () => {
  it.each([
    ["ro", `${SITE}/contul-meu`],
    ["en", `${SITE}/en/my-account`],
  ])("a %s email links to Contul meu", async (language, url) => {
    for (const form_type of ["group", "private", "kids"]) {
      const data = await notify(
        reg({ language, form_type, cohort_id: "c1", kids_slot_id: "s1" }),
        { ...cohort, ...kidsSlot },
      );
      expect(data.manageUrl, form_type).toBe(url);
    }
  });

  it("both pages exist", () => {
    expect(read("src/routes/contul-meu.tsx")).toContain('"/contul-meu"');
    expect(read("src/routes/en/my-account.tsx")).toContain('"/en/my-account"');
  });
});

describe("dates and days in the email's language", () => {
  it("a group start date and schedule", async () => {
    const ro = await notify(
      reg({ language: "ro", form_type: "group", cohort_id: "c1" }),
      cohort,
    );
    expect(ro.startDateLabel).toBe("9 ianuarie 2027");
    expect(ro.scheduleLabel).toBe("sâmbătă, 15:00–16:30");
    const en = await notify(
      reg({ language: "en", form_type: "group", cohort_id: "c1" }),
      cohort,
    );
    expect(en.startDateLabel).toBe("9 January 2027");
    expect(en.scheduleLabel).toBe("Saturdays, 15:00–16:30");
  });

  it("a kids slot", async () => {
    const ro = await notify(
      reg({ language: "ro", form_type: "kids", kids_slot_id: "s1" }),
      kidsSlot,
    );
    expect(ro.scheduleLabel).toBe("sâmbătă, 11:00");
    const en = await notify(
      reg({ language: "en", form_type: "kids", kids_slot_id: "s1" }),
      kidsSlot,
    );
    expect(en.scheduleLabel).toBe("Saturday, 11:00");
  });

  it("a booking email's time (booking-create, -manage, -reminders)", () => {
    const { fmtBookingLocal } = loadEdgeModule(
      "supabase/functions/_shared/booking-emails.ts",
      { "./managed-email.ts": { sendTemplateEmail: async () => ({}) } },
    ) as { fmtBookingLocal: (iso: string, lang: "ro" | "en") => string };
    // 3 December 2026, 18:00 in Bucharest (UTC+2).
    expect(fmtBookingLocal("2026-12-03T16:00:00Z", "ro")).toBe(
      "3 dec. 2026, 18:00",
    );
    expect(fmtBookingLocal("2026-12-03T16:00:00Z", "en")).toBe(
      "3 Dec 2026, 18:00",
    );
  });
});

/** The real Deno template, with the installed npm equivalents. */
function loadTemplate(file: string) {
  const require = createRequire(import.meta.url);
  const load = (p: string): Record<string, unknown> => {
    const out = ts.transpileModule(read(p), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.React,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText;
    const module = { exports: {} as Record<string, unknown> };
    new Function("require", "module", "exports", out)(
      (name: string) => {
        if (name === "npm:react@19.3.1") return require("react");
        if (name === "npm:@react-email/components@1.0.12")
          return require("@react-email/components");
        if (name.startsWith("."))
          return load(normalize(join(dirname(p), name)));
        throw new Error(`Unexpected edge-template import: ${name}`);
      },
      module,
      module.exports,
    );
    return module.exports;
  };
  const exports = load(
    `supabase/functions/_shared/transactional-email-templates/${file}`,
  );
  return (exports["template"] as { component: React.ComponentType<any> })
    .component;
}

describe("the English group confirmation, rendered", () => {
  it("has no Romanian date and links to My account", async () => {
    const data = await notify(
      reg({ language: "en", form_type: "group", cohort_id: "c1" }),
      cohort,
    );
    const Email = loadTemplate("group-registration-confirmation.tsx");
    const html = await render(React.createElement(Email, data));
    expect(html).toContain("9 January 2027");
    expect(html).toContain(`href="${SITE}/en/my-account"`);
    expect(html).toContain("Manage your registration");
    expect(html).not.toMatch(
      /\b(ian\.|ianuarie|sâmbătă|duminică|luni|marți|miercuri|joi|vineri)\b/,
    );
  });
});

describe("no email hard-codes Romanian dates", () => {
  // Every Intl date format in the edge functions follows a language, except
  // the GDPR request, which only ever goes to the school's own inbox.
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const f of readdirSync(resolve(process.cwd(), dir))) {
      const p = join(dir, f);
      if (statSync(resolve(process.cwd(), p)).isDirectory()) walk(p);
      else if (/\.(ts|tsx)$/.test(f)) files.push(p);
    }
  };
  walk("supabase/functions");

  it("formats dates by the reader's language", () => {
    const fixed = files.filter((f) =>
      /DateTimeFormat\(\s*"ro-RO"|Date\([^)]*\)\.toLocale\w*String\(\s*"ro-RO"/.test(
        read(f),
      ),
    );
    expect(fixed).toEqual(["supabase/functions/gdpr-request/index.ts"]);
    expect(read("supabase/functions/gdpr-request/index.ts")).toContain(
      'sendTemplateEmail("gdpr-erasure-request", ""',
    );
  });

  it("keeps Romanian month names only beside English ones", () => {
    const withMonths = files.filter((f) => /"ian\."/.test(read(f)));
    expect(withMonths).toEqual([
      "supabase/functions/_shared/booking-emails.ts",
    ]);
    expect(read(withMonths[0]!)).toContain('"Jan"');
  });
});
