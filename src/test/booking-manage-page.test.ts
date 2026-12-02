import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { code } from "./helpers/sourceText";

/**
 * /booking/manage/<token> (QA, 28 Nov 2026, item 20): about 6 s to open, no
 * site header or footer, and the "Anulează" button stuck out of its card.
 */
const page = readFileSync(
  resolve(process.cwd(), "src/pages/BookingManage.tsx"),
  "utf8",
);

describe("the booking page", () => {
  it("loads the scheduler only when the visitor reschedules", () => {
    // No static import: the scheduler brings Stripe and the booking flow.
    expect(page).not.toMatch(
      /^import\s+NativeScheduler\s+from\s+"@\/components\/NativeScheduler"/m,
    );
    expect(code(page)).toContain(
      code('lazyWithRetry(() => import("@/components/NativeScheduler"))'),
    );
    expect(code(page)).toContain(code("{rescheduleOpen && (<Suspense"));
  });

  it("has the site's header and footer, like every other page", () => {
    expect(page).toContain('import Navbar from "@/components/Navbar";');
    expect(page).toContain('import Footer from "@/components/Footer";');
    expect(page).toContain("<Navbar />");
    expect(page).toContain("<Footer />");
    // The fixed header would otherwise sit over the title.
    expect(page).toContain("pt-36");
  });

  it("keeps the action buttons inside their card", () => {
    // The page's side margin (px-gutter, up to 64px a side) on each of three
    // buttons made the row wider than the card.
    expect(page).not.toContain("px-gutter py-2");
    expect(page).toContain("sm:flex-wrap");
    const row = page.slice(page.indexOf("onClick={handleIcs}"));
    expect(row.slice(0, 1500).match(/flex-1 min-w-0/g)?.length).toBe(3);
  });

  it("still asks before cancelling, in the page", () => {
    expect(page).toContain("onClick={() => setCancelAsk(true)}");
    expect(page).toContain(
      "<AlertDialogTitle>{t.manageConfirmCancel}</AlertDialogTitle>",
    );
    expect(page).not.toContain("confirm(t.manageConfirmCancel)");
  });
});
