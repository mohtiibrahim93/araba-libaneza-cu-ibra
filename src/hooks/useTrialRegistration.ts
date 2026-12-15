import { useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";
import { bookingRefusalMessage } from "@/lib/bookingFields";

/**
 * Creates the lead row at the moment of booking, from the details the
 * scheduler has just collected. Shared by /trial and the Programare page, so
 * both book the free trial the same way.
 *
 * /trial used to ask for name, email and phone on a screen of its own
 * before it would show any times — a visitor handed over their details
 * before knowing whether a single slot suited them, and then typed them
 * again in the scheduler's confirm form. The times come first now.
 *
 * Worth naming: the old order captured an email from people who never
 * reached a slot, and this one does not. That is the cost of the change —
 * the gain is that nobody is asked for anything until they have seen a time
 * they want.
 */
export function useTrialRegistration(
  formType: "trial" | "level_check" = "trial",
) {
  const { t, lang } = useI18n();
  // The registration this visit created, if any. Held in a ref so a retry
  // after a clashing slot reuses the row instead of writing a second one.
  // Keyed on the email: after "Change my email" the next confirm must not
  // hand back the row made for the old address (the card step would then
  // refuse it, because the emails no longer match).
  const registrationIdRef = useRef<{ email: string; id: string } | null>(null);

  return async (d: {
    name: string;
    email: string;
    phone: string;
    /** "online" or "fizic", as registrations stores it. Required: no
     *  registration is created without one (owner's rule, 27 October 2026). */
    format?: string;
  }): Promise<string | null> => {
    const emailKey = d.email.trim().toLowerCase();
    if (registrationIdRef.current?.email === emailKey)
      return registrationIdRef.current.id;
    // Server-side (edge function trial-registration): reuses this person's
    // earlier open trial / level_check row (same email, no booking, still
    // incomplete/new) instead of inserting a new one on every visit.
    const { data, error } = await supabase.functions
      .invoke<{ id?: string }>("trial-registration", {
        body: {
          // "level_check" for the free level check with Ibra (/verificare-nivel).
          form_type: formType,
          name: d.name,
          email: d.email,
          phone: d.phone,
          format: d.format === "fizic" ? "fizic" : "online",
          // The language the visitor is reading the site in: it decides which
          // cohorts they can be offered.
          language: lang,
        },
      })
      .catch((err: unknown) => ({ data: null, error: err }));
    const id = data?.id ?? null;
    if (!id) {
      console.error("[trial] registration failed", error);
      // Not toasted here: the scheduler's catch shows this one message
      // (it used to be shown twice, once here and once there). Too many
      // attempts gets its own "try again later" text.
      const status = (error as { context?: Response } | null)?.context?.status;
      throw new Error(
        bookingRefusalMessage(
          status === 429 ? "rate_limited" : null,
          lang,
          t.schedulerBookingFailed,
        ),
      );
    }
    registrationIdRef.current = { email: emailKey, id };
    return id;
  };
}
