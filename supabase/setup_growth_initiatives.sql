-- Run once in the Supabase SQL Editor (optional, safe to re-run).
-- Ensures every internal team member can view, add, edit, and delete Growth Initiatives,
-- and drops legacy CHECK constraints on status/category/estimated_effort/estimated_impact.

BEGIN;

DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'myntmore.growth_initiatives'::regclass
      AND contype = 'c'
  LOOP
    EXECUTE format('ALTER TABLE myntmore.growth_initiatives DROP CONSTRAINT IF EXISTS %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE myntmore.growth_initiatives ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "internal_team_access" ON myntmore.growth_initiatives;
CREATE POLICY "internal_team_access"
  ON myntmore.growth_initiatives
  FOR ALL
  TO authenticated
  USING (myntmore.is_internal_user())
  WITH CHECK (myntmore.is_internal_user());

NOTIFY pgrst, 'reload schema';

COMMIT;
