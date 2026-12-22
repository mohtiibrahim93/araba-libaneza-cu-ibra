-- Runs once after the replay, on the throwaway stack only.
--
-- 1. No scheduled job may run: the migrations schedule pg_cron jobs whose
--    commands POST to the live project's functions URL. Removed here, so the
--    CI stack never calls the live site.
-- 2. The groups that data migrations brought along (the live groups of
--    autumn 2026 and their stand-ins from e2e/db/before/) are switched off,
--    so every scenario sees only the group it seeds itself.
DO $$
DECLARE j record;
BEGIN
  FOR j IN SELECT jobname FROM cron.job LOOP
    PERFORM cron.unschedule(j.jobname);
  END LOOP;
END $$;

UPDATE public.group_cohorts SET is_active = false;
