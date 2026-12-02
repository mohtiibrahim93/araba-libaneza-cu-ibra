import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { formatLei } from "@/lib/pricing";
import { translations } from "@/lib/i18n";

/**
 * Prices (QA, 28 Nov 2026, item 23): the price cards on a phone left out
 * "lei", English pages wrote "1.700" instead of "1,700", and the cards mixed
 * "LEI" and "lei".
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

/** formatLei(...) calls given a single argument, i.e. no language. */
function callsWithoutLanguage(src: string): string[] {
  const out: string[] = [];
  let i = 0;
  for (;;) {
    const j = src.indexOf("formatLei(", i);
    if (j < 0) return out;
    const start = j + "formatLei(".length;
    let depth = 1;
    let k = start;
    let comma = false;
    while (depth) {
      const ch = src[k]!;
      if ("([{".includes(ch)) depth++;
      else if (")]}".includes(ch)) depth--;
      else if (ch === "," && depth === 1 && src.slice(k + 1).trim()[0] !== ")")
        comma = true;
      k++;
    }
    const args = src.slice(start, k - 1);
    if (!comma && args.trim()) out.push(`formatLei(${args.trim()})`);
    i = k;
  }
}

describe("thousands follow the page's language", () => {
  it("1,700 in English, 1.700 in Romanian", () => {
    expect(formatLei(1700, "en")).toBe("1,700");
    expect(formatLei(1700, "ro")).toBe("1.700");
    expect(formatLei(10710, "en")).toBe("10,710");
  });

  it("every public price passes the page's language", () => {
    for (const p of [
      "src/components/ProgramsSection.tsx",
      "src/components/booking/BookingLanding.tsx",
      "src/components/courses/CourseCard.tsx",
      "src/components/RegistrationForm/GroupFields.tsx",
      "src/components/RegistrationForm/PrivateFields.tsx",
      "src/pages/Preturi.tsx",
      "src/pages/courses/CursGrup.tsx",
      "src/pages/courses/CursCopii.tsx",
      "src/pages/courses/CursPrivate.tsx",
    ]) {
      expect(callsWithoutLanguage(read(p)), p).toEqual([]);
    }
  });
});

describe("the private-lesson Pay buttons (review, 2 Dec 2026)", () => {
  it("write the amount the page's way: Pay 1,700 lei / Plătește 1.700 lei", () => {
    const src = read("src/components/NativeScheduler.tsx");
    for (const amount of ["amount / 100", "total"]) {
      expect(src).toContain(`\`Pay \${formatLei(${amount}, lang)} lei\``);
      expect(src).toContain(`\`Plătește \${formatLei(${amount}, lang)} lei\``);
    }
    expect(src).not.toMatch(/Pay \$\{formatLei\([^,)]*\)\} lei/);
  });
});

describe("every price card says lei", () => {
  it("the phone cards on /preturi", () => {
    const src = read("src/pages/Preturi.tsx");
    const phone = src.slice(src.indexOf("Phones: one card per level"));
    expect(phone).toContain("{formatLei(online, lang)} lei</b> online");
    expect(phone).toContain("{formatLei(fizic, lang)} lei</b>");
    expect(phone).toMatch(/formatLei\(full\(online, months\), lang\)\} lei/);
    expect(phone).toMatch(/formatLei\(full\(fizic, months\), lang\)\} lei/);
  });

  it("the level table on /cursuri/grup", () => {
    const src = read("src/pages/courses/CursGrup.tsx");
    for (const v of ["online", "fizic", "fullOnline", "fullFizic"])
      expect(src).toContain(`{formatLei(${v}, lang)} lei`);
  });

  it("in lowercase, the same on every card", () => {
    for (const p of [
      "src/components/courses/CourseCard.tsx",
      "src/components/ProgramsSection.tsx",
      "src/components/RegistrationForm/GroupFields.tsx",
      "src/components/RegistrationForm/PrivateFields.tsx",
    ]) {
      expect(read(p), p).not.toMatch(/\bLEI\b/);
    }
    for (const lang of ["ro", "en"] as const) {
      const t = translations[lang];
      for (const key of [
        "priceLeiPerMonth",
        "priceLeiPerLesson",
        "privatePricePerLesson",
        "kidsPrivatePricePerLesson",
        "privateQuantitySaved",
        "privateQuantityPerLesson",
      ] as const) {
        expect(t[key], `${lang}.${key}`).toMatch(/\blei\b/);
        expect(t[key], `${lang}.${key}`).not.toMatch(/\bLEI\b/);
      }
    }
  });
});
