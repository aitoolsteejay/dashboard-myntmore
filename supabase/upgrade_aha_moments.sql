-- Upgrade Aha Moments to support the entire dashboard (Clients, TJ Personal Brand,
-- MM Company Content, and Sales & Outreach), separate Content vs Lead Gen
-- categories, month tracking, and default monthly targets of 2 per category.
-- Safe to run multiple times in the Supabase SQL Editor.

BEGIN;

-- 1. Allow company-wide (non-client) aha moments by making client_id nullable.
ALTER TABLE myntmore.aha_moments
  ALTER COLUMN client_id DROP NOT NULL;

-- 2. Add scope (client | tj | mm | sales), category (content | leadgen), and month (YYYY-MM).
ALTER TABLE myntmore.aha_moments
  ADD COLUMN IF NOT EXISTS scope text NOT NULL DEFAULT 'client',
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'content',
  ADD COLUMN IF NOT EXISTS month text;

-- Backfill month for any existing rows using IST (Asia/Kolkata).
UPDATE myntmore.aha_moments
SET month = to_char(created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM')
WHERE month IS NULL;

ALTER TABLE myntmore.aha_moments
  ALTER COLUMN month SET DEFAULT to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM'),
  ALTER COLUMN month SET NOT NULL;

-- 3. Enforce valid scope/category/client_id combinations.
ALTER TABLE myntmore.aha_moments
  DROP CONSTRAINT IF EXISTS aha_moments_scope_check,
  ADD CONSTRAINT aha_moments_scope_check CHECK (scope IN ('client', 'tj', 'mm', 'sales'));

ALTER TABLE myntmore.aha_moments
  DROP CONSTRAINT IF EXISTS aha_moments_category_check,
  ADD CONSTRAINT aha_moments_category_check CHECK (category IN ('content', 'leadgen'));

ALTER TABLE myntmore.aha_moments
  DROP CONSTRAINT IF EXISTS aha_moments_scope_client_check,
  ADD CONSTRAINT aha_moments_scope_client_check CHECK (
    (scope = 'client' AND client_id IS NOT NULL)
    OR (scope IN ('tj', 'mm', 'sales') AND client_id IS NULL)
  );

CREATE INDEX IF NOT EXISTS aha_moments_scope_client_cat_month_idx
  ON myntmore.aha_moments (scope, client_id, category, month);

-- 4. Ensure internal members/admins can read/write all scopes, while portal clients
-- only ever read their own client_id rows (client_id IS NULL stays hidden).
DROP POLICY IF EXISTS "Admins manage aha moments" ON myntmore.aha_moments;
DROP POLICY IF EXISTS "Clients read their aha moments" ON myntmore.aha_moments;
DROP POLICY IF EXISTS aha_moments_internal_all ON myntmore.aha_moments;
DROP POLICY IF EXISTS aha_moments_portal_own_read ON myntmore.aha_moments;

CREATE POLICY aha_moments_internal_all
  ON myntmore.aha_moments FOR ALL TO authenticated
  USING (myntmore.is_internal_user())
  WITH CHECK (myntmore.is_internal_user());

CREATE POLICY aha_moments_portal_own_read
  ON myntmore.aha_moments FOR SELECT TO authenticated
  USING (myntmore.is_own_client(client_id));

-- 5. Seed default monthly target of 2 for both Content and Lead Gen Aha Moments
-- across all active clients and company-wide sections for the current IST month.
INSERT INTO myntmore.targets (client_id, metric_id, target_type, period, target_value)
SELECT c.id, m.metric_id, 'monthly', to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM'), 2
FROM myntmore.clients c
CROSS JOIN (VALUES ('AHA_CONTENT'), ('AHA_LEADGEN')) AS m(metric_id)
WHERE c.status = 'active'
  AND NOT EXISTS (
    SELECT 1 FROM myntmore.targets t
    WHERE t.client_id = c.id
      AND t.metric_id = m.metric_id
      AND t.target_type = 'monthly'
      AND t.period = to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM')
  );

INSERT INTO myntmore.targets (client_id, metric_id, target_type, period, target_value)
SELECT NULL, m.metric_id, 'monthly', to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM'), 2
FROM (
  VALUES
    ('TJ_AHA_CONTENT'),
    ('TJ_AHA_LEADGEN'),
    ('MM_AHA_CONTENT'),
    ('MM_AHA_LEADGEN'),
    ('SALES_AHA_CONTENT'),
    ('SALES_AHA_LEADGEN')
) AS m(metric_id)
WHERE NOT EXISTS (
  SELECT 1 FROM myntmore.targets t
  WHERE t.client_id IS NULL
    AND t.metric_id = m.metric_id
    AND t.target_type = 'monthly'
    AND t.period = to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM')
);

NOTIFY pgrst, 'reload schema';

COMMIT;
