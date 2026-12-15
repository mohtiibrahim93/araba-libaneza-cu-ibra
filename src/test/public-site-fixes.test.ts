import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { homePathFor, isHomePath } from "@/lib/homePath";
import { resolveRedirect } from "@/lib/redirects";
import { languageCounterpart } from "@/lib/languageRoutes";
import { COPY, MAX_SENT, MAX_STORED } from "@/components/ask/copy";
import { redirectsTo } from "./helpers/routes";
import {
  clientIp,
  escapeIlike,
  rateLimitClosed,
  sha256Hex,
} from "../../supabase/functions/_shared/public-route-guards";
import { verifyRecaptchaToken } from "../../supabase/functions/_shared/recaptcha-verify";
import { confirmedAuthUser } from "../../supabase/functions/_shared/verified-registration-owner";

/** Audit package D (15 Dec 2026): public site, forms and API routes. */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

describe("D1-D2: in-page links land on the reader's own homepage", () => {
  it("goes to /en for English readers and / for Romanian", () => {
    expect(homePathFor("en")).toBe("/en");
    expect(homePathFor("ro")).toBe("/");
  });

  it("treats both homepages as home, with or without a trailing slash", () => {
    for (const p of ["/", "/en", "/en/"]) expect(isHomePath(p)).toBe(true);
    for (const p of ["/preturi", "/en/prices", "/english"])
      expect(isHomePath(p)).toBe(false);
  });

  it("builds the link from the language home, not a hardcoded /", () => {
    const src = read("src/components/AnchorLink.tsx");
    expect(src).toContain("const href = home + hash;");
    expect(src).toContain("navigate({ href })");
    expect(src).not.toMatch(
      /navigate\(\{ href: "\/" \+ hash \}\)|navigate\("\/" \+ hash\)/,
    );
  });

  it("the footer points at a section that exists (#why, not #about)", () => {
    const footer = read("src/components/Footer.tsx");
    expect(footer).toContain('to="#why"');
    expect(footer).not.toContain("#about");
    expect(read("src/components/WhySection.tsx")).toContain('id="why"');
  });
});

describe("D3: the about aliases go to the about pages", () => {
  it("redirects /despre, /about and /en/about to real routes", () => {
    expect(resolveRedirect("/despre")).toBe("/despre-noi");
    expect(resolveRedirect("/about")).toBe("/despre-noi");
    expect(resolveRedirect("/en/about")).toBe("/en/about-us");
    expect(read("src/lib/redirects.ts")).not.toContain('"/#about"');
  });
});

describe("D4/D6: reCAPTCHA is verified on the server, by one helper", () => {
  const ok = (body: unknown) =>
    vi.fn(async () => new Response(JSON.stringify(body))) as never;

  it("fails closed", async () => {
    expect(
      await verifyRecaptchaToken({
        secret: undefined,
        token: "t",
        minScore: 0.5,
      }),
    ).toMatchObject({ ok: false, status: 503 });
    expect(
      await verifyRecaptchaToken({ secret: "s", token: null, minScore: 0.5 }),
    ).toMatchObject({ ok: false, status: 403 });
    expect(
      await verifyRecaptchaToken({
        secret: "s",
        token: "t",
        minScore: 0.5,
        fetchImpl: ok({ success: true, score: 0.4 }),
      }),
    ).toMatchObject({ ok: false, status: 403 });
    expect(
      await verifyRecaptchaToken({
        secret: "s",
        token: "t",
        minScore: 0.5,
        fetchImpl: vi.fn(async () => {
          throw new Error("down");
        }) as never,
      }),
    ).toMatchObject({ ok: false, status: 403 });
    expect(
      await verifyRecaptchaToken({
        secret: "s",
        token: "t",
        minScore: 0.5,
        fetchImpl: ok({ success: true, score: 0.9 }),
      }),
    ).toMatchObject({ ok: true });
  });

  it("both the chat and the contact route use it", () => {
    for (const f of [
      "src/routes/api/chat.ts",
      "src/routes/api/public/contact.ts",
    ]) {
      const src = read(f);
      expect(src).toContain("verifyRecaptchaToken(");
      expect(src).not.toContain("siteverify");
    }
  });
});

describe("D5: private bookings link", () => {
  const src = read("src/routes/api/public/bookings-access.ts");

  it("prefers a dedicated secret, falling back to the gateway key", () => {
    expect(src).toContain(
      'process.env["BOOKINGS_ACCESS_SECRET"] || process.env["LOVABLE_API_KEY"]',
    );
    expect(src.match(/process\.env\["LOVABLE_API_KEY"\]/g)?.length).toBe(1);
  });

  it("matches enrolments on the stored registration email only", () => {
    expect(src).not.toContain("contact_email.ilike");
    expect(src).toContain('.ilike("email", emailFilter)');
  });

  describe("GET", () => {
    const state = { rateOk: true };
    beforeEach(() => {
      state.rateOk = true;
      vi.stubEnv("BOOKINGS_ACCESS_SECRET", "s".repeat(32));
      vi.doMock("@/integrations/supabase/client.server", () => ({
        supabaseAdmin: {
          rpc: async () => ({ data: state.rateOk, error: null }),
        },
      }));
    });
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.doUnmock("@/integrations/supabase/client.server");
    });
    const get = async (query: string) => {
      const { Route } = await import("@/routes/api/public/bookings-access");
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const handlers = (Route as any).options.server.handlers;
      return handlers.GET({
        request: new Request(
          `https://example.test/api/public/bookings-access${query}`,
        ),
      }) as Promise<Response>;
    };

    it("is never cached and refuses a bad link", async () => {
      const res = await get(`?token=${"x".repeat(60)}`);
      expect(res.status).toBe(401);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect((await get("")).headers.get("cache-control")).toBe("no-store");
    });

    it("is rate limited", async () => {
      state.rateOk = false;
      const res = await get(`?token=${"x".repeat(60)}`);
      expect(res.status).toBe(429);
      expect(res.headers.get("cache-control")).toBe("no-store");
    });
  });

  it("the page drops ?token from the address after reading it", () => {
    const page = read("src/pages/MyBookings.tsx");
    expect(page).toContain("search: ({ token: _drop, ...rest }) => rest");
    expect(page).toContain("replace: true");
    expect(page).toContain("const [token, setToken] = useState(urlToken);");
  });
});

describe("D6: the chat transcript limit", () => {
  it("the browser sends fewer turns than the server keeps", () => {
    expect(MAX_SENT).toBe(MAX_STORED - 1);
    const chat = read("src/components/ask/AskChat.tsx");
    expect(chat).toContain("messages.slice(-MAX_SENT)");
    expect(chat).toContain("setBlocked(response.status === 403)");
    expect(COPY.ro.blocked).toBeTruthy();
    expect(COPY.en.blocked).toBeTruthy();
  });

  it("the server truncates, caps parts and characters, and echoes only sanitized turns", () => {
    const src = read("src/routes/api/chat.ts");
    expect(src).not.toContain("Conversation too long");
    expect(src).toContain("messages.slice(-MAX_STORED)");
    expect(src).toContain(".slice(0, MAX_PARTS_PER_MESSAGE)");
    expect(src).toContain("MAX_TOTAL_CHARS");
    expect(src).toContain("originalMessages: sanitizedMessages");
    expect(src).not.toContain("originalMessages: messages");
  });

  it("a long transcript is not refused as too long", async () => {
    vi.stubEnv("RECAPTCHA_SECRET_KEY", "");
    const { Route } = await import("@/routes/api/chat");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const handlers = (Route as any).options.server.handlers;
    const messages = Array.from({ length: 60 }, (_, i) => ({
      id: String(i),
      role: "user",
      parts: [{ type: "text", text: "salut" }],
    }));
    const res: Response = await handlers.POST({
      request: new Request("https://example.test/api/chat", {
        method: "POST",
        body: JSON.stringify({ messages }),
      }),
    });
    // Reaches the bot check (no secret here) instead of a 400.
    expect(res.status).toBe(503);
    vi.unstubAllEnvs();
  });
});

describe("D8: the trial-confirmed pages are twins", () => {
  it("pairs them both ways", () => {
    expect(languageCounterpart("/proba-confirmata", "en")).toBe(
      "/en/trial-confirmed",
    );
    expect(languageCounterpart("/en/trial-confirmed", "ro")).toBe(
      "/proba-confirmata",
    );
  });
});

describe("D9: one copy of the route guards", () => {
  it("reads the client IP, hashes and escapes", async () => {
    expect(
      clientIp(new Headers({ "x-forwarded-for": "1.1.1.1, 2.2.2.2" })),
    ).toBe("1.1.1.1");
    expect(
      clientIp(
        new Headers({ "cf-connecting-ip": "3.3.3.3", "x-forwarded-for": "1" }),
      ),
    ).toBe("3.3.3.3");
    expect(clientIp(new Headers())).toBe("unknown");
    expect(await sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    expect(escapeIlike("a_b%c\\")).toBe("a\\_b\\%c\\\\");
  });

  it("the rate limit fails closed", async () => {
    const rule = [{ bucket: "b", max: 1, windowSeconds: 60 }];
    const db = (data: unknown, error: unknown = null) => ({
      rpc: async () => ({ data, error }),
    });
    expect(await rateLimitClosed(db(true), rule, "t")).toBe("ok");
    expect(await rateLimitClosed(db(false), rule, "t")).toBe("limited");
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await rateLimitClosed(db(null, { message: "x" }), rule, "t")).toBe(
      "unavailable",
    );
    expect(
      await rateLimitClosed(
        {
          rpc: () => {
            throw new Error("down");
          },
        },
        rule,
        "t",
      ),
    ).toBe("unavailable");
    err.mockRestore();
  });

  it("confirms only a confirmed, non-anonymous Auth user", async () => {
    const auth = (user: unknown, error: unknown = null) => ({
      getUser: async () => ({ data: { user }, error }) as never,
    });
    expect(
      await confirmedAuthUser(
        "t",
        auth({ id: "u", email: " A@x.test ", email_confirmed_at: "now" }),
      ),
    ).toEqual({ id: "u", email: "a@x.test" });
    expect(
      await confirmedAuthUser("t", auth({ id: "u", email: "a@x.test" })),
    ).toBeNull();
    expect(
      await confirmedAuthUser(
        "t",
        auth({
          id: "u",
          email: "a@x.test",
          email_confirmed_at: "now",
          is_anonymous: true,
        }),
      ),
    ).toBeNull();
    expect(await confirmedAuthUser(null, auth(null))).toBeNull();
  });

  it("no API route keeps its own copy", () => {
    for (const f of [
      "src/routes/api/chat.ts",
      "src/routes/api/public/contact.ts",
      "src/routes/api/public/bookings-access.ts",
      "src/routes/api/public/my-account.ts",
      "src/routes/api/public/early-start.ts",
    ]) {
      const src = read(f);
      expect(src, f).not.toContain('headers.get("x-forwarded-for")');
      expect(src, f).not.toMatch(/function (digest|escapeIlike)\(/);
      expect(src, f).not.toContain("auth.getUser(");
      expect(src, f).not.toMatch(/rpc\("check_and_record_rate_limit"/);
    }
  });
});

describe("D10: /auth is retired", () => {
  it("301s to the student account page", () => {
    expect(redirectsTo("/auth")).toBe("/contul-meu");
    expect(read("src/routes/auth.tsx")).toContain("statusCode: 301");
  });
});
