// @vitest-environment jsdom
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderRoute } from "./helpers/appRouter";
import { translations } from "@/lib/i18n";

/**
 * Two events from the owner's plan (Dec 2026), sent with the site's own
 * tracking helper:
 *
 *   waitlist_signup  a NotifyMeForm request reached the database, next to the
 *                    generate_lead it already sends; course, level and format
 *                    only — never the name, email or phone
 *   quiz_complete    the track finder showed its recommendation, once per
 *                    completion, with the recommended track id
 */
const insert = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", async (orig) => {
  const real = (await orig()) as { supabase: Record<string, unknown> };
  return {
    ...real,
    supabase: new Proxy(real.supabase, {
      get(target, key) {
        if (key === "from")
          return (table: string) =>
            table === "course_requests"
              ? { insert }
              : (target["from"] as (t: string) => unknown).call(target, table);
        return target[key as string];
      },
    }),
  };
});

const {
  trackQuizComplete,
  trackWaitlistSignup,
  waitlistCourseType,
  waitlistEventParams,
  initContactClickTracking,
} = await import("@/lib/tracking");
const NotifyMeForm = (await import("@/components/NotifyMeForm")).default;
const { I18nProvider } = await import("@/lib/i18n");

/** The providers the form needs outside the app shell. */
const inRomanian = (ui: ReactNode) => (
  <QueryClientProvider
    client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
  >
    <I18nProvider initialLang="ro">{ui}</I18nProvider>
  </QueryClientProvider>
);

const calls: unknown[][] = [];
const events = (name: string) =>
  calls.filter((c) => c[0] === "event" && c[1] === name);

beforeAll(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
beforeEach(() => {
  calls.length = 0;
  (window as unknown as { gtag: unknown }).gtag = (...a: unknown[]) =>
    calls.push(a);
  localStorage.clear();
  insert.mockReset();
  insert.mockResolvedValue({ error: null });
});
afterEach(cleanup);

describe("waitlist_signup", () => {
  it("names the course, lesson type, level and format", () => {
    expect(waitlistCourseType("kids_group")).toBe("kids");
    expect(waitlistCourseType("Grupă copii (6–11 ani)")).toBe("kids");
    expect(waitlistCourseType("Grupă adolescenți 12–17")).toBe("teens");
    expect(waitlistCourseType("Grupă A2")).toBe("group");
    expect(
      waitlistEventParams({
        context: "Lecții private copii (6–11 ani)",
        format: "fizic",
      }),
    ).toEqual({
      course_type: "kids",
      lesson_type: "private",
      waitlist_kind: "not_started",
      context: "Lecții private copii (6–11 ani)",
      format: "fizic",
    });
    expect(
      waitlistEventParams({
        context: "Listă de așteptare: A1 online, în engleză, start 2027-01-09",
        level: "a1",
        format: "online",
        cohortId: "c-1",
      }),
    ).toMatchObject({
      course_type: "group",
      level: "A1",
      format: "online",
      waitlist_kind: "full_group",
    });
  });

  it("is sent through gtag like every other event", () => {
    trackWaitlistSignup({ context: "Grupă B1", level: "B1" });
    expect(events("waitlist_signup")).toHaveLength(1);
    expect(events("waitlist_signup")[0]![2]).toMatchObject({
      course_type: "group",
      level: "B1",
    });
  });

  it("NotifyMeForm sends it after the insert, next to generate_lead, with no personal data", async () => {
    render(inRomanian(<NotifyMeForm context="Grupă copii (6–11 ani)" />));
    fireEvent.change(screen.getByLabelText(/Nume/), {
      target: { value: "Test Parent" },
    });
    fireEvent.change(screen.getByLabelText(/Telefon/), {
      target: { value: "0712345678" },
    });
    fireEvent.change(screen.getByLabelText(/Email/), {
      target: { value: "parent@example.test" },
    });
    fireEvent.change(screen.getByLabelText("Format preferat"), {
      target: { value: "fizic" },
    });
    fireEvent.click(screen.getByRole("checkbox"));
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: /Adaugă-mă pe listă/ }),
      );
    });
    expect(insert).toHaveBeenCalledOnce();
    expect(events("generate_lead")).toHaveLength(1);
    const sent = events("waitlist_signup");
    expect(sent).toHaveLength(1);
    expect(sent[0]![2]).toMatchObject({
      course_type: "kids",
      lesson_type: "group",
      format: "fizic",
    });
    expect(JSON.stringify(sent)).not.toMatch(
      /Test Parent|example\.test|712345678/,
    );
  });

  it("is not sent when the insert fails", async () => {
    insert.mockResolvedValue({ error: new Error("rls") });
    render(inRomanian(<NotifyMeForm context="Grupă A2" level="A2" />));
    fireEvent.change(screen.getByLabelText(/Nume/), {
      target: { value: "Test Parent" },
    });
    fireEvent.change(screen.getByLabelText(/Telefon/), {
      target: { value: "0712345678" },
    });
    fireEvent.click(screen.getByRole("checkbox"));
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: /Adaugă-mă pe listă/ }),
      );
    });
    // The insert was tried, so the silence below is the rule, not a form that
    // never submitted.
    expect(insert).toHaveBeenCalledOnce();
    expect(events("waitlist_signup")).toHaveLength(0);
  });
});

describe("quiz_complete", () => {
  it("carries the recommended track id, and the level for a group", () => {
    trackQuizComplete("kids");
    trackQuizComplete("group", "B1");
    trackQuizComplete("private", "B1");
    expect(events("quiz_complete").map((c) => c[2])).toEqual([
      { track_id: "kids" },
      { track_id: "group", level: "B1" },
      { track_id: "private" },
    ]);
  });

  it("fires once per completion on /quiz", async () => {
    const t = translations.ro;
    window.localStorage.setItem("site-language", "ro");
    renderRoute("/quiz");
    await screen.findByRole("heading", { name: t.quizQ1 }, { timeout: 8000 });

    // For my child -> straight to the kids' recommendation.
    fireEvent.click(screen.getByText(t.quizQ1OptKids));
    await screen.findByText(t.quizResultKidsTitle);
    expect(events("quiz_complete").map((c) => c[2])).toEqual([
      { track_id: "kids" },
    ]);

    // Looking at the comparison and coming back is the same completion.
    fireEvent.click(screen.getByText(t.quizCompareAll));
    await act(async () => {});
    expect(events("quiz_complete")).toHaveLength(1);

    calls.length = 0;
    cleanup();
    renderRoute("/quiz");
    await screen.findByRole("heading", { name: t.quizQ1 }, { timeout: 8000 });
    fireEvent.click(screen.getByText(t.quizQ1OptSelf));
    fireEvent.click(screen.getByText(t.quizQ2OptGroup));
    fireEvent.click(screen.getByText(t.quizQ3OptA2));
    await screen.findByText(t.quizResultGroupTitle.replace("{level}", "A2"));
    expect(events("quiz_complete").map((c) => c[2])).toEqual([
      { track_id: "group", level: "A2" },
    ]);
    // Restarting and finishing again is a second completion.
    fireEvent.click(screen.getByText(t.quizRestart));
    fireEvent.click(screen.getByText(t.quizQ1OptSelf));
    fireEvent.click(screen.getByText(t.quizQ2OptPrivate));
    await screen.findByText(t.quizResultPrivateTitle);
    expect(events("quiz_complete").map((c) => c[2])).toEqual([
      { track_id: "group", level: "A2" },
      { track_id: "private" },
    ]);
  });
});

describe("contact clicks in the admin are not visitor conversions", () => {
  it("a wa.me link counts on the site, not on /admin", () => {
    initContactClickTracking();
    const a = document.createElement("a");
    a.href = "https://wa.me/40712345678?text=Salut";
    a.textContent = "WhatsApp";
    a.addEventListener("click", (e) => e.preventDefault());
    document.body.appendChild(a);

    window.history.pushState({}, "", "/admin");
    a.click();
    expect(events("whatsapp_click")).toHaveLength(0);

    window.history.pushState({}, "", "/contact");
    a.click();
    expect(events("whatsapp_click")).toHaveLength(1);
    a.remove();
    window.history.pushState({}, "", "/");
  });
});
