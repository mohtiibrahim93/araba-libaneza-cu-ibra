-- The per-IP limit on registrations inserts (10 per hour) reads the caller's
-- IP from x-forwarded-for. That is right for a browser insert, but a
-- service-role insert comes from an edge function: the IP PostgREST sees is
-- the edge runtime's, so every such insert would share one bucket and the
-- whole site could be capped at 10 per hour. It also counted twice, because
-- the edge functions that insert (trial-registration) already apply the same
-- limit to the visitor's own IP.
--
-- Service-role callers are our own code and do their own limiting, so the
-- trigger now lets them through. Browser inserts are limited exactly as before.
CREATE OR REPLACE FUNCTION public.enforce_registration_rate_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ip text;
  v_allowed boolean;
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  BEGIN
    v_ip := trim(split_part(
      coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for', ''),
      ',', 1
    ));
  EXCEPTION WHEN OTHERS THEN
    v_ip := NULL;
  END;

  IF v_ip IS NULL OR v_ip = '' THEN
    RETURN NEW;
  END IF;

  BEGIN
    v_allowed := public.check_and_record_rate_limit(
      'registration_insert:' || v_ip, 10, 3600
    );
  EXCEPTION WHEN OTHERS THEN
    RETURN NEW;
  END;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Too many registration attempts. Please try again later.'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.enforce_registration_rate_limit() FROM PUBLIC, anon, authenticated;
