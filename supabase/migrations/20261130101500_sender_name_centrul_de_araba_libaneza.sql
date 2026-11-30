-- Every email the site sends shows the sender name "Centrul de Arabă Libaneză"
-- (owner, 30 November 2026).
--
-- The four registration confirmations take their sender from this row (Admin →
-- Setări → "Nume expeditor"), not from the code, and the row still holds the
-- name it was created with in 20260429202955. Only that untouched default is
-- replaced: a name the owner typed in the admin stays as it is. The sender
-- address is not changed.
update public.email_confirmation_settings
  set sender_name = 'Centrul de Arabă Libaneză'
  where id = 1
    and sender_name = 'Arabă Libaneză cu Ibra';

alter table public.email_confirmation_settings
  alter column sender_name set default 'Centrul de Arabă Libaneză';
