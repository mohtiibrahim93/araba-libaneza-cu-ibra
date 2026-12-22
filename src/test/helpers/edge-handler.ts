import { readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import ts from "typescript";

/** Load a Deno helper without adding its runtime types to the browser build. */
export function loadEdgeModule(
  path: string,
  imports: Record<string, unknown>,
  deno?: unknown,
) {
  const compiled = ts.transpileModule(
    readFileSync(resolve(process.cwd(), path), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  const exports: Record<string, unknown> = {};
  new Function("require", "exports", "Deno", compiled)(
    (name: string) => {
      if (name in imports) return imports[name];
      // A sibling helper (`./cohort-sessions.ts`) is pure code: load it too,
      // with the same stubs, instead of making every test stub it.
      if (name.startsWith("./") || name.startsWith("../")) {
        return loadEdgeModule(
          relative(process.cwd(), resolve(process.cwd(), dirname(path), name)),
          imports,
          deno,
        );
      }
      throw new Error(`Unstubbed edge dependency: ${name}`);
    },
    exports,
    deno,
  );
  return exports;
}

/** Execute the actual Deno handler with service boundaries supplied by the test. */
export function loadEdgeHandler(
  path: string,
  imports: Record<string, unknown>,
  env: Record<string, string> = {},
) {
  let handler: (req: Request) => Promise<Response>;
  const source = readFileSync(resolve(process.cwd(), path), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const deno = {
    env: { get: (name: string) => env[name] },
    serve: (fn: typeof handler) => {
      handler = fn;
    },
  };
  new Function("require", "exports", "Deno", compiled)(
    (name: string) => {
      if (name in imports) return imports[name];
      // Emails about lessons deleted in Google: a service boundary that only
      // the calendar sync's own tests need to see, so a no-op by default.
      if (name === "../_shared/calendar-cancel-emails.ts")
        return { notifyGoogleCancellations: async () => {} };
      // Contact-form admin actions (`../_shared/admin-contact.ts`) have their
      // own test; elsewhere they are a module that handles no action.
      if (name === "../_shared/admin-contact.ts")
        return {
          CONTACT_ACTIONS: [],
          handleAdminContactAction: async () => null,
        };
      // The package-lesson helpers (`../_shared/package-lessons.ts`,
      // `../_shared/package-titles.ts`) are shared code, not a service
      // boundary: load them as they are, with the same stubs and environment.
      // Their Google calls need keys a test does not set, so they do nothing.
      // The group refund rule (`../_shared/group-refund.ts`), the month rule
      // (`group-months.ts`, `group-online-months.ts`), the rule for paying
      // the next month by card (`month-payment.ts`), the credit rules
      // (`credit.ts`) and the rule for joining a group that starts inside the
      // withdrawal period (`early-start.ts`) load the same way, and so do
      // the billing dates (`group-billing-timing.ts`), which subscription
      // statuses are live (`subscription-status.ts`) and the trial card
      // rule (`trial-card.ts`, its Stripe calls go through the stubbed SDK),
      // the catch-up fee rules (`catch-up-fee.ts`), the per-charge refund
      // ledger (`refund-ledger.ts`) and closing open Stripe payments
      // (`stripe-close.ts`, through the stubbed SDK), the Înscrieri tab and
      // seat rules (`lead-segment.ts`, `cohort-seat.ts`), and the shared
      // Stripe client, auth checks and format rules (`stripe.ts`, `auth.ts`,
      // `uuid.ts`, `email-format.ts`, `admin-recipient.ts`, `public-registration.ts`; Stripe through the stubbed SDK), and the one supabase-js import
      // (`supabase-client.ts`, through the stubbed `npm:@supabase/supabase-js@2.57.2`).
      if (
        /^\.\.?\/(_shared\/)?(package-(lessons|titles)|group-(refund|months|online-months|billing-timing)|month-payment|credit|early-start|money-received|subscription-status|trial-card|catch-up-fee|refund-ledger|stripe-close|lead-segment|cohort-seat|stripe|supabase-client|auth|uuid|email-format|admin-recipient|public-registration)\.ts$/.test(
          name,
        )
      )
        return loadEdgeModule(
          relative(process.cwd(), resolve(process.cwd(), dirname(path), name)),
          imports,
          deno,
        );
      throw new Error(`Unstubbed edge dependency: ${name}`);
    },
    {},
    deno,
  );
  return (req: Request) => handler(req);
}
