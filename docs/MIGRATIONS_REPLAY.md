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
