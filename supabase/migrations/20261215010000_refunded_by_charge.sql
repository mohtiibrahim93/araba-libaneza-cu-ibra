-- Audit 14 Dec 2026, A8: refunded_amount was overwritten by each
-- charge.refunded event with that one charge's amount, so a second refunded
-- charge (another month of a subscription) erased the first. The webhook now
-- keeps each charge's own refunded total here ({"ch_...": bani}) and writes
-- refunded_amount as their sum. Order-safe and idempotent: a charge's
-- amount_refunded only grows, and the larger value is kept.
alter table public.registrations
  add column if not exists refunded_by_charge jsonb not null default '{}'::jsonb;

comment on column public.registrations.refunded_by_charge is
  'Per Stripe charge id, the amount refunded on it (bani). refunded_amount = sum. Written by stripe-webhook (charge.refunded).';
