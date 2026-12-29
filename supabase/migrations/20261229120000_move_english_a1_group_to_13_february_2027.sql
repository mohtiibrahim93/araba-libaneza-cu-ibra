-- The English A1 online group moves from 9 January 2027 to 13 February 2027
-- (owner, 29 December 2026).
--
-- New programme: Saturday and Sunday, 14:00–15:30 (Europe/Bucharest), 32
-- lessons of 90 minutes. Two lessons a week from Saturday 13 February gives a
-- last lesson on Sunday 30 May 2027, kept as an estimate: breaks are marked by
-- the owner in the calendar, never invented here (_shared/cohort-sessions.ts).
-- The weekend of 1–2 May 2027 (1 May and Orthodox Easter) is lessons 23–24.
--
-- The same group, updated in place: no new group. Prices, seats (6), the
-- number of lessons, the format, the teaching language and the status are
-- not touched. The group had no sign-ups and no payments when it moved, so
-- no student, subscription or payment row changes.
--
-- The page address gets the new date too. Both earlier addresses
-- (…-21-noiembrie-2026 and …-9-ianuarie-2027) answer with a permanent
-- redirect to it (src/lib/renamedGroupSlugs.ts); the slug only changes while
-- the new one is free.
--
-- Only while the group still has its old start date: run again, on a fresh
-- database, or after a change in the admin, it changes nothing.

update public.group_cohorts
   set start_date = '2027-02-13',
       start_time = '14:00',
       end_time = '15:30',
       end_date = '2027-05-30',
       end_date_is_estimate = true,
       schedule_label_ro = 'Sâmbătă 14:00–15:30 & Duminică 14:00–15:30 · predare în engleză · start sâmbătă, 13 februarie 2027 · 32 de lecții · maximum 6 cursanți',
       schedule_label_en = 'Saturday 14:00–15:30 & Sunday 14:00–15:30 · starts Saturday 13 February 2027 · 32 lessons · max 6 students · taught in English',
       slug = case
         when not exists (
           select 1
           from public.group_cohorts taken
           where taken.slug = 'a1-online-engleza-grupa-1-13-februarie-2027'
         ) then 'a1-online-engleza-grupa-1-13-februarie-2027'
         else slug
       end
 where id = '5051a24d-92a9-4147-b83f-1d4f8c49ae21'
   and start_date = '2027-01-09';

-- Its two weekly meetings (Saturday = 6, Sunday = 0), which the trial
-- booking reads to keep group hours free.
update public.cohort_meetings
   set start_time = '14:00',
       end_time = '15:30'
 where cohort_id = '5051a24d-92a9-4147-b83f-1d4f8c49ae21'
   and weekday in (0, 6)
   and start_time = '12:00'
   and end_time = '13:30';
