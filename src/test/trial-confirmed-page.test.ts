import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { hasRoute, routeFor } from "./helpers/routes";

/**
 * After a trial's card is saved on Stripe, the visitor lands on a confirmation
 * screen of its own, not a toast on the homepage (owner's request, 27 October
 * 2026): what was booked, when in Bucharest time, online or in person, what
 * happens next, the 24-hour rule and a link to manage the booking. RO and EN.
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

describe("trial confirmation screen", () => {
  it("exists in Romanian and English, kept out of search", () => {
    for (const path of ["/proba-confirmata", "/en/trial-confirmed"]) {
      expect(hasRoute(path), path).toBe(true);
      expect(routeFor(path)!.source).toContain('content: "noindex"');
      expect(routeFor(path)!.source).toContain("TrialConfirmed");
    }
  });

  it("is where Stripe sends the visitor back, in their language", () => {
    const fn = read("supabase/functions/create-checkout-session/index.ts");
    expect(fn).toContain('"/en/trial-confirmed"');
    expect(fn).toContain('"/proba-confirmata"');
    expect(fn).toContain(
      "success_url: `${origin}${confirmedPath}?${confirmed}&session_id={CHECKOUT_SESSION_ID}`",
    );
    expect(fn).not.toContain("success_url: `${origin}/?trial_card=saved`");
  });

  it("a card page left without saving goes back to the trial page, in the visitor's language, with the slot", () => {
    const fn = read("supabase/functions/create-checkout-session/index.ts");
    expect(fn).not.toContain("cancel_url: `${origin}/?trial_card=canceled`");
    expect(fn).toContain('"/en/trial" : "/trial"');
    expect(fn).toContain('trial_card: "canceled"');
    expect(fn).toContain("start: bookingMeta.booking_start_at");
    const page = read("src/pages/Trial.tsx");
    expect(page).toContain('search.trial_card === "canceled"');
    expect(page).toContain("initialSlot={canceledSlot}");
    expect(page).toContain("No card, no booking");
    expect(page).toContain("Fără card, fără rezervare");
  });

  it("checks that the booking exists, and says so when the time was taken", () => {
    const page = read("src/pages/TrialConfirmed.tsx");
    expect(page).toContain("get-checkout-session?session_id=");
    expect(page).toContain('data?.trialBooking === "failed"');
    expect(page).toContain("Ora aleasă tocmai a fost ocupată");
    expect(page).toContain("That time was just taken");
    const fn = read("supabase/functions/get-checkout-session/index.ts");
    expect(fn).toContain(
      'trialBooking = booked ? "booked" : failed ? "failed" : "pending"',
    );
    const hook = read("supabase/functions/stripe-webhook/index.ts");
    expect(hook).toContain(
      "trial_booking_error: `${failCode.slice(0, 40)}:${sessionId}`",
    );
    expect(hook).toContain(
      'sendTemplateEmail("trial-slot-taken", trialRow.email',
    );
    expect(
      read(
        "supabase/functions/_shared/transactional-email-templates/registry.ts",
      ),
    ).toContain('"trial-slot-taken": trialSlotTaken');
  });

  it("shows the booking, Bucharest time, the place, the next steps, the 24 h rule and the manage link", () => {
    const page = read("src/pages/TrialConfirmed.tsx");
    expect(page).toContain('const TZ = "Europe/Bucharest";');
    expect(page).toContain("timeZone: TZ");
    expect(page).toContain("Online, pe Zoom");
    expect(page).toContain("Online, on Zoom");
    expect(page).toContain("Fizic: Raduga Creative Center");
    expect(page).toContain("Ce urmează");
    expect(page).toContain("What happens next");
    expect(page).toContain("Regula de 24 de ore");
    expect(page).toContain("The 24-hour rule");
    expect(page).toContain('en ? "/en/my-bookings" : "/rezervari"');
    expect(page).toContain("trial_booking_complete");
  });
});

describe("trial-slot-taken email: three cases (owner, 16 Dec 2026)", () => {
  const t = read(
    "supabase/functions/_shared/transactional-email-templates/trial-slot-taken.tsx",
  );
  it("time taken → pick another time", () => {
    expect(t).toContain('reason === "conflict"');
    expect(t).toContain("a fost rezervată de altcineva");
    expect(t).toContain('pick: "Alege altă oră"');
  });
  it("trial already used → says so, no button", () => {
    expect(t).toContain("proba gratuită a mai fost folosită");
    expect(t).toContain("{!used && (");
  });
  it("any other failure → try again", () => {
    expect(t).toContain("din cauza unei erori. Te rugăm să încerci din nou.");
    expect(t).toContain('retry: "Încearcă din nou"');
    expect(t).toContain("used ? c.used : taken ? c.taken : c.failed");
  });
  it("every case ends with the WhatsApp line", () => {
    expect(t).toContain(
      "Dacă ai întrebări, scrie-ne pe WhatsApp la +40 763 124 514 sau răspunde la acest email.",
    );
  });
});
