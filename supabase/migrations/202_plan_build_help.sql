-- "Text a builder": build help for DIY plan buyers, on their build page.
--
-- A buyer asks a question from /plans/build (their purchase token is the
-- key). The AI answers first from their own plan; when it can't, or the
-- buyer asks for a person, the thread waits for the owner, who gets a text
-- and replies from /dashboard/admin/plan-help. The buyer gets an email when
-- the owner answers.
--
-- One thread per purchase. status:
--   ai             answered by the AI so far
--   waiting_owner  handed to the owner, not answered yet
--   owner_replied  the owner answered last
--   closed         marked done by the owner (a new question reopens it)
--
-- RLS stays on with no policies: only server actions read and write these,
-- after checking the purchase token or that the user is an admin.

CREATE TABLE IF NOT EXISTS public.plan_help_threads (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  access_token    uuid        NOT NULL UNIQUE
                              REFERENCES public.public_plan_purchases(access_token) ON DELETE CASCADE,
  email           text        NOT NULL,
  status          text        NOT NULL DEFAULT 'ai'
                              CHECK (status IN ('ai', 'waiting_owner', 'owner_replied', 'closed')),
  last_message_at timestamptz NOT NULL DEFAULT now(),
  owner_alerted_at timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS plan_help_threads_status_idx
  ON public.plan_help_threads (status, last_message_at DESC);

CREATE TABLE IF NOT EXISTS public.plan_help_messages (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id  uuid        NOT NULL REFERENCES public.plan_help_threads(id) ON DELETE CASCADE,
  role       text        NOT NULL CHECK (role IN ('buyer', 'ai', 'owner')),
  body       text        NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  -- Where the buyer was when they asked, e.g. "Module A · Build the Ladder Frames"
  context    text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS plan_help_messages_thread_idx
  ON public.plan_help_messages (thread_id, created_at);

ALTER TABLE public.plan_help_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_help_messages ENABLE ROW LEVEL SECURITY;
