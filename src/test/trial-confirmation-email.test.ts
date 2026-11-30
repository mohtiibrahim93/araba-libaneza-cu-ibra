import { describe, expect, it } from "vitest";
import * as React from "react";
import { render } from "@react-email/components";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";
import { code } from "./helpers/sourceText";

/**
 * The free trial's confirmation email (QA, 28 Nov 2026; owner, 30 Nov 2026):
 * the manage link appeared twice (a button, then the same address printed as
 * a second link) and "Zoom" twice, and nothing restated the 24-hour rule the
 * visitor agreed to on /trial. Each link now appears once and the rule is
 * there, in /trial's own words, in both languages.
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const TEMPLATE =
  "supabase/functions/_shared/transactional-email-templates/booking-confirmation.tsx";
const ZOOM = "https://zoom.example.test/j/123";
const MANAGE = "https://centruldearabalibaneza.com/booking/manage/tok";

/** The real Deno template, with the installed npm equivalents. */
function loadTemplate() {
  const require = createRequire(import.meta.url);
  const out = ts.transpileModule(read(TEMPLATE), {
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
      throw new Error(`Unexpected edge-template import: ${name}`);
    },
    module,
    module.exports,
  );
  return (module.exports["template"] as { component: React.ComponentType<any> })
    .component;
}

const trial = (lang: "ro" | "en", extra: Record<string, unknown> = {}) => ({
  name: "Synthetic",
  whenLabel: lang === "en" ? "3 Dec 2026, 18:00" : "3 dec. 2026, 18:00",
  durationMin: 50,
  format: "online",
  meetLink: ZOOM,
  manageUrl: MANAGE,
  lang,
  noShowFee: 150,
  ...extra,
});

async function html(props: Record<string, unknown>) {
  return render(React.createElement(loadTemplate(), props));
}
async function text(props: Record<string, unknown>) {
  return render(React.createElement(loadTemplate(), props), {
    plainText: true,
  });
}
const count = (s: string, needle: string) => s.split(needle).length - 1;
const collapse = (s: string) => s.replace(/\s+/g, " ");

describe("each link once", () => {
  it.each(["ro", "en"] as const)("in the %s email", async (lang) => {
    const h = await html(trial(lang));
    expect(count(h, `href="${ZOOM}"`)).toBe(1);
    expect(count(h, `href="${MANAGE}"`)).toBe(1);
    // The manage address is not printed as text any more.
    expect(count(h, `>${MANAGE}<`)).toBe(0);
    // "Zoom" is said once, with the link.
    expect(count(h, "Zoom")).toBe(1);
    const t = await text(trial(lang));
    expect(count(t, ZOOM)).toBe(1);
    expect(count(t, MANAGE)).toBe(1);
  });

  it("an online booking with no link still says it is on Zoom", async () => {
    const h = await html(trial("ro", { meetLink: undefined }));
    expect(h).toContain("Online (Zoom)");
  });
});

describe("the 24-hour rule", () => {
  // Word for word what /trial shows beside the calendar.
  const scheduler = collapse(read("src/components/NativeScheduler.tsx"));
  const RULE = {
    ro: "Poți anula sau reprograma gratuit cu cel puțin 24 de ore înainte. Dacă anulezi cu mai puțin de 24 de ore înainte, sau nu te prezinți, se încasează",
    en: "You can cancel or reschedule free of charge at least 24 hours before. If you cancel less than 24 hours before, or you do not show up,",
  };
  const AFTER = {
    ro: "150 lei, pentru că ora a fost rezervată pentru tine. Dacă a apărut o urgență reală, scrie-ne pe WhatsApp și vedem cazul.",
    en: "150 lei is charged, because the time was kept for you. If a real emergency came up, write to us on WhatsApp and we will look at that case.",
  };

  it("is the one /trial states", () => {
    expect(scheduler).toContain(RULE.ro);
    expect(scheduler).toContain(RULE.en);
    expect(scheduler).toContain(
      "pentru că ora a fost rezervată pentru tine. Dacă a apărut o urgență reală, scrie-ne pe WhatsApp și vedem cazul.",
    );
    expect(scheduler).toContain(
      "is charged, because the time was kept for you. If a real emergency came up, write to us on WhatsApp and we will look at that case.",
    );
  });

  it.each(["ro", "en"] as const)("is in the %s trial email", async (lang) => {
    const t = collapse(await text(trial(lang)));
    expect(t).toContain(
      lang === "en" ? "The 24-hour rule" : "Regula de 24 de ore",
    );
    expect(t).toContain(`${RULE[lang]} ${AFTER[lang]}`);
  });

  it("is not in other booking emails", async () => {
    const t = await text(trial("ro", { noShowFee: undefined }));
    expect(t).not.toContain("24 de ore");
  });

  it("is asked for by booking-create for a trial only, at the trial fee", () => {
    const create = code(read("supabase/functions/booking-create/index.ts"));
    expect(create).toContain(
      code(
        '...(et.slug === "trial" ? { noShowFee: TRIAL_NO_SHOW_FEE_BANI / 100 } : {})',
      ),
    );
    expect(read("supabase/functions/_shared/prices.ts")).toContain(
      "export const TRIAL_NO_SHOW_FEE_BANI = PRIVATE_LESSON * 100;",
    );
  });

  it("the English email has no Romanian in it", async () => {
    // The school's name is the one Romanian thing it keeps.
    const t = (await text(trial("en"))).replaceAll(
      "Arabă Libaneză cu Ibra",
      "",
    );
    expect(t).not.toMatch(/[ăâîșțĂÂÎȘȚ]|Regula|Gestionează|Programarea/);
  });
});

describe("the preview copy stays the same template", () => {
  it("src/lib/email-templates/booking-confirmation.tsx matches", () => {
    const edge = read(TEMPLATE)
      .replace("npm:react@19.3.1", "react")
      .replace("npm:@react-email/components@1.0.12", "@react-email/components")
      .replace("./registry.ts", "./registry");
    expect(read("src/lib/email-templates/booking-confirmation.tsx")).toBe(edge);
  });
});
