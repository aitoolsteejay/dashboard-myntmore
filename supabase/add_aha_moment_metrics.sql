-- Run once in the Supabase SQL Editor.
-- Adds weekly `aha_moments` jsonb columns for TJ Personal Brand, MM Company Content,
-- and Sales & Outreach; activates Client Content/Lead Gen Aha Moment metrics (C45, L31)
-- on existing client_settings allowlists; and seeds default monthly targets of 2.
-- Safe to re-run.

BEGIN;

ALTER TABLE myntmore.tj_weekly_data
  ADD COLUMN IF NOT EXISTS aha_moments jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE myntmore.mm_weekly_data
  ADD COLUMN IF NOT EXISTS aha_moments jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE myntmore.sales_weekly_data
  ADD COLUMN IF NOT EXISTS aha_moments jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Ensure clients with an explicit allowlist snapshot also get C45 (Content Aha Moments)
-- and L31 (Lead Gen Aha Moments). Clients with NULL already receive every catalog metric.
UPDATE myntmore.client_settings
SET active_content_metrics = (
  SELECT array_agg(DISTINCT id)
  FROM unnest(active_content_metrics || ARRAY['C45']) AS id
)
WHERE active_content_metrics IS NOT NULL
  AND NOT ('C45' = ANY(active_content_metrics));

UPDATE myntmore.client_settings
SET active_leadgen_metrics = (
  SELECT array_agg(DISTINCT id)
  FROM unnest(active_leadgen_metrics || ARRAY['L31']) AS id
)
WHERE active_leadgen_metrics IS NOT NULL
  AND NOT ('L31' = ANY(active_leadgen_metrics));

-- Seed default monthly targets of 2 for the current IST month (only where unset).
INSERT INTO myntmore.targets (client_id, metric_id, target_type, period, target_value)
SELECT c.id, m.metric_id, 'monthly', to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM'), 2
FROM myntmore.clients c
CROSS JOIN (VALUES ('C45'), ('L31')) AS m(metric_id)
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
FROM (VALUES ('TJA01'), ('TJA02'), ('MMH01'), ('MMH02'), ('SO59'), ('SO60')) AS m(metric_id)
WHERE NOT EXISTS (
  SELECT 1 FROM myntmore.targets t
  WHERE t.client_id IS NULL
    AND t.metric_id = m.metric_id
    AND t.target_type = 'monthly'
    AND t.period = to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM')
);

NOTIFY pgrst, 'reload schema';

COMMIT;
