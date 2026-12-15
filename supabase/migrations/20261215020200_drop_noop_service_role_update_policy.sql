-- Drop the policy "Service role can update payment status"
-- (20260420023001). It never did anything: the service role bypasses row
-- level security, so a policy granted TO service_role is never consulted,
-- and its condition (stripe_session_id is not null) suggested a limit that
-- did not exist. No other role gets UPDATE through it. Can run again.
drop policy if exists "Service role can update payment status" on public.registrations;
