# Replaying supabase/migrations on an empty database

Fixed on 16 December 2026 (owner's decision).

A fresh replay of `supabase/migrations/` used to stop at
`20260702095246_fe241130-ef21-4248-a8b8-1406ebc73eda.sql`:

- `20260701155030_f4a1e8b2-9c3d-4e6a-8b1f-7d2e5c9a3b6f.sql` creates
  `public.rate_limit_events` and its index `rate_limit_events_bucket_created_idx`.
- `20260702095246_…` created the same table and index again, without
  `IF NOT EXISTS`, so it failed with "relation already exists".

The second file now uses `CREATE TABLE IF NOT EXISTS` and
`CREATE INDEX IF NOT EXISTS`. This edits applied history on purpose: the live
database already ran both files and never runs them again, so nothing changes
there; a new database (local `supabase db reset`, a branch, a restore) now
replays the whole folder. Every other statement in the file was already
re-runnable (`CREATE OR REPLACE FUNCTION`, `DROP TRIGGER IF EXISTS`).

The general rule still holds: do not edit applied migrations; add a new one.

## Still needed on an empty database (found 22 December 2026)

The folder does not replay on its own past two more points, neither of them a
bug in a migration:

- `20260510111800_…` (and three later files) alter, revoke and grant on the
  managed email queue functions (`enqueue_email`, `read_email_batch`,
  `delete_email`, `move_to_dlq`, `email_queue_dispatch`, `email_queue_wake`)
  and `20260825044648_…` alters `public.email_send_log`. The Lovable platform
  created these on the live project; no migration does.
- `20261009120000_cohort_sessions.sql` inserts `cohort_calendar` rows for
  three live groups that were made in the admin, so the foreign key fails.

The e2e payment workflow (docs/E2E_PAYMENTS.md) supplies both from
`e2e/db/` on its throwaway stack only, and then the whole folder replays
(checked on 22 December 2026 against Postgres 16 with Supabase's schemas
stubbed; the workflow checks it on the real Supabase image on every run).
The migrations themselves were not edited.
