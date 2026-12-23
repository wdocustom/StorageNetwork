-- Lead packs: who made it (Grokbot, or Gemini for a business's first free
-- pack), the website and area it's for, and the business once they sign up,
-- so Grokbot can pick up where the first pack left off
-- (GET /api/max-leads/packs).
alter table tote_lead_packs
  add column if not exists source text not null default 'grokbot' check (source in ('grokbot', 'gemini', 'admin')),
  add column if not exists website text,
  add column if not exists area text,
  add column if not exists business_id uuid references tote_businesses(id) on delete set null;

create index if not exists tote_lead_packs_created_idx on tote_lead_packs (created_at desc);
