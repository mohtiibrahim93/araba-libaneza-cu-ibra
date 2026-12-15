-- Why a free trial was not booked after the card was saved (audit, 15 Dec
-- 2026). stripe-webhook books the trial once the card is saved; when
-- booking-create refuses (the time was taken while the visitor was on Stripe,
-- or the trial was already used) it records the refusal code here, so the
-- page the visitor lands on (/proba-confirmata, via get-checkout-session) can
-- say "that time was taken, pick another" instead of "booked". Cleared when
-- a trial booking succeeds.
ALTER TABLE public.registrations
  ADD COLUMN IF NOT EXISTS trial_booking_error text;

COMMENT ON COLUMN public.registrations.trial_booking_error IS
  '"<booking-create refusal code>:<Stripe session id>" (conflict, trial_used, …) when the webhook could not book the free trial after the card was saved; null otherwise.';
