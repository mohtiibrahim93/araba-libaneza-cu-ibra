-- This migration names the three groups that were running on the live site
-- on 8 Oct 2026 (cohort_calendar rows); they were created in the admin, not
-- by a migration. Minimal stand-ins so the foreign key holds on an empty
-- database. They start long ago and are switched off at the end of the
-- replay (e2e/db/after-replay.sql), so the tests never see them.
INSERT INTO public.group_cohorts (id, form_type, level, start_date, is_active)
VALUES
  ('a3856160-b378-4543-aab9-4242765aa835', 'group', 'A1', '2026-09-01', true),
  ('4b87184c-80a5-41eb-86db-419062c4e6fc', 'group', 'A2', '2026-09-01', true),
  ('f641b21a-f4e8-420a-b513-e748811e0636', 'group', 'A1', '2026-09-01', true)
ON CONFLICT (id) DO NOTHING;
