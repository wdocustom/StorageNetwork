-- ═══════════════════════════════════════════════════════════════════════════
-- Migration 170: referral partner logins get no installer profile
--
-- Migration 168 intended partners to have NO profiles row ("a profile would
-- put them in installer queries (digests, matching, leaderboards)"), but the
-- on_auth_user_created trigger (handle_new_user) inserts a profiles row for
-- every auth user. A partner invited by an installer therefore landed in
-- every installer email: the onboarding drip ("Your custom QR code is
-- ready", First Sale Playbook, Scarcity), the weekly digest, the feedback
-- call invite and feature announcements.
--
-- 1. handle_new_user skips logins created for a referral partner
--    (findOrCreatePartnerLogin sets user_metadata.referral_partner = true).
--    Installer signup still works for such a person later: onboarding
--    upserts its own profiles row.
-- 2. Remove the empty profiles rows already created for invite-created
--    partner logins. Only rows that are still blank (no business name,
--    portfolio slug, Pro or Stripe) and referenced by nothing are removed, so
--    someone who has since become an installer keeps their profile.
--
-- Partner portal code never reads the partner's own profile (it reads the
-- installer's), and re-invites find the login via referral_partner_accounts.
-- Idempotent.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- Referral partners are not installers (migration 168).
  if coalesce(new.raw_user_meta_data ->> 'referral_partner', '') = 'true' then
    return new;
  end if;
  insert into public.profiles (id, email)
  values (new.id, new.email);
  return new;
end;
$function$;

DELETE FROM public.profiles p
USING public.referral_partner_accounts a
WHERE a.user_id = p.id
  AND a.created_by_invite = true
  AND p.business_name IS NULL
  AND p.slug IS NULL
  AND coalesce(p.is_pro, false) = false
  AND p.stripe_account_id IS NULL
  AND NOT EXISTS (SELECT 1 FROM public.leads l WHERE l.installer_id = p.id OR l.referring_installer_id = p.id)
  AND NOT EXISTS (SELECT 1 FROM public.referral_partners rp WHERE rp.installer_id = p.id);
