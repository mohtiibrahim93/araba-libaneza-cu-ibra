-- "Anonimizează" now clears every copy of the person's details
-- (review, 15 December 2026).
--
-- The admin action (admin-registrations, action "anonymize") cleared only
-- registrations.name/email/phone/notes/child_age and the cancellation
-- requests. The admin list shows contact_email || email, so the address the
-- owner had typed in stayed visible, and the person's name, address and phone
-- stayed on their lessons (bookings), on the Google Calendar address of those
-- lessons and on any credit (student_credits.holder_*).
--
-- One function now does the whole job in one transaction. For the given
-- registrations that are not anonymized yet it clears:
--   registrations          name, email, contact_email, phone, notes,
--                          child_age; sets anonymized_at
--   bookings               student_name, student_email (NOT NULL -> ''),
--                          student_phone, google_contact_email, notes,
--                          appeal_text
--   student_credits        holder_name (NOT NULL -> placeholder), holder_email
--   cancellation_requests  name, email, statement (as before)
--   lesson_excusals        reason (free text, often about health)
--   students               full_name, email, phone, notes -- only when every
--                          registration of that student is anonymized and the
--                          student has no booking outside them, so a person
--                          with another live sign-up keeps their record
-- and writes one audit_logs row per registration.
-- Amounts, dates, statuses, Stripe references and the owner's own notes on
-- payments (registration_payments.note, student_credit_uses.note,
-- cancellation_requests.handled_note, registrations.refund_reason) stay:
-- they are the financial history the action promises to keep.
-- registrations.card_fingerprint (a Stripe hash, not a card number) also
-- stays: it is what stops the same card from taking a second free trial.
--
-- Callable only by the service role (the admin edge function).

create or replace function public.anonymize_registrations(p_ids uuid[], p_actor text)
returns setof uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  done uuid[];
  placeholder constant text := 'Anonimizat (GDPR)';
begin
  with upd as (
    update public.registrations
       set name = placeholder,
           email = null,
           contact_email = null,
           phone = 'anonimizat',
           notes = null,
           child_age = null,
           anonymized_at = now()
     where id = any (p_ids)
       and anonymized_at is null
    returning id
  )
  select coalesce(array_agg(id), '{}') into done from upd;

  if cardinality(done) = 0 then
    return;
  end if;

  update public.bookings
     set student_name = placeholder,
         student_email = '',
         student_phone = null,
         google_contact_email = null,
         notes = null,
         appeal_text = null
   where registration_id = any (done);

  update public.student_credits
     set holder_name = placeholder,
         holder_email = null
   where registration_id = any (done);

  update public.cancellation_requests
     set name = null,
         email = null,
         statement = placeholder
   where registration_id = any (done);

  update public.lesson_excusals
     set reason = null
   where registration_id = any (done);

  update public.students s
     set full_name = placeholder,
         email = null,
         phone = null,
         notes = null
   where s.id in (select r.student_id from public.registrations r
                   where r.id = any (done) and r.student_id is not null)
     and not exists (select 1 from public.registrations r
                      where r.student_id = s.id and r.anonymized_at is null)
     and not exists (select 1 from public.bookings b
                      where b.student_id = s.id
                        and (b.registration_id is null
                             or exists (select 1 from public.registrations r2
                                         where r2.id = b.registration_id
                                           and r2.anonymized_at is null)));

  insert into public.audit_logs (actor, action, registration_id)
  select p_actor, 'anonymize', d from unnest(done) as d;

  return query select unnest(done);
end;
$$;

revoke all on function public.anonymize_registrations(uuid[], text) from public, anon, authenticated;
grant execute on function public.anonymize_registrations(uuid[], text) to service_role;
