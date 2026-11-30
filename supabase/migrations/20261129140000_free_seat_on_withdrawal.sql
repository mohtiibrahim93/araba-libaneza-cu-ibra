-- A withdrawal or cancellation frees the seat (owner, 29 Nov 2026).
--
-- A student who withdraws (within the 14 days) or cancels (after them) with
-- the buttons in "Contul meu" sends a cancellation_requests row. Until now
-- that row changed nothing about the group's size: the seat stayed taken by
-- the unpaid sign-up's hold or by the paid student, so "6 locuri libere"
-- stayed at 5 after the withdrawal. From now on a sign-up with a withdrawal
-- or cancellation request no longer takes a seat, while the request is open
-- and after the owner has handled it: unpaid sign-ups are freed at once,
-- paid ones too (it only matters while others can still join; the public
-- picker and the registration check are the ones that read this count).
--
-- A move request (kind 'transfer') keeps the seat: the student is still in
-- the group until the owner moves them. cancellation_requests has no
-- "rejected" or "undone" state (a request is open, or handled by the
-- owner), so every withdrawal or cancellation request counts.
--
-- Nothing else changes: the same function as 20261103090000, with one more
-- condition. Its callers (get_cohort_signup_counts, hold_group_seat,
-- require_public_registration_group, the admin's move-to-group check and
-- the over-capacity alert) all see the freed seat.

create or replace function public.cohort_seats_taken(p_cohort uuid, p_exclude uuid default null)
returns bigint language sql stable security definer set search_path = public as $$
  select
    (select count(*) from public.registrations r
      where r.cohort_id = p_cohort
        and r.canceled_at is null
        and coalesce(r.payment_status, '') <> 'refunded'
        and not exists (
          select 1 from public.cancellation_requests q
           where q.registration_id = r.id
             and q.kind in ('withdrawal', 'cancellation'))
        and (r.payment_status in ('paid', 'free')
             or r.lead_status in ('qualified', 'converted')
             or (r.seat_hold_until > now() and r.id is distinct from p_exclude)))
    + coalesce((select c.manual_offset from public.group_cohorts c where c.id = p_cohort), 0)
    + coalesce((select sum(m.count) from public.manual_signups m where m.cohort_id = p_cohort), 0);
$$;
revoke all on function public.cohort_seats_taken(uuid, uuid) from public, anon, authenticated;
grant execute on function public.cohort_seats_taken(uuid, uuid) to service_role;
