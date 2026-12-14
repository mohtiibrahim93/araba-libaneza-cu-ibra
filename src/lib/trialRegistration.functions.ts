import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const schema = z.object({
  form_type: z.enum(["trial", "level_check"]),
  name: z.string().trim().min(1).max(160),
  email: z.string().trim().email().max(254),
  phone: z.string().trim().min(1).max(40),
  format: z.enum(["online", "fizic"]),
  language: z.enum(["ro", "en"]),
});

/** Public: creates or reuses a trial / level_check lead; returns only its id. */
export const ensureTrialRegistration = createServerFn({ method: "POST" })
  .inputValidator((d) => schema.parse(d))
  .handler(async ({ data }) => {
    const { getRequestIP } = await import("@tanstack/react-start/server");
    const { ensureTrialRegistrationRow } = await import("./trialRegistration.server");
    try {
      const r = await ensureTrialRegistrationRow(data, getRequestIP({ xForwardedFor: true }) ?? null);
      return { id: r.id, error: null as string | null };
    } catch (err) {
      console.error("[trial] ensureTrialRegistration failed", err);
      return { id: null as string | null, error: "registration_failed" };
    }
  });
