-- Two confirmed lessons may not overlap (audit, 15 Dec 2026).
--
-- bookings_confirmed_start_uniq only stops two confirmed lessons at the SAME
-- start; 10:00-10:50 and 10:30-11:20 could both be confirmed by two visitors
-- booking at once, because each request checks for clashes before inserting.
--
-- Why a trigger and not an exclusion constraint (EXCLUDE USING gist on
-- tstzrange(start_at, end_at)): overlaps are sometimes legitimate and already
-- exist. The owner can book over a clash on purpose (booking-create / the
-- reschedule with force), and lessons imported from his Google Calendar are
-- taken as they are. A constraint would refuse those and could not even be
-- created if such rows are already in the table. So the guard applies to NEW
-- rows only, and a row may opt out with allow_overlap = true, which only the
-- owner's forced bookings and the calendar import set.
--
-- The advisory lock serialises confirmed inserts, so two requests at the same
-- moment cannot both pass the check.

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS allow_overlap boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.bookings.allow_overlap IS
  'True when the owner booked over a clash on purpose, or the lesson was imported from Google Calendar; the overlap guard skips such rows.';

CREATE OR REPLACE FUNCTION public.tg_bookings_no_overlap()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status <> 'confirmed' OR NEW.allow_overlap THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('bookings_no_overlap'));
  IF EXISTS (
    SELECT 1 FROM public.bookings b
    WHERE b.status = 'confirmed'
      AND b.id IS DISTINCT FROM NEW.id
      AND b.start_at < NEW.end_at
      AND b.end_at > NEW.start_at
  ) THEN
    RAISE EXCEPTION 'booking overlaps another confirmed booking'
      USING ERRCODE = '23P01';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS bookings_no_overlap ON public.bookings;
CREATE TRIGGER bookings_no_overlap
  BEFORE INSERT ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.tg_bookings_no_overlap();

-- The reschedule inserts the moved lesson as a new row, so the owner's forced
-- move has to be able to say so. Same body as 20261011211800 plus
-- p_allow_overlap; the old five-argument version is dropped so the named-
-- argument call stays unambiguous.
DROP FUNCTION IF EXISTS public.move_booking_atomically(uuid, timestamptz, text, timestamptz, timestamptz);
CREATE OR REPLACE FUNCTION public.move_booking_atomically(p_id uuid, p_expected_start timestamptz, p_expected_event text, p_start timestamptz, p_end timestamptz, p_allow_overlap boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE old_booking public.bookings%ROWTYPE; created public.bookings%ROWTYPE; reg_id uuid;
BEGIN
  IF p_end <= p_start THEN RAISE EXCEPTION 'Invalid lesson duration' USING ERRCODE = '23514'; END IF;
  SELECT registration_id INTO reg_id FROM public.bookings WHERE id = p_id;
  IF reg_id IS NOT NULL THEN PERFORM 1 FROM public.registrations WHERE id = reg_id FOR UPDATE; END IF;
  SELECT * INTO old_booking FROM public.bookings WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR old_booking.status <> 'confirmed' OR old_booking.start_at IS DISTINCT FROM p_expected_start OR old_booking.google_event_id IS DISTINCT FROM p_expected_event THEN
    RAISE EXCEPTION 'Booking changed; reload and retry' USING ERRCODE = '40001';
  END IF;
  UPDATE public.bookings SET status = 'rescheduled' WHERE id = p_id;
  INSERT INTO public.bookings(event_type_slug, registration_id, start_at, end_at, student_name, student_email, student_phone, format, notes, status, original_booking_id, google_event_id, google_contact_email, google_sync_error, meet_link, language, allow_overlap)
    VALUES(old_booking.event_type_slug, old_booking.registration_id, p_start, p_end, old_booking.student_name, old_booking.student_email, old_booking.student_phone, old_booking.format, old_booking.notes, 'confirmed', old_booking.id, old_booking.google_event_id,
      coalesce(old_booking.google_contact_email, old_booking.student_email), CASE WHEN old_booking.google_event_id IS NOT NULL THEN 'reschedule_update_pending' ELSE 'missing_calendar_event' END, old_booking.meet_link, old_booking.language, coalesce(p_allow_overlap, false))
    RETURNING * INTO created;
  UPDATE public.bookings SET google_event_id = NULL, meet_link = NULL WHERE id = p_id;
  RETURN to_jsonb(created);
END;
$$;
REVOKE ALL ON FUNCTION public.move_booking_atomically(uuid,timestamptz,text,timestamptz,timestamptz,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.move_booking_atomically(uuid,timestamptz,text,timestamptz,timestamptz,boolean) TO service_role;
