import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { I18nProvider } from "@/lib/i18n";
import NativeScheduler from "@/components/NativeScheduler";
import { Calendar } from "@/components/ui/calendar";
import { useTrialRegistration } from "@/hooks/useTrialRegistration";

/**
 * The /trial calendar (QA, 28 Nov 2026, item 19):
 *  - the previous/next arrows sat at the far edges of the page on a computer;
 *  - the heading stayed "noiembrie" while a December day was chosen;
 *  - "Înainte să alegi ora" still showed once a time was chosen.
 */
const api = vi.hoisted(() => ({
  getUser: vi.fn(),
  invoke: vi.fn(),
  insert: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getUser: api.getUser,
      signOut: vi.fn(),
      signInWithOtp: vi.fn(),
      verifyOtp: vi.fn(),
    },
    functions: { invoke: api.invoke },
    from: () => ({ insert: api.insert }),
  },
}));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
  }),
}));
vi.mock("@/hooks/useSiteTexts", () => ({ useSiteTexts: () => [] }));
// The scheduler's links are LocalizedLink; no router is mounted here.
vi.mock("@/components/LocalizedLink", () => {
  const Link = ({
    to,
    children,
  }: {
    to: string;
    children: React.ReactNode;
  }) => <a href={to}>{children}</a>;
  return { Link, default: Link };
});

function Booking() {
  return (
    <NativeScheduler
      eventType="trial"
      ensureRegistration={useTrialRegistration()}
    />
  );
}

const pad = (n: number) => String(n).padStart(2, "0");
/** A slot at 11:00 UTC (13:00 in Bucharest) on a given calendar day. */
const slotOn = (y: number, m: number, d: number, hour = 11) =>
  `${y}-${pad(m + 1)}-${pad(d)}T${pad(hour)}:00:00.000Z`;
const monthName = (y: number, m: number) =>
  new Intl.DateTimeFormat("ro-RO", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m, 15)));

// One time late next month, many early the month after: the first free day
// is chosen for the visitor, and the scheduler points at the roomier day.
const now = new Date();
const a = { y: now.getFullYear(), m: now.getMonth() + 1 };
if (a.m > 11) Object.assign(a, { y: a.y + 1, m: a.m - 12 });
const b = { y: a.m === 11 ? a.y + 1 : a.y, m: (a.m + 1) % 12 };
const lonely = slotOn(a.y, a.m, 26);
const busy = Array.from({ length: 8 }, (_, i) => slotOn(b.y, b.m, 3, 7 + i));

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  api.getUser.mockResolvedValue({ data: { user: null } });
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          event_type: { name_ro: "Probă", name_en: "Trial", duration_min: 50 },
          slots: [lonely, ...busy],
          slots_by_date: {
            [lonely.slice(0, 10)]: [lonely],
            [busy[0]!.slice(0, 10)]: busy,
          },
        }),
      ),
    ),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the calendar's arrows", () => {
  it("sit either side of the month's name, inside the calendar", () => {
    const { container } = render(<Calendar mode="single" />);
    const nav = container.querySelector("nav")!;
    const months = nav.parentElement!;
    // The arrows are placed absolutely; the months box is what they measure
    // from, not whatever positioned box the page happens to have.
    expect(months.className).toMatch(/\brelative\b/);
    expect(nav.className).toMatch(/\babsolute\b/);
    for (const button of nav.querySelectorAll("button")) {
      expect(button.className).toMatch(/\babsolute\b/);
      expect(button.className).toMatch(/\btop-0\b/);
    }
  });
});

describe("the month the calendar shows", () => {
  it("follows the chosen day into the next month", async () => {
    render(
      <I18nProvider initialLang="ro">
        <Booking />
      </I18nProvider>,
    );
    // Opens on the first free day's month…
    await waitFor(() =>
      expect(screen.getByRole("grid")).toHaveAccessibleName(
        new RegExp(monthName(a.y, a.m), "i"),
      ),
    );
    // …and choosing a day of the following month turns the page with it.
    fireEvent.click(screen.getByRole("button", { name: /Puține intervale/ }));
    await waitFor(() =>
      expect(screen.getByRole("grid")).toHaveAccessibleName(
        new RegExp(monthName(b.y, b.m), "i"),
      ),
    );
    expect(
      screen.getByText(new RegExp(`^${monthName(b.y, b.m)}$`, "i")),
    ).toBeInTheDocument();
  });
});

describe("the rules above the form", () => {
  it("say 'before you pick a time' only until a time is picked", async () => {
    render(
      <I18nProvider initialLang="ro">
        <Booking />
      </I18nProvider>,
    );
    expect(
      await screen.findByText("Înainte să alegi ora:"),
    ).toBeInTheDocument();
    const time = new Intl.DateTimeFormat("ro-RO", {
      timeZone: "Europe/Bucharest",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(lonely));
    fireEvent.click(screen.getByRole("button", { name: new RegExp(time) }));
    expect(await screen.findByText("Înainte să confirmi:")).toBeInTheDocument();
    expect(screen.queryByText("Înainte să alegi ora:")).not.toBeInTheDocument();
  });

  it("does the same in English", async () => {
    render(
      <I18nProvider initialLang="en">
        <Booking />
      </I18nProvider>,
    );
    expect(
      await screen.findByText("Before you pick a time:"),
    ).toBeInTheDocument();
    const time = new Intl.DateTimeFormat("ro-RO", {
      timeZone: "Europe/Bucharest",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(lonely));
    fireEvent.click(screen.getByRole("button", { name: new RegExp(time) }));
    expect(await screen.findByText("Before you confirm:")).toBeInTheDocument();
  });
});
