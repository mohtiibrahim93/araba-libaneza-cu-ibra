import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { isRedirect } from "@tanstack/react-router";
import { renderRoute } from "./helpers/appRouter";
import { hasRoute, redirectsTo, routeFiles } from "./helpers/routes";
import { resolveRedirect } from "@/lib/redirects";
import { languageCounterpart } from "@/lib/languageRoutes";
import { allSeoRoutes, hreflangPairs, seoHead } from "@/lib/seoHead";
import { PRICE, formatLei } from "@/lib/pricing";
import { KIDS_COURSE_AVAILABILITY } from "@/lib/courseSchema";
import { Route as OldKidsRoute } from "@/routes/curs-araba-copii";

/**
 * The owner's plan (Dec 2026): /curs-araba-copii was a second kids' page next
 * to the official /cursuri/copii. Its educational content and FAQ moved to
 * /cursuri/copii (in Romanian and English), the old address answers a real 301,
 * the guessed kids' URLs point straight at the survivor, and since no kids'
 * group is running the page offers a waiting list instead of clickable cards.
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const BASE = "https://centruldearabalibaneza.com";

function* sourceFiles(dir: string): Generator<string> {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) {
      if (entry === "test") continue;
      yield* sourceFiles(p);
    } else if (/\.tsx?$/.test(entry)) {
      yield p;
    }
  }
}

describe("/curs-araba-copii is a permanent redirect", () => {
  it("throws a 301 to /cursuri/copii before anything renders", () => {
    let thrown: unknown;
    try {
      (OldKidsRoute.options.beforeLoad as unknown as () => void)();
    } catch (e) {
      thrown = e;
    }
    const r = thrown as Response & { options: { href: string } };
    expect(isRedirect(r)).toBe(true);
    // The status the server answers with — a real 301, not a client hop.
    expect(r.status).toBe(301);
    expect(r.options.href).toBe("/cursuri/copii");
    expect(redirectsTo("/curs-araba-copii")).toBe("/cursuri/copii");
  });

  it("the old page component is gone", () => {
    expect(
      readdirSync(resolve(process.cwd(), "src/pages/seo")).includes(
        "CursArabaCopii.tsx",
      ),
    ).toBe(false);
    expect(read("src/routes/curs-araba-copii.tsx")).not.toContain("component");
  });

  it("no route-level redirect lands on another redirect", () => {
    const chains = routeFiles()
      .map((r) => [r.path, redirectsTo(r.path)] as const)
      .filter(([, to]) => to && redirectsTo(to.split(/[?#]/)[0]!))
      .map(([from, to]) => `${from} -> ${to}`);
    expect(chains).toEqual([]);
  });

  it("is out of the sitemap and llms.txt, and canonicalises to the survivor", () => {
    const sitemap = read("public/sitemap.xml");
    expect(sitemap).not.toContain(`<loc>${BASE}/curs-araba-copii</loc>`);
    expect(sitemap).toContain(`<loc>${BASE}/cursuri/copii</loc>`);
    expect(sitemap).toContain(`<loc>${BASE}/en/courses/children</loc>`);
    const llms = read("public/llms.txt");
    expect(llms).not.toContain("(/curs-araba-copii)");
    expect(llms).toContain("(/cursuri/copii)");
    const old = allSeoRoutes().find((r) => r.path === "/curs-araba-copii");
    expect(old?.canonical).toBe("/cursuri/copii");
  });

  it("no page, component or assistant answer links to the old address", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(resolve(process.cwd(), "src"))) {
      const rel = file.replace(`${process.cwd()}/`, "");
      // The route itself, its head entry (canonical) and the generated tree.
      if (
        rel === "src/routes/curs-araba-copii.tsx" ||
        rel === "src/lib/seoHead.ts" ||
        rel === "src/routeTree.gen.ts"
      )
        continue;
      const src = readFileSync(file, "utf8");
      if (/["'`]\/curs-araba-copii["'`]/.test(src)) offenders.push(rel);
      if (/(pe|on) (pagina )?\/curs-araba-copii/.test(src)) offenders.push(rel);
    }
    expect(offenders).toEqual([]);
  });
});

describe("guessed kids' URLs go straight to the kids' course", () => {
  it.each([
    ["/cursuri-copii", "/cursuri/copii"],
    ["/curs-copii", "/cursuri/copii"],
    ["/araba-copii", "/cursuri/copii"],
    ["/copii", "/cursuri/copii"],
    ["/en/kids", "/en/courses/children"],
    ["/en/arabic-for-kids", "/en/courses/children"],
  ])("%s -> %s, with no second hop", (from, to) => {
    expect(resolveRedirect(from)).toBe(to);
    expect(hasRoute(to), `${to} is not a page`).toBe(true);
    expect(redirectsTo(to), `${to} redirects again`).toBeUndefined();
  });

  it("no alias points at the retired address", () => {
    expect(read("src/lib/redirects.ts")).not.toMatch(
      /:\s*"\/curs-araba-copii"/,
    );
  });
});

describe("language pairs stay reciprocal", () => {
  it("the kids' course pages toggle both ways", () => {
    expect(languageCounterpart("/cursuri/copii", "en")).toBe(
      "/en/courses/children",
    );
    expect(languageCounterpart("/en/courses/children", "ro")).toBe(
      "/cursuri/copii",
    );
  });

  it("the retired address has no language twin of its own any more", () => {
    expect(languageCounterpart("/curs-araba-copii", "en")).toBeNull();
    expect(hreflangPairs().get("/curs-araba-copii")).toBeUndefined();
    expect(
      seoHead("/curs-araba-copii").links.filter(
        (l) => l["rel"] === "alternate",
      ),
    ).toHaveLength(0);
  });

  it("the survivor and its English twin name each other in hreflang", () => {
    for (const path of ["/cursuri/copii", "/en/courses/children"]) {
      const alts = seoHead(path)
        .links.filter((l) => l["rel"] === "alternate")
        .map((l) => `${l["hreflang"]} ${l["href"]}`);
      expect(alts).toEqual([
        `ro ${BASE}/cursuri/copii`,
        `en ${BASE}/en/courses/children`,
        `x-default ${BASE}/cursuri/copii`,
      ]);
    }
  });
});

describe("kids' ages and price are the same everywhere", () => {
  it("nothing says 6–10 any more", () => {
    const offenders: string[] = [];
    // src/ includes src/lib/seoHead.ts, which carries every page's head
    // (the retired scripts/seoPrerender.ts used to).
    const files = [
      ...sourceFiles(resolve(process.cwd(), "src")),
      resolve(process.cwd(), "public/llms.txt"),
    ];
    for (const file of files) {
      const src = readFileSync(file, "utf8");
      if (
        /6\s*[–-]\s*10 ani|\(6\s*[–-]\s*10\)|aged 6 to 10|ages 6\s*[–-]\s*10/.test(
          src,
        )
      )
        offenders.push(file);
    }
    expect(offenders).toEqual([]);
  });

  it("the kids' group is 700 lei a month in person, from the pricing module", () => {
    expect(PRICE.kidsMonthlyFizic).toBe(700);
    expect(read("src/pages/courses/CursCopii.tsx")).not.toMatch(
      /500 lei\/lun|\(4 lecții\)/,
    );
  });
});

describe("the Bucharest page states both group caps", () => {
  beforeAll(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(cleanup);

  it("max. 8 in person / max. 6 online, not just 'max. 8'", async () => {
    window.localStorage.setItem("site-language", "ro");
    renderRoute("/cursuri-araba-bucuresti");
    await screen.findByRole("heading", { level: 1 }, { timeout: 8000 });
    const body = document.body.textContent ?? "";
    expect(body).toContain("max. 8 cursanți fizic / max. 6 cursanți online");
    expect(body).not.toContain("grupe de max. 8.");
  });
});

/** The Course and FAQPage blocks the kids' page renders. */
function jsonLd(type: string) {
  return [...document.querySelectorAll('script[type="application/ld+json"]')]
    .map((el) => {
      try {
        return JSON.parse(el.textContent || "{}") as Record<string, unknown>;
      } catch {
        return {};
      }
    })
    .find((json) => json["@type"] === type);
}

describe("the merged /cursuri/copii page", () => {
  beforeAll(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(cleanup);

  it("carries the old page's teaching content and FAQ, in Romanian", async () => {
    window.localStorage.setItem("site-language", "ro");
    renderRoute("/cursuri/copii");
    await screen.findByRole("heading", { level: 1 }, { timeout: 8000 });
    for (const heading of [
      "De ce arabă de la 6–11 ani",
      "Ce facem la o lecție tipică",
      "Întrebări frecvente",
      "Preț și înscriere",
    ]) {
      expect(screen.getByRole("heading", { name: heading })).toBeTruthy();
    }
    expect(
      screen.getByRole("heading", {
        name: "Ce dialect învață copiii — libanez sau standard?",
      }),
    ).toBeTruthy();
    const body = document.body.textContent ?? "";
    expect(body).toContain(
      `prețul este ${formatLei(PRICE.kidsMonthlyFizic, "ro")} lei/lună`,
    );
    // Each section once: the merge must not repeat what the page had.
    expect(
      screen.getAllByRole("heading", { name: "Ce învață copilul tău" }),
    ).toHaveLength(1);
  });

  it("and in English at /en/courses/children", async () => {
    window.localStorage.setItem("site-language", "en");
    renderRoute("/en/courses/children");
    await screen.findByRole("heading", { level: 1 }, { timeout: 8000 });
    for (const heading of [
      "Why Arabic at ages 6–11",
      "What a typical lesson looks like",
      "Frequently asked questions",
      "Price and sign-up",
    ]) {
      expect(screen.getByRole("heading", { name: heading })).toBeTruthy();
    }
    expect(document.body.textContent).toContain(
      `the price is ${formatLei(PRICE.kidsMonthlyFizic, "en")} lei a month`,
    );
    expect(
      screen.getAllByRole("button", { name: "Join the waiting list" }).length,
    ).toBeGreaterThan(0);
  });

  it("offers a waiting list instead of clickable format cards", async () => {
    window.localStorage.setItem("site-language", "ro");
    renderRoute("/cursuri/copii");
    await screen.findByRole("heading", { level: 1 }, { timeout: 8000 });
    // The old cards were toggle buttons that read like a checkout.
    expect(document.querySelector("button[aria-pressed]")).toBeNull();
    const ctas = screen.getAllByRole("button", {
      name: "Înscrie-te pe lista de așteptare",
    });
    expect(ctas.length).toBeGreaterThanOrEqual(2);
    // No form until the visitor asks for it.
    expect(
      screen.queryByRole("button", { name: /Adaugă-mă pe listă/ }),
    ).toBeNull();
    fireEvent.click(ctas[0]!);
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByRole("button", { name: /Adaugă-mă pe listă/ }),
    ).toBeTruthy();
    // The format the parent waits for is still recorded, chosen in the dialog.
    const group = within(dialog).getByRole("radio", { name: /Grupă/ });
    const priv = within(dialog).getByRole("radio", { name: /Lecții private/ });
    expect(group.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(priv);
    expect(priv.getAttribute("aria-checked")).toBe("true");
    expect(
      within(dialog).getByText("Lecții private copii (6–11 ani)"),
    ).toBeTruthy();
  });

  it("marks the offers PreOrder (a waiting list), in person only, priced from the pricing module", async () => {
    window.localStorage.setItem("site-language", "ro");
    renderRoute("/cursuri/copii");
    await screen.findByRole("heading", { level: 1 }, { timeout: 8000 });
    const course = jsonLd("Course");
    expect(course, "no Course markup").toBeTruthy();
    const offers = course!["offers"] as Record<string, unknown>[];
    expect(offers.length).toBe(2);
    for (const offer of offers) {
      expect(offer["availability"]).toBe("https://schema.org/PreOrder");
      expect(offer["url"]).toBe(`${BASE}/cursuri/copii`);
    }
    expect(KIDS_COURSE_AVAILABILITY).toBe("https://schema.org/PreOrder");
    const group = offers[0]!["priceSpecification"] as Record<string, unknown>;
    expect(group["price"]).toBe(PRICE.kidsMonthlyFizic);
    expect(group["billingDuration"]).toBe("P1M");
    expect(offers[1]!["price"]).toBe(210);
    const modes = (
      course!["hasCourseInstance"] as Record<string, unknown>[]
    ).map((i) => i["courseMode"]);
    expect(modes).toEqual(["onsite"]);
    const faq = jsonLd("FAQPage");
    expect((faq?.["mainEntity"] as unknown[]).length).toBe(4);
  });

  it("the English page's offers point at the English URL", async () => {
    window.localStorage.setItem("site-language", "en");
    renderRoute("/en/courses/children");
    await screen.findByRole("heading", { level: 1 }, { timeout: 8000 });
    const offers = jsonLd("Course")!["offers"] as Record<string, unknown>[];
    expect(offers.map((o) => o["url"])).toEqual([
      `${BASE}/en/courses/children`,
      `${BASE}/en/courses/children`,
    ]);
  });
});
