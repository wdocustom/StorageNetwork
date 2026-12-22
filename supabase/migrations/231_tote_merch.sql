-- A business's merch on its storefront (src/lib/tote-merch.ts): title, a
-- line about it, items with prices, and how to order (email or order form).
-- Ordering through a print supplier comes later.
alter table public.tote_businesses add column if not exists merch jsonb;
