-- Contact form: remember whether the two emails it sends really went out.
--
-- Until now a message was saved and its email was fire-and-forget: nothing
-- recorded whether the school was notified or the visitor got a confirmation.
-- Each email now has its own outcome, so the admin can see a failed one and
-- send it again. No other table changes; RLS stays as it is (the form's anon
-- INSERT policy requires handled_at IS NULL and source = 'contact_page', and
-- the new columns default to NULL, so it still passes).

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
