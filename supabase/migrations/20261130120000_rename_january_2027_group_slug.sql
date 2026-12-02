-- The English A1 online group that starts on 9 January 2027 gets a page
-- address with its real start date (owner, 30 November 2026).
--
-- Its slug was made when the group was first saved, for a start on
-- 21 November 2026, and kept when the start moved to 9 January: the page
-- read /cursuri/curs/a1-online-engleza-grupa-1-21-noiembrie-2026 (QA,
-- 28 Nov 2026). The old address keeps working: once no group has that slug,
-- the group page answers it with a permanent redirect to the new one
-- (src/lib/renamedGroupSlugs.ts), in Romanian and in English.
--
-- Only that one row, found by its current slug, and only while the new slug
-- is free: run again, or after a change in the admin, it changes nothing.
update public.group_cohorts
  set slug = 'a1-online-engleza-grupa-1-9-ianuarie-2027'
  where slug = 'a1-online-engleza-grupa-1-21-noiembrie-2026'
    and not exists (
      select 1
      from public.group_cohorts taken
      where taken.slug = 'a1-online-engleza-grupa-1-9-ianuarie-2027'
    );
