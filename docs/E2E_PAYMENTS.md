# End-to-end payment tests (GitHub Actions)

Workflow: `.github/workflows/e2e-payments.yml` (name **e2e-payments**).
Runs on every push to `main`, on pushes to `ci/e2e-stripe`, and by hand
(Actions → e2e-payments → Run workflow).

## What it does

1. Starts a **throwaway local Supabase stack** on the runner (`supabase start`,
   CLI pinned to 3.7.0) with an empty database.
2. **Replays every file in `supabase/migrations/` from scratch**, in order,
   with `e2e/db/replay.sh`. A failure names the migration and prints the
   Postgres error. This is also the proof that the migration history replays.
   - `e2e/db/platform-baseline.sql` runs first: objects the live database got
     from the Lovable platform (the managed email queue functions and
     `email_send_log`), which later migrations alter but no migration creates.
   - `e2e/db/before/<migration>.sql` runs just before the migration of the
     same name: `20261009120000_cohort_sessions.sql` inserts rows for three
     live groups that were made in the admin, so stand-ins are created first.
   - `e2e/db/after-replay.sql` removes every pg_cron job (their commands POST
     to the **live** project URL) and switches off the groups the data
     migrations brought along.
3. Serves the real edge functions (`supabase functions serve --env-file …`)
   with **Stripe test settings only**. There is no `LOVABLE_API_KEY`, no
   `GOOGLE_CALENDAR_API_KEY`, no `ZOOM_MEETING_URL`: each function already
   skips that work when its key is missing (emails throw before any network
   call and every caller catches it; calendar calls return "missing-keys";
   booking-create goes on without the calendar for the webhook's internal
   call). So **no production code was changed** for CI. GA / Ads live only in
   the browser, which is not run.
4. Runs `stripe listen --forward-to http://127.0.0.1:54321/functions/v1/stripe-webhook`
   with the test key, so Stripe's test events reach the local webhook.
5. Runs the scenarios (`e2e/scenarios/payments.e2e.ts`, own runner config
   `e2e/vitest.config.ts`; the normal `npx vitest run` does not include them):

   |     | Scenario                                                                                                              | Checks                                                                           |
   | --- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
   | a   | group monthly subscription, `pm_card_visa`                                                                            | `paid`, `months_paid` 1, one `month` row (card_online, month 1)                  |
   | a2  | month 2: the subscription's trial (the month paid at sign-up) ended now, so Stripe makes the anniversary charge early | `months_paid` 2, months 1 and 2 recorded                                         |
   | b   | group pay-in-full                                                                                                     | `paid`, one `full` row for months 1–4 at the discounted price                    |
   | c   | free trial card (setup Checkout session)                                                                              | `card_saved`, fingerprint stored, one confirmed trial booking at the chosen time |
   | d   | refund of one subscription month through the Stripe API                                                               | `refunded_by_charge = {ch_…: amount}`, `refunded_amount`, sign-up stays `paid`   |
   | e   | student cancels from "Contul meu" (student-cancel)                                                                    | Stripe `cancel_at` = end of the period already paid, request recorded            |
   | f   | first invoice declined (`pm_card_chargeDeclined`)                                                                     | `failed`, not `past_due`                                                         |
   | g   | second payment on a paid sign-up                                                                                      | 409 from create-payment-intent, create-subscription and create-checkout-session  |
   | h   | side effects                                                                                                          | no email sent, no Google Calendar event                                          |

   Each scenario seeds its own group and sign-up (service role; the sign-up
   form itself needs reCAPTCHA), creates a confirmed Auth user with the
   sign-up's email and calls the functions with that user's token, as the
   website does. The functions find or create the Stripe customer by email,
   as in production; at the end every customer with one of the run's
   addresses is deleted (which cancels its subscriptions). Test clocks are not
   used: Stripe leaves customers on a test clock out of `customers.list`, so
   the functions would make a second customer and the clock would move
   nothing (found in run #2).

   Scenario c: Stripe's hosted card page needs a browser. The card is saved
   for real (a SetupIntent with `pm_card_visa`), and the page's completion
   event (`checkout.session.completed` for the real session) is signed with
   the `stripe listen` secret and posted to the webhook.

6. Prints one line per scenario, `PASS` or `FAIL` with the reason, then a
   count. On failure the job prints the last lines of the functions log and
   the `stripe listen` log, and uploads both as the artifact
   `e2e-payments-logs` (secrets blanked; kept 7 days).

Safety: the run stops before anything else if the key does not start with
`sk_test_` / `rk_test_`; the scenarios refuse a Supabase URL that is not
127.0.0.1/localhost; the key is never printed.

## The secret

Repository → Settings → Secrets and variables → Actions → New repository
secret:

- Name: `STRIPE_TEST_SECRET_KEY`
- Value: the **test-mode** secret key from the Stripe dashboard (Developers →
  API keys, with "Test mode" on): `sk_test_…`. A restricted key (`rk_test_…`)
  works only if it may create customers, products, PaymentIntents,
  SetupIntents, subscriptions, refunds and Checkout sessions, delete customers, and
  run `stripe listen`; the plain secret test key is simpler.

Nothing else is needed. The run creates one test product,
`prod_e2e_group_course`, the first time.

## Running it by hand

On GitHub: Actions → e2e-payments → Run workflow.

On a machine with Docker, the Supabase CLI and the Stripe CLI:

```sh
export STRIPE_TEST_SECRET_KEY=sk_test_...
mkdir -p /tmp/e2e && mv supabase/migrations /tmp/e2e/migrations && mkdir supabase/migrations
supabase start -x studio,imgproxy,vector,logflare
eval "$(supabase status -o env)"
MIGRATIONS_DIR=/tmp/e2e/migrations e2e/db/replay.sh "$DB_URL"
export STRIPE_WEBHOOK_SECRET="$(stripe listen --api-key "$STRIPE_TEST_SECRET_KEY" --print-secret)"
node e2e/scripts/prepare-functions-env.mjs /tmp/e2e/functions.env
supabase functions serve --env-file /tmp/e2e/functions.env &   # own terminal is easier
stripe listen --api-key "$STRIPE_TEST_SECRET_KEY" \
  --forward-to http://127.0.0.1:54321/functions/v1/stripe-webhook &
E2E_SUPABASE_URL=http://127.0.0.1:54321 E2E_SUPABASE_ANON_KEY="$ANON_KEY" \
  E2E_SUPABASE_SERVICE_ROLE_KEY="$SERVICE_ROLE_KEY" \
  npx vitest run --config e2e/vitest.config.ts
# afterwards: rm -r supabase/migrations && mv /tmp/e2e/migrations supabase/ && supabase stop --no-backup
```

Put the migrations folder back before committing anything.

## Adding a scenario

Add a `test(...)` in `e2e/scenarios/payments.e2e.ts`, named with the next
letter and what it proves. Seed with `seedGroup` / `seedGroupSignup`, make the
register its email with `rememberCustomerEmail` (so its Stripe customer is deleted at the end), call functions
with `callFunction`, and wait for the webhook with `waitForRow`, whose timeout
message shows the row as it was last seen.
