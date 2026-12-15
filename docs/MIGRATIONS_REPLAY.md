# Replaying supabase/migrations on an empty database

Known problem (review, 15 December 2026): a fresh replay of
`supabase/migrations/` stops at
`20260702095246_fe241130-ef21-4248-a8b8-1406ebc73eda.sql`.

- `20260701155030_f4a1e8b2-9c3d-4e6a-8b1f-7d2e5c9a3b6f.sql` creates
  `public.rate_limit_events` and its index `rate_limit_events_bucket_created_idx`.
- `20260702095246_fe241130-ef21-4248-a8b8-1406ebc73eda.sql` creates the same
  table and index again, without `IF NOT EXISTS`, so it fails with
  "relation already exists".

The live database is not affected: both migrations are already applied there.
Only a new database (a local `supabase db reset`, a branch database, a
restore) hits it.

Both files are applied history, and the rule is never to edit an applied
migration, so they are left as they are. Ways to fix it, for the owner to
choose:

1. Edit the second file to `CREATE TABLE IF NOT EXISTS` /
   `CREATE INDEX IF NOT EXISTS` (changes history; harmless for the live
   database, which never runs it again).
2. Squash the history into a baseline from the live schema
   (`supabase db dump`) and start replays from that.

Until then, to replay locally: run up to `20260701155030`, mark
`20260702095246` as applied (`supabase migration repair --status applied
20260702095246`), then continue.
