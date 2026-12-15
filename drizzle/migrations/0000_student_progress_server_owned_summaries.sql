-- Browser game state may sync between a student's own devices, but scores and
-- placement are self-reported and must not be written as staff-facing results.
-- Keep the existing owner-only RLS policies and account deletion behaviour.
revoke insert, update on public.student_progress from authenticated;

grant insert (user_id, email, state, updated_at)
  on public.student_progress to authenticated;
grant update (email, state, updated_at)
  on public.student_progress to authenticated;

comment on column public.student_progress.placement is
  'DEPRECATED: browser-supplied self-assessment; not a staff-trusted placement.';
comment on column public.student_progress.xp is
  'DEPRECATED: browser-supplied game score; not a staff-trusted assessment.';
comment on column public.student_progress.rounds is
  'DEPRECATED: browser-supplied game score; not a staff-trusted assessment.';
comment on column public.student_progress.items_seen is
  'DEPRECATED: browser-supplied game score; not a staff-trusted assessment.';
comment on column public.student_progress.last_played_at is
  'DEPRECATED: browser-supplied activity timestamp; not staff-verified activity.';
