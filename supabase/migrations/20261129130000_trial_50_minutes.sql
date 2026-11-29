-- The free trial lesson now lasts 50 minutes, online and in person (owner's
-- rule, 29 Nov 2026). Trials start on the hour (9:00, 10:00, ...): 50 minutes
-- of lesson, then 10 minutes free before the next one.
--
-- The slot grid used to be a hard-coded 30-minute step for every lesson type.
-- A 50-minute lesson on a 30-minute grid would offer 9:00, 9:30, 10:00 ...
-- and the buffers could not make that grid hourly, so each event type can now
-- carry its own step. NULL keeps the old behaviour (30 minutes), so every
-- other lesson type, the level check and the private lessons are unchanged.
--
-- Booking, the Google event end, the emails and the checkout all read
-- duration_min from this row, so changing the row is the whole switch.
-- The level check ('verificare-nivel', up to 30 minutes) is not touched.
-- Idempotent: safe to run more than once.

alter table public.booking_event_types
  add column if not exists slot_step_min integer;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'booking_event_types_slot_step_min_check'
       and conrelid = 'public.booking_event_types'::regclass
  ) then
    alter table public.booking_event_types
      add constraint booking_event_types_slot_step_min_check
      check (slot_step_min is null or (slot_step_min > 0 and slot_step_min <= 240));
  end if;
end $$;

comment on column public.booking_event_types.slot_step_min is
  'Minutes between offered start times. NULL = 30. The trial uses 60 so 50-minute lessons start on the hour.';

update public.booking_event_types
   set duration_min = 50,
       buffer_before_min = 0,
       buffer_after_min = 10,
       slot_step_min = 60,
       description_ro = 'O lecție introductivă de 50 de minute, gratuită.',
       description_en = 'A free 50-minute introductory lesson.'
 where slug = 'trial';
