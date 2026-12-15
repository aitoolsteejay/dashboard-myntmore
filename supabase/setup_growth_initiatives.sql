-- Run once in the Supabase SQL Editor (safe to re-run).
-- Ensures every internal team member can view, add, edit, and delete Growth Initiatives,
-- and clears any legacy status CHECK constraint that might block To Do / In Progress / Complete.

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
      AND pg_get_constraintdef(oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE myntmore.growth_initiatives DROP CONSTRAINT IF EXISTS %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE myntmore.growth_initiatives
  DROP CONSTRAINT IF EXISTS growth_initiatives_stage_check;

ALTER TABLE myntmore.growth_initiatives
  ALTER COLUMN status SET DEFAULT 'todo';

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
