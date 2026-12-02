-- The catch-up fee (owner, 2 Dec 2026).
--
-- A student already in a group who misses lessons WITHOUT a good reason pays
-- 200 lei once (CATCH_UP_FEE_LEI in supabase/functions/_shared/prices.ts),
-- which covers catching up all the missed material with the teacher,
-- unlimited hours, until the course ends. Lessons missed for a good reason
-- ("absență motivată", lesson_excusals) are made up free: no fee.
--
-- The fee is NOT a payment_status value and never changes payment_status or
-- the months: payment_status tracks the sign-up's own money (AGENTS.md). It
-- has its own state here, like the trial's no-show fee (no_show_fee_status):
--
--   null      nothing owed (the usual case)
--   owed      the owner marked "Recuperare 200 lei de plătit"
--   paid      received: by card on the site (the Stripe webhook) or in cash /
--             by bank transfer, recorded by the owner
--   waived    the owner cancelled the mark; nothing is owed
--   refunded  a card payment of it was refunded in full (Stripe)
--
-- The money itself is one registration_payments row of kind 'catch_up': no
-- months (it pays for no month of the course), method card_online (stripe_ref
-- = the PaymentIntent, unique, so a redelivered event records nothing twice),
-- cash or transfer. It counts as money received (_shared/money-received.ts).
--
-- Additive: new nullable columns and one more accepted kind; no row changes.

alter table public.registrations
  add column if not exists catch_up_fee_status text,
  add column if not exists catch_up_fee_owed_at timestamptz,
  add column if not exists catch_up_fee_paid_at timestamptz,
  add column if not exists catch_up_fee_waived_at timestamptz;

alter table public.registrations
  drop constraint if exists registrations_catch_up_fee_status_check;
alter table public.registrations
  add constraint registrations_catch_up_fee_status_check
    check (
      catch_up_fee_status is null
      or catch_up_fee_status in ('owed', 'paid', 'waived', 'refunded')
    );

comment on column public.registrations.catch_up_fee_status is
  'Catch-up fee for lessons missed without a good reason: null, owed, paid, waived or refunded. Never part of payment_status.';
comment on column public.registrations.catch_up_fee_owed_at is
  'When the owner last marked the catch-up fee as owed.';
comment on column public.registrations.catch_up_fee_paid_at is
  'When the catch-up fee was received (card on the site, cash or transfer).';
comment on column public.registrations.catch_up_fee_waived_at is
  'When the owner cancelled the catch-up fee mark.';

-- One more kind of payment row: the catch-up fee. It covers no month.
alter table public.registration_payments
  drop constraint if exists registration_payments_kind_check,
  drop constraint if exists registration_payments_catch_up_check;

alter table public.registration_payments
  add constraint registration_payments_kind_check
    check (kind in ('month', 'full', 'credit', 'catch_up')),
  add constraint registration_payments_catch_up_check
    check (
      kind <> 'catch_up'
      or (
        month_from is null
        and month_to is null
        and method in ('card_online', 'cash', 'transfer')
      )
    );

comment on column public.registration_payments.kind is
  'month, full, credit (a month granted free, no money) or catch_up (the catch-up fee: money, no month).';
