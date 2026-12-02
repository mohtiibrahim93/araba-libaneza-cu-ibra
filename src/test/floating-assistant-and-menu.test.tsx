import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { I18nProvider } from "@/lib/i18n";
import AskAssistant from "@/components/AskAssistant";
import WhatsAppButton from "@/components/WhatsAppButton";
import { coversContent, isTyping } from "@/lib/floatingSpot";
import { code } from "./helpers/sourceText";

vi.mock("@/hooks/useSiteTexts", () => ({ useSiteTexts: () => [] }));

/**
 * QA, 28 Nov 2026 (items 17 and 18) and the owner's answer, 30 Nov 2026.
 *
 * 17. At 390 px the open phone menu's last link, "Contact", sat under the
 *     homepage's sticky "Înscrie-te rapid" bar.
 * 18. The floating "Întreabă despre cursuri" button covered the /trial time
 *     slots and the prices on a phone, and a running group's next lesson on a
 *     computer. "Move it to the right and make it not obstruct writing."
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("the open phone menu clears the sticky sign-up bar", () => {
  it("pads the menu by the bar's height while the bar shows", () => {
    const css = code(read("src/styles.css"));
    expect(css).toContain(
      code(`body[data-mobile-cta] #mobile-navigation {
        padding-bottom: calc(6rem + env(safe-area-inset-bottom, 0px));`),
    );
  });

  it("sizes the menu to the visible screen, not the one behind the toolbar", () => {
    const nav = read("src/components/Navbar.tsx");
    expect(nav).toContain("max-h-[calc(100dvh-8rem)]");
    expect(nav).not.toContain("max-h-[calc(100vh-8rem)]");
  });
});

describe("where the assistant button may sit", () => {
  it("knows when the visitor is writing", () => {
    const make = (html: string) => {
      const box = document.createElement("div");
      box.innerHTML = html;
      return box.firstElementChild!;
    };
    expect(isTyping(make('<input type="text">'))).toBe(true);
    expect(isTyping(make("<input>"))).toBe(true);
    expect(isTyping(make('<input type="email">'))).toBe(true);
    expect(isTyping(make("<textarea></textarea>"))).toBe(true);
    expect(isTyping(make('<div contenteditable="true"></div>'))).toBe(true);
    expect(isTyping(make('<input type="checkbox">'))).toBe(false);
    expect(isTyping(make("<button>Ok</button>"))).toBe(false);
    expect(isTyping(null)).toBe(false);
  });

  it("treats a link, a button or a field under it as covered, an empty card as free", () => {
    const self = document.createElement("button");
    const card = document.createElement("div");
    const slot = document.createElement("button");
    const box = { left: 0, top: 0, right: 48, bottom: 48 };
    const docWith = (under: Element) =>
      ({
        elementsFromPoint: () => [self, under, document.body],
        createRange: () => document.createRange(),
        documentElement: document.documentElement,
        body: document.body,
      }) as unknown as Document;
    expect(coversContent(box, self, docWith(slot))).toBe(true);
    expect(coversContent(box, self, docWith(card))).toBe(false);
    // Only itself and the page: nothing to cover.
    expect(coversContent(box, self, docWith(document.body))).toBe(false);
  });

  it("stays put where there is no layout to measure", () => {
    const self = document.createElement("button");
    const noLayout = {} as unknown as Document;
    expect(
      coversContent({ left: 0, top: 0, right: 48, bottom: 48 }, self, noLayout),
    ).toBe(false);
  });
});

describe("the assistant button", () => {
  const renderWithField = () =>
    render(
      <I18nProvider initialLang="ro">
        <input aria-label="Mesajul tău" />
        <AskAssistant />
      </I18nProvider>,
    );

  it("sits on the right, not the left", () => {
    renderWithField();
    const button = screen.getByRole("button", {
      name: "Întreabă despre cursuri",
    });
    expect(button.className).toMatch(/\bright-4\b/);
    expect(button.className).not.toMatch(/\bleft-5\b/);
    const src = read("src/components/AskAssistant.tsx");
    expect(src).toContain("sm:right-5");
    expect(src).not.toContain("sm:left-5");
  });

  it("steps aside while the visitor types, and comes back after", async () => {
    // jsdom has no layout: give the button the size it has in a browser.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      left: 326,
      top: 780,
      right: 374,
      bottom: 828,
      width: 48,
      height: 48,
      x: 326,
      y: 780,
      toJSON: () => ({}),
    } as DOMRect);
    renderWithField();
    const button = screen.getByRole("button", {
      name: "Întreabă despre cursuri",
    });
    const field = screen.getByRole("textbox", { name: "Mesajul tău" });

    act(() => field.focus());
    await waitFor(() => expect(button).toHaveAttribute("data-look", "hidden"));
    expect(button.className).toContain("opacity-0");
    expect(button.className).toContain("pointer-events-none");

    act(() => field.blur());
    await waitFor(() =>
      expect(button).not.toHaveAttribute("data-look", "hidden"),
    );
  });

  it("can still be reached from the keyboard while hidden", () => {
    const src = read("src/components/AskAssistant.tsx");
    expect(src).toContain("focus-visible:opacity-100");
    expect(src).toContain("focus-visible:pointer-events-auto");
  });

  it("opens its chat above the WhatsApp and scroll-to-top buttons", () => {
    expect(read("src/components/AskAssistant.tsx")).toContain(
      '"ask-assistant-panel fixed z-[60]',
    );
  });
});

describe("the WhatsApp corner and the assistant share the right side", () => {
  it("marks the page while the WhatsApp buttons are there", () => {
    const { unmount } = render(
      <I18nProvider initialLang="ro">
        <WhatsAppButton />
      </I18nProvider>,
    );
    expect(document.body.dataset["whatsappFab"]).toBe("1");
    unmount();
    expect(document.body.dataset["whatsappFab"]).toBeUndefined();
  });

  it("stacks the assistant above the WhatsApp row and the arrow from md up", () => {
    const css = code(read("src/styles.css"));
    expect(css).toContain(
      code(`body[data-whatsapp-fab] .ask-assistant-fab {
        bottom: 8.5rem;
        right: 1.25rem;
      }`),
    );
  });
});
