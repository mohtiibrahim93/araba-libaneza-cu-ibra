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
import { useTrialRegistration } from "@/hooks/useTrialRegistration";
import {
  bookingFieldErrors,
  bookingMissing,
  serverFieldError,
} from "@/lib/bookingFields";

/**
 * /trial's booking form (QA, 28 Nov 2026; owner, 30 Nov 2026): a mistyped
 * email only ever produced "Rezervarea a eșuat. Încearcă din nou.", and the
 * disabled button gave no hint of what was missing. Now each field says what
 * is wrong under it, in the page's language, the browser's own validation
 * bubbles are off, and a disabled button says what it is waiting for.
 */
const api = vi.hoisted(() => ({
  getUser: vi.fn(),
  signOut: vi.fn(),
  signInWithOtp: vi.fn(),
  verifyOtp: vi.fn(),
  invoke: vi.fn(),
  insert: vi.fn(),
  ensure: vi.fn(),
  toastError: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: api,
    functions: {
      // The trial row comes from the trial-registration edge function; every
      // other call (booking-create) goes to api.invoke.
      invoke: (name: string, opts: unknown) =>
        name === "trial-registration"
          ? api.ensure(opts)
          : api.invoke(name, opts),
    },
    from: () => ({ insert: api.insert }),
  },
}));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { error: api.toastError, success: vi.fn() }),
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

function Booking({ eventType }: { eventType: "trial" | "verificare-nivel" }) {
  return (
    <NativeScheduler
      eventType={eventType}
      ensureRegistration={useTrialRegistration()}
    />
  );
}

let slotLabel: string;

async function openForm(
  lang: "ro" | "en",
  eventType: "trial" | "verificare-nivel" = "trial",
) {
  render(
    <I18nProvider initialLang={lang}>
      <Booking eventType={eventType} />
    </I18nProvider>,
  );
  fireEvent.click(
    await screen.findByRole("button", { name: new RegExp(slotLabel) }),
  );
}

const L = {
  ro: {
    name: "Nume complet",
    phone: "Telefon",
    confirm: "Confirmă programarea",
  },
  en: { name: "Full name", phone: "Phone", confirm: "Confirm booking" },
};

function fill(
  lang: "ro" | "en",
  v: { name?: string; email?: string; phone?: string },
) {
  if (v.name !== undefined)
    fireEvent.change(screen.getByPlaceholderText(L[lang].name), {
      target: { value: v.name },
    });
  if (v.email !== undefined)
    fireEvent.change(screen.getByPlaceholderText("email@…"), {
      target: { value: v.email },
    });
  if (v.phone !== undefined)
    fireEvent.change(screen.getByPlaceholderText(L[lang].phone), {
      target: { value: v.phone },
    });
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  api.getUser.mockResolvedValue({ data: { user: null } });
  api.insert.mockResolvedValue({ error: null });
  api.ensure.mockResolvedValue({
    data: { id: crypto.randomUUID() },
    error: null,
  });
  api.signInWithOtp.mockResolvedValue({ error: null });
  const start = new Date();
  start.setUTCDate(start.getUTCDate() + 2);
  start.setUTCHours(11, 0, 0, 0);
  const slot = start.toISOString();
  slotLabel = new Intl.DateTimeFormat("ro-RO", {
    timeZone: "Europe/Bucharest",
    hour: "2-digit",
    minute: "2-digit",
  }).format(start);
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          event_type: { name_ro: "Probă", name_en: "Trial", duration_min: 50 },
          slots: [slot],
          slots_by_date: { [slot.slice(0, 10)]: [slot] },
        }),
      ),
    ),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the /trial booking form", () => {
  it("checks the fields itself, not with the browser's bubbles", async () => {
    await openForm("ro");
    const form = screen
      .getByRole("button", { name: L.ro.confirm })
      .closest("form");
    expect(form).not.toBeNull();
    expect(form).toHaveAttribute("novalidate");
  });

  it("says under the email field what is wrong with it (Romanian)", async () => {
    await openForm("ro");
    fill("ro", {
      name: "Test Visitor",
      email: "nume@gmail",
      phone: "+40722123456",
    });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: L.ro.confirm }));

    const email = screen.getByPlaceholderText("email@…");
    expect(email).toHaveAttribute("aria-invalid", "true");
    const error = document.getElementById(
      email.getAttribute("aria-describedby")!,
    );
    expect(error).toHaveTextContent("Emailul nu pare corect");
    expect(email).toHaveFocus();
    // Nothing was written, and no general failure was shown.
    expect(api.insert).not.toHaveBeenCalled();
    expect(api.toastError).not.toHaveBeenCalled();
    expect(screen.queryByText(/Rezervarea a eșuat/)).not.toBeInTheDocument();

    // Fixing it clears the message.
    fireEvent.change(email, { target: { value: "nume@gmail.com" } });
    expect(email).not.toHaveAttribute("aria-invalid");
  });

  it("speaks English on the English page, field by field", async () => {
    await openForm("en");
    fill("en", { name: "123", email: "someone@", phone: "722" });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: L.en.confirm }));
    expect(
      await screen.findByText("Write your name with letters."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/That email does not look right/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/That number does not look right/),
    ).toBeInTheDocument();
    expect(api.insert).not.toHaveBeenCalled();
  });

  it("a disabled button says what is still missing", async () => {
    await openForm("ro");
    const button = screen.getByRole("button", { name: L.ro.confirm });
    expect(button).toBeDisabled();
    const hint = document.getElementById(
      button.getAttribute("aria-describedby")!,
    );
    expect(hint).toHaveTextContent(
      "Completează numele · Completează emailul · Completează telefonul · Bifează acordul de confidențialitate",
    );
    fill("ro", { name: "Test Visitor", email: "visitor@example.test" });
    expect(hint).toHaveTextContent(
      "Completează telefonul · Bifează acordul de confidențialitate",
    );
    fireEvent.click(screen.getByRole("checkbox"));
    expect(button).toBeEnabled();
    expect(
      screen.queryByText(/Bifează acordul de confidențialitate/),
    ).not.toBeInTheDocument();
  });

  it("goes on to the email code when everything is right", async () => {
    await openForm("ro");
    fill("ro", {
      name: "Test Visitor",
      email: "visitor@example.test",
      phone: "+40722123456",
    });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: L.ro.confirm }));
    expect(await screen.findByLabelText("Codul din email")).toBeInTheDocument();
    expect(api.ensure).toHaveBeenCalledTimes(1);
  });
});

const VERIFIED = {
  data: {
    user: {
      email_confirmed_at: "2026-12-15T00:00:00Z",
      is_anonymous: false,
      email: "visitor@example.test",
    },
  },
};

describe("a refusal from the server", () => {
  async function submitAndRefuse(error: string, code?: string) {
    api.invoke.mockResolvedValue({
      data: null,
      error: {
        context: new Response(JSON.stringify({ error, code }), {
          status: 400,
        }),
      },
    });
    // The level check books straight through booking-create once the email
    // is confirmed (here: already, by a live session).
    api.getUser.mockResolvedValue(VERIFIED);
    await openForm("ro", "verificare-nivel");
    fill("ro", {
      name: "Test Visitor",
      email: "visitor@example.test",
      phone: "+40722123456",
    });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: L.ro.confirm }));
    await waitFor(() => expect(api.invoke).toHaveBeenCalled());
  }

  it("about one field goes under that field", async () => {
    await submitAndRefuse("invalid email");
    const email = screen.getByPlaceholderText("email@…");
    await waitFor(() => expect(email).toHaveAttribute("aria-invalid", "true"));
    expect(screen.getByText(/Emailul nu pare corect/)).toBeInTheDocument();
    expect(api.toastError).not.toHaveBeenCalled();
  });

  it("about anything else stays a general message", async () => {
    await submitAndRefuse("Internal server error");
    await waitFor(() => expect(api.toastError).toHaveBeenCalled());
    // The visitor's own language, never the server's text.
    expect(api.toastError).toHaveBeenCalledWith(
      expect.not.stringContaining("Internal server error"),
    );
    expect(screen.getByPlaceholderText("email@…")).not.toHaveAttribute(
      "aria-invalid",
    );
  });

  it("is told by its code, in the page's language", async () => {
    await submitAndRefuse("slot not offered", "slot_not_offered");
    await waitFor(() =>
      expect(api.toastError).toHaveBeenCalledWith(
        "Ora aleasă nu mai este disponibilă. Alege altă oră.",
      ),
    );
    expect(api.toastError).toHaveBeenCalledTimes(1);
  });
});

describe("the level check", () => {
  it("asks for the email code first, then books it (no 403 for a new visitor)", async () => {
    api.invoke.mockResolvedValue({
      data: {
        ok: true,
        booking_id: "b1",
        manage_token: "token-token-token-token",
        start_at: new Date().toISOString(),
      },
      error: null,
    });
    api.verifyOtp.mockResolvedValue({ error: null });
    await openForm("ro", "verificare-nivel");
    fill("ro", {
      name: "Test Visitor",
      email: "visitor@example.test",
      phone: "+40722123456",
    });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: L.ro.confirm }));
    const input = await screen.findByLabelText("Codul din email");
    expect(api.signInWithOtp).toHaveBeenCalledTimes(1);
    expect(api.invoke).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "12345678" } });
    fireEvent.click(
      screen.getByRole("button", { name: /Confirmă și continuă/ }),
    );
    await waitFor(() =>
      expect(api.invoke).toHaveBeenCalledWith(
        "booking-create",
        expect.objectContaining({
          body: expect.objectContaining({ event_type: "verificare-nivel" }),
        }),
      ),
    );
    expect(api.invoke).not.toHaveBeenCalledWith(
      "create-checkout-session",
      expect.anything(),
    );
  });
});

describe("a failed registration", () => {
  it("shows one message, and 'try again later' for too many attempts", async () => {
    api.ensure.mockResolvedValue({
      data: null,
      error: { context: new Response("{}", { status: 429 }) },
    });
    await openForm("en");
    fill("en", {
      name: "Test Visitor",
      email: "visitor@example.test",
      phone: "+40722123456",
    });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: L.en.confirm }));
    await waitFor(() => expect(api.toastError).toHaveBeenCalled());
    expect(api.toastError).toHaveBeenCalledTimes(1);
    expect(api.toastError).toHaveBeenCalledWith(
      "Too many attempts in a short time. Please try again later.",
    );
  });
});

describe("the rules behind the messages", () => {
  it("are the database's: a letter in the name, a full address, a phone with its code", () => {
    expect(
      bookingFieldErrors(
        { name: "Ana", email: "ana@example.test", phone: "+40722123456" },
        "ro",
      ),
    ).toEqual({});
    expect(
      Object.keys(bookingFieldErrors({ name: "", email: "", phone: "" }, "ro")),
    ).toEqual(["name", "email", "phone"]);
    expect(
      bookingFieldErrors(
        { name: "Ana", email: "noreply@example.test", phone: "+40722123456" },
        "en",
      ).email,
    ).toBe("Use an address you read: the confirmation is sent there.");
  });

  it("hint and server messages exist in both languages", () => {
    for (const lang of ["ro", "en"] as const) {
      expect(
        bookingMissing(
          { name: "", email: "", phone: "", consent: false },
          lang,
        ),
      ).toHaveLength(4);
      expect(
        serverFieldError("invalid student_phone", lang)?.phone,
      ).toBeTruthy();
      expect(serverFieldError("invalid student_name", lang)?.name).toBeTruthy();
      expect(serverFieldError("slot just taken", lang)).toBeNull();
    }
    expect(
      bookingMissing({ name: "", email: "", phone: "", consent: false }, "en"),
    ).toEqual([
      "Fill in your name",
      "Fill in your email",
      "Fill in your phone number",
      "Tick the privacy consent",
    ]);
  });
});
