-- Objects the hosted project has that no migration creates.
--
-- The live database got these from the Lovable platform (its managed email
-- queue), not from supabase/migrations/, yet later migrations ALTER, REVOKE
-- or GRANT on them. A fresh database therefore cannot replay the folder on
-- its own. The e2e workflow (and only it) runs this file first, on the
-- throwaway local stack, then every migration in order. Stubs only: the
-- edge functions never call these (email goes through the managed API).
--
-- Never applied to the live project.

CREATE OR REPLACE FUNCTION public.enqueue_email(queue_name text, payload jsonb)
RETURNS bigint LANGUAGE sql AS $$ SELECT NULL::bigint $$;
CREATE OR REPLACE FUNCTION public.read_email_batch(queue_name text, batch_size integer, vt integer)
RETURNS TABLE(msg_id bigint, read_ct integer, message jsonb) LANGUAGE sql AS $$ SELECT NULL::bigint, NULL::integer, NULL::jsonb WHERE false $$;
CREATE OR REPLACE FUNCTION public.delete_email(queue_name text, message_id bigint)
RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE OR REPLACE FUNCTION public.move_to_dlq(source_queue text, dlq_name text, message_id bigint, payload jsonb)
RETURNS bigint LANGUAGE sql AS $$ SELECT NULL::bigint $$;
CREATE OR REPLACE FUNCTION public.email_queue_dispatch()
RETURNS void LANGUAGE sql AS $$ SELECT $$;
CREATE OR REPLACE FUNCTION public.email_queue_wake()
RETURNS void LANGUAGE sql AS $$ SELECT $$;

-- The managed email log (src/integrations/supabase/types.ts, email_send_log).
-- managed-email.ts writes to it; in CI no email is sent, so it stays empty.
CREATE TABLE IF NOT EXISTS public.email_send_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  message_id text,
  template_name text NOT NULL,
  recipient_email text NOT NULL,
  status text NOT NULL,
  error_message text,
  metadata jsonb
);
ALTER TABLE public.email_send_log ENABLE ROW LEVEL SECURITY;
