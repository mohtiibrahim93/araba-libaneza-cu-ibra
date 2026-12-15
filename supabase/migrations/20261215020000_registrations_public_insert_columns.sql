-- A sign-up from the website may only fill the columns the forms fill
-- (review, 15 December 2026).
--
-- The insert policy "Anyone can submit a registration"
-- (20261027121000_required_registration_fields) checks a handful of internal
-- columns, but not the rest. A visitor calling the API directly could set
-- seat_hold_until far in the future -- cohort_seats_taken
-- (20261129140000_free_seat_on_withdrawal) counts every live hold, so a few
-- such rows filled a group -- or write student_id, canceled_at, refunded_*,
-- subscription_status, stripe_subscription_id, months_*, catch_up_fee_*,
-- card_fingerprint, anonymized_at, source, payment_method,
-- followup_snoozed_until, hold_*, payment_status and so on.
--
-- A column grant would not help: supabase-js sends every key of the object,
-- so the forms would break the day one of them sent a null. Instead this
-- BEFORE INSERT trigger, for browser inserts only (role anon or
-- authenticated), puts every column that is not on the list below back to
-- its default (or null when it has none). The list is exactly what the two
-- public forms send:
--   src/components/RegistrationFormSection.tsx (group, private, kids)
--   src/pages/VerificareNivel.tsx              (level_check call-back)
-- A column added to registrations later is internal until it is added here.
-- lead_status is kept only when it is 'new' or 'incomplete' (what the forms
-- send); anything else becomes 'new'.
--
-- The edge functions (service role), the owner's SQL editor and migrations
-- are unchanged: the function runs as the caller (SECURITY INVOKER) and acts
-- only when the caller is anon or authenticated. The trigger's name starts
-- with "a_" so it fires before the other BEFORE INSERT triggers
-- (require_public_registration_group, trg_registration_rate_limit,
-- trg_registrations_attach_student -- which sets student_id itself --
-- and trg_require_early_start_request), which run in name order.
-- The policy is unchanged and still checks the row after this trigger.
--
-- Additive: one function and one trigger; no row changes. Can run again.

create or replace function public.reset_public_registration_internal_columns()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  public_columns constant text[] := array[
    'id', 'form_type', 'name', 'phone', 'email', 'center', 'format', 'plan',
    'notes', 'child_age', 'level', 'is_waitlist_deposit', 'referral_code',
    'cohort_id', 'kids_slot_id', 'quantity', 'early_start_requested_at',
    'language', 'teaching_language', 'lead_status'
  ];
  col record;
  v_reset jsonb := '{}'::jsonb;
  v_value jsonb;
begin
  if current_user::text not in ('anon', 'authenticated') then
    return NEW;
  end if;

  for col in
    select a.attname::text as name, pg_get_expr(d.adbin, d.adrelid) as default_expr
      from pg_catalog.pg_attribute a
      left join pg_catalog.pg_attrdef d
        on d.adrelid = a.attrelid and d.adnum = a.attnum
     where a.attrelid = 'public.registrations'::regclass
       and a.attnum > 0
       and not a.attisdropped
       and a.attgenerated = ''
       and a.attname::text <> all (public_columns)
  loop
    if col.default_expr is null then
      v_value := 'null'::jsonb;
    else
      execute 'select to_jsonb(' || col.default_expr || ')' into v_value;
    end if;
    v_reset := v_reset || jsonb_build_object(col.name, v_value);
  end loop;

  NEW := jsonb_populate_record(NEW, v_reset);

  if NEW.lead_status is null or NEW.lead_status not in ('new', 'incomplete') then
    NEW.lead_status := 'new';
  end if;

  return NEW;
end;
$$;

revoke all on function public.reset_public_registration_internal_columns() from public;

drop trigger if exists a_reset_public_registration_internal_columns on public.registrations;
create trigger a_reset_public_registration_internal_columns
  before insert on public.registrations
  for each row execute function public.reset_public_registration_internal_columns();
