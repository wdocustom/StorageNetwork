-- ════════════════════════════════════════════════════════════════════════
-- 173 — Tote manager (business add-on) + customer move inventory
--
-- Totes: every physical tote a rental business owns gets a code that is
-- unique across the whole platform. Codes come from ONE global sequence
-- (tote_code_serial_seq), so two businesses — any city — can never be
-- issued the same number; the app turns the serial into a short code with a
-- one-to-one scramble + check character (src/lib/tote-codes.ts), and the
-- UNIQUE constraints below are the final guard. Codes are never reused:
-- a retired tote keeps its code, and a swapped-out code moves to
-- tote_code_history (still unique against live codes, via the trigger).
--
-- Add-on: the tote manager is $25/mo on top of the plan
-- (tote_businesses.totes_addon_status, synced from its own subscription).
--
-- Moves: a customer pays $5 once per move to inventory their totes. The
-- move owns the totes they scan in; while a tote is in their move, its
-- contents are visible only with the move's access token (stored hashed).
-- ════════════════════════════════════════════════════════════════════════

CREATE SEQUENCE IF NOT EXISTS public.tote_code_serial_seq START 1 INCREMENT 1 NO CYCLE;

-- Allocate n serials in one call (the app encodes them). SECURITY DEFINER so
-- the service role is the only caller that matters; no public grant.
CREATE OR REPLACE FUNCTION public.allocate_tote_serials(n int)
RETURNS SETOF bigint
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT nextval('public.tote_code_serial_seq') FROM generate_series(1, LEAST(GREATEST(n, 1), 500));
$$;
REVOKE ALL ON FUNCTION public.allocate_tote_serials(int) FROM PUBLIC, anon, authenticated;

ALTER TABLE public.tote_businesses
  ADD COLUMN IF NOT EXISTS totes_addon_status text NOT NULL DEFAULT 'none'
    CHECK (totes_addon_status IN ('none', 'trialing', 'active', 'past_due', 'canceled')),
  ADD COLUMN IF NOT EXISTS totes_subscription_id text;

CREATE TABLE IF NOT EXISTS public.totes (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id  uuid NOT NULL REFERENCES public.tote_businesses(id) ON DELETE CASCADE,
  serial       bigint NOT NULL UNIQUE,
  code         text   NOT NULL UNIQUE CHECK (code ~ '^[0-9A-HJKMNP-TV-Z]{7}$'),
  label        text CHECK (label IS NULL OR char_length(label) <= 40),
  notes        text CHECK (notes IS NULL OR char_length(notes) <= 300),
  -- available: on the shelf · out: with a customer · retired: gone for good
  status       text NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'out', 'retired')),
  booking_id   uuid REFERENCES public.tote_business_bookings(id) ON DELETE SET NULL,
  retired_at   timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_totes_business ON public.totes (business_id, status, created_at);
ALTER TABLE public.totes ENABLE ROW LEVEL SECURITY;

-- Codes a tote used to carry (swapped out). Scanning one says it's retired.
CREATE TABLE IF NOT EXISTS public.tote_code_history (
  code        text PRIMARY KEY CHECK (code ~ '^[0-9A-HJKMNP-TV-Z]{7}$'),
  serial      bigint NOT NULL UNIQUE,
  tote_id     uuid NOT NULL REFERENCES public.totes(id) ON DELETE CASCADE,
  retired_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.tote_code_history ENABLE ROW LEVEL SECURITY;

-- A code (or serial) may exist in only one of the two tables, ever.
CREATE OR REPLACE FUNCTION public.tote_code_not_reused()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_TABLE_NAME = 'totes' THEN
    IF EXISTS (SELECT 1 FROM public.tote_code_history h WHERE h.code = NEW.code OR h.serial = NEW.serial) THEN
      RAISE EXCEPTION 'tote code % was already used', NEW.code USING ERRCODE = 'unique_violation';
    END IF;
  ELSE
    IF EXISTS (SELECT 1 FROM public.totes t WHERE (t.code = NEW.code OR t.serial = NEW.serial) AND t.id <> NEW.tote_id) THEN
      RAISE EXCEPTION 'tote code % is in use', NEW.code USING ERRCODE = 'unique_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_totes_code_not_reused ON public.totes;
CREATE TRIGGER trg_totes_code_not_reused BEFORE INSERT OR UPDATE OF code, serial ON public.totes
  FOR EACH ROW EXECUTE FUNCTION public.tote_code_not_reused();
DROP TRIGGER IF EXISTS trg_tote_code_history_not_reused ON public.tote_code_history;
CREATE TRIGGER trg_tote_code_history_not_reused BEFORE INSERT ON public.tote_code_history
  FOR EACH ROW EXECUTE FUNCTION public.tote_code_not_reused();

-- ── Customer moves ($5 once per move) ──
CREATE TABLE IF NOT EXISTS public.tote_moves (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email               text NOT NULL,
  -- sha256 of the access token (the raw token lives only in the customer's
  -- cookie and their access email)
  access_token_hash   text NOT NULL UNIQUE,
  -- The raw token, kept only until the access-link email is sent after
  -- payment, then cleared.
  pending_access_token text,
  business_id         uuid REFERENCES public.tote_businesses(id) ON DELETE SET NULL,
  stripe_session_id   text UNIQUE,
  amount_cents        int  NOT NULL DEFAULT 0,
  paid_at             timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.tote_moves ENABLE ROW LEVEL SECURITY;

-- Totes in a move. A tote is in at most one move at a time (released_at
-- set when the business takes it back).
CREATE TABLE IF NOT EXISTS public.tote_move_totes (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  move_id      uuid NOT NULL REFERENCES public.tote_moves(id) ON DELETE CASCADE,
  tote_id      uuid NOT NULL REFERENCES public.totes(id) ON DELETE CASCADE,
  nickname     text CHECK (nickname IS NULL OR char_length(nickname) <= 40),
  room         text CHECK (room IS NULL OR char_length(room) <= 40),
  claimed_at   timestamptz NOT NULL DEFAULT now(),
  released_at  timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_tote_move_totes_active ON public.tote_move_totes (tote_id) WHERE released_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_tote_move_totes_move ON public.tote_move_totes (move_id);
ALTER TABLE public.tote_move_totes ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.tote_move_items (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  move_tote_id   uuid NOT NULL REFERENCES public.tote_move_totes(id) ON DELETE CASCADE,
  name           text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  quantity       int  NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 999),
  category       text,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tote_move_items_tote ON public.tote_move_items (move_tote_id);
ALTER TABLE public.tote_move_items ENABLE ROW LEVEL SECURITY;
