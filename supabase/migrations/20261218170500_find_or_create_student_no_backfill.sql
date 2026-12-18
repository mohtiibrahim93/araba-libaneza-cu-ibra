-- A sign-up or booking must never change an existing student's contact
-- details. find_or_create_student used to fill a matched student's missing
-- email, phone or name from the submitted values; the submitter has not proved
-- they are that student, so a stranger could attach their own phone to
-- someone else's record. It now only finds the student or creates a new one;
-- contact details of an existing student are edited by the admin.
CREATE OR REPLACE FUNCTION public.find_or_create_student(p_name text, p_email text, p_phone text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_email_norm text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_phone_norm text := nullif(right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 9), '');
  v_id uuid;
BEGIN
  IF v_email_norm IS NULL AND v_phone_norm IS NULL THEN
    RETURN NULL;
  END IF;

  IF v_email_norm IS NOT NULL THEN
    SELECT id INTO v_id FROM public.students
    WHERE email_norm = v_email_norm AND anonymized_at IS NULL
    LIMIT 1;
  END IF;

  IF v_id IS NULL AND v_phone_norm IS NOT NULL THEN
    SELECT id INTO v_id FROM public.students
    WHERE phone_norm = v_phone_norm
      AND anonymized_at IS NULL
      AND public.student_names_match(full_name, p_name)
    ORDER BY created_at
    LIMIT 1;
  END IF;

  IF v_id IS NOT NULL THEN
    RETURN v_id;
  END IF;

  INSERT INTO public.students (full_name, email, phone)
  VALUES (coalesce(btrim(p_name), ''), nullif(btrim(p_email), ''), nullif(btrim(p_phone), ''))
  RETURNING id INTO v_id;

  RETURN v_id;
EXCEPTION
  WHEN unique_violation THEN
    SELECT id INTO v_id FROM public.students
    WHERE v_email_norm IS NOT NULL AND email_norm = v_email_norm
    LIMIT 1;
    RETURN v_id;
END;
$function$;
