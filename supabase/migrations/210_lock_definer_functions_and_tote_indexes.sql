-- ═══════════════════════════════════════════════════════════════════════════
-- Migration 210: Lock down SECURITY DEFINER functions + tote FK indexes
--
-- 1. These functions run with the owner's rights, bypassing row level
--    security, and were executable by anyone holding the public (anon) key
--    via /rest/v1/rpc/…: raise any installer's tote stock, spend a realtor's
--    tote balance on gifts, run the crediting steps, read commissions.
--    The app only calls them from the server with the service role, so
--    only the service role keeps EXECUTE.
-- 2. Indexes on tote foreign keys that had none (joins and deletes on the
--    parent row scan the whole child table without them).
-- ═══════════════════════════════════════════════════════════════════════════

DO $$
DECLARE
  fn text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'public.increment_installer_tote_stock(uuid, integer)',
    'public.dispatch_inventory_tote_gift(uuid, text, text, text, text, text, integer, integer, integer, integer, text)',
    'public.credit_realtor_tote_purchase(text, text)',
    'public.credit_realtor_referral(uuid)',
    'public.calculate_partner_commission(uuid)'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', fn);
  END LOOP;
END $$;

-- calculate_partner_commission also had no fixed search_path
ALTER FUNCTION public.calculate_partner_commission(uuid) SET search_path = public;

CREATE INDEX IF NOT EXISTS idx_tote_business_bookings_package_id ON public.tote_business_bookings (package_id);
CREATE INDEX IF NOT EXISTS idx_tote_code_history_tote_id ON public.tote_code_history (tote_id);
CREATE INDEX IF NOT EXISTS idx_tote_damage_charges_booking_id ON public.tote_damage_charges (booking_id);
CREATE INDEX IF NOT EXISTS idx_tote_moves_business_id ON public.tote_moves (business_id);
CREATE INDEX IF NOT EXISTS idx_tote_network_earnings_business_id ON public.tote_network_earnings (business_id);
CREATE INDEX IF NOT EXISTS idx_tote_network_invites_business_id ON public.tote_network_invites (business_id);
CREATE INDEX IF NOT EXISTS idx_tote_rental_gifts_package_id ON public.tote_rental_gifts (package_id);
CREATE INDEX IF NOT EXISTS idx_tote_rental_gifts_recipient_user_id ON public.tote_rental_gifts (recipient_user_id);
CREATE INDEX IF NOT EXISTS idx_totes_booking_id ON public.totes (booking_id);
CREATE INDEX IF NOT EXISTS idx_totes_last_booking_id ON public.totes (last_booking_id);
