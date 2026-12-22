-- How our finder's comment ended, and what it said: it pointed the person
-- to the business ('business', so the business follows up) or brought them
-- to Storage Network's DMs ('dms', we keep talking and hand off when ready).
ALTER TABLE max_leads ADD COLUMN IF NOT EXISTS reply_via text CHECK (reply_via IN ('dms', 'business'));
ALTER TABLE max_leads ADD COLUMN IF NOT EXISTS reply_text text;
