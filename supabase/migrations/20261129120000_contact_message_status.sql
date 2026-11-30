-- Contact form: remember whether the two emails it sends really went out.
--
-- Until now a message was saved and its email was fire-and-forget: nothing
-- recorded whether the school was notified or the visitor got a confirmation.
-- Each email now has its own outcome, so the admin can see a failed one and
-- send it again. No other table changes.
--
-- The form no longer writes to the table from the browser: it posts to the
-- site's /api/public/contact route, which inserts with the service role
-- (rate-limited there) and then fills in these columns. The anonymous INSERT
-- path from 23 September 2026 (policy "Anyone can send a contact message" and
-- the INSERT grant to anon and authenticated) is unused, and left open it
-- would let anyone write rows, status columns included, straight into the
-- admin's "Mesaje" list without the route's checks. Both go; the service role
-- keeps its own grant and bypasses RLS.

ALTER TABLE public.contact_messages
  ADD COLUMN IF NOT EXISTS notify_status text,
  ADD COLUMN IF NOT EXISTS notify_error text,
  ADD COLUMN IF NOT EXISTS notified_at timestamptz,
  ADD COLUMN IF NOT EXISTS confirm_status text,
  ADD COLUMN IF NOT EXISTS confirm_error text,
  ADD COLUMN IF NOT EXISTS confirmed_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'contact_messages_notify_status_chk'
       AND conrelid = 'public.contact_messages'::regclass
  ) THEN
    ALTER TABLE public.contact_messages
      ADD CONSTRAINT contact_messages_notify_status_chk
      CHECK (notify_status IS NULL OR notify_status IN ('pending', 'sent', 'failed', 'suppressed'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'contact_messages_notify_error_len'
       AND conrelid = 'public.contact_messages'::regclass
  ) THEN
    ALTER TABLE public.contact_messages
      ADD CONSTRAINT contact_messages_notify_error_len
      CHECK (notify_error IS NULL OR char_length(notify_error) <= 500);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'contact_messages_confirm_status_chk'
       AND conrelid = 'public.contact_messages'::regclass
  ) THEN
    ALTER TABLE public.contact_messages
      ADD CONSTRAINT contact_messages_confirm_status_chk
      CHECK (confirm_status IS NULL OR confirm_status IN ('pending', 'sent', 'failed', 'suppressed'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'contact_messages_confirm_error_len'
       AND conrelid = 'public.contact_messages'::regclass
  ) THEN
    ALTER TABLE public.contact_messages
      ADD CONSTRAINT contact_messages_confirm_error_len
      CHECK (confirm_error IS NULL OR char_length(confirm_error) <= 500);
  END IF;
END $$;

DROP POLICY IF EXISTS "Anyone can send a contact message" ON public.contact_messages;
REVOKE INSERT ON public.contact_messages FROM anon, authenticated;

-- The per-IP trigger from 20260923151152 read x-forwarded-for from the request.
-- Visitors can no longer insert (above); every insert now comes from the site
-- server's /api/public/contact route, so that header is the server's own
-- address and the trigger would cap the whole site at 5 messages an hour. The
-- route already limits each visitor by IP and by email before inserting.
DROP TRIGGER IF EXISTS trg_contact_message_rate_limit ON public.contact_messages;
