-- Run once in the Supabase SQL Editor (optional, safe to re-run).
-- Seeds weekly (8000) and monthly (32000) Cold Emailing targets in myntmore.targets:
--   1) Sales & Outreach SO61 ("Targets Achieved - 32000")
--   2) Client L32 ("Cold Emails Sent (Week)") for Manikandan and TJ / Tejas

BEGIN;

-- Current IST week start (Monday) and IST month (YYYY-MM)
WITH periods AS (
  SELECT
    to_char(date_trunc('week', now() AT TIME ZONE 'Asia/Kolkata')::date, 'YYYY-MM-DD') AS week_start,
    to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') AS month_key
)
INSERT INTO myntmore.targets (client_id, metric_id, target_type, period, target_value)
SELECT NULL, 'SO61', 'weekly', p.week_start, 8000
FROM periods p
WHERE NOT EXISTS (
  SELECT 1 FROM myntmore.targets t
  WHERE t.client_id IS NULL AND t.metric_id = 'SO61' AND t.target_type = 'weekly' AND t.period = p.week_start
);

WITH periods AS (
  SELECT
    to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') AS month_key
)
INSERT INTO myntmore.targets (client_id, metric_id, target_type, period, target_value)
SELECT NULL, 'SO61', 'monthly', p.month_key, 32000
FROM periods p
WHERE NOT EXISTS (
  SELECT 1 FROM myntmore.targets t
  WHERE t.client_id IS NULL AND t.metric_id = 'SO61' AND t.target_type = 'monthly' AND t.period = p.month_key
);

WITH periods AS (
  SELECT
    to_char(date_trunc('week', now() AT TIME ZONE 'Asia/Kolkata')::date, 'YYYY-MM-DD') AS week_start,
    to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') AS month_key
)
INSERT INTO myntmore.targets (client_id, metric_id, target_type, period, target_value)
SELECT c.id, 'L32', 'weekly', p.week_start, 8000
FROM myntmore.clients c
CROSS JOIN periods p
WHERE (
  lower(trim(c.name)) LIKE '%manikandan%'
  OR lower(trim(c.name)) = 'tj'
  OR lower(trim(c.name)) LIKE 'tj %'
  OR lower(trim(c.name)) LIKE '%tejas%'
  OR lower(coalesce(c.company, '')) LIKE '%tj personal%'
)
  AND NOT EXISTS (
    SELECT 1 FROM myntmore.targets t
    WHERE t.client_id = c.id AND t.metric_id = 'L32' AND t.target_type = 'weekly' AND t.period = p.week_start
  );

WITH periods AS (
  SELECT
    to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') AS month_key
)
INSERT INTO myntmore.targets (client_id, metric_id, target_type, period, target_value)
SELECT c.id, 'L32', 'monthly', p.month_key, 32000
FROM myntmore.clients c
CROSS JOIN periods p
WHERE (
  lower(trim(c.name)) LIKE '%manikandan%'
  OR lower(trim(c.name)) = 'tj'
  OR lower(trim(c.name)) LIKE 'tj %'
  OR lower(trim(c.name)) LIKE '%tejas%'
  OR lower(coalesce(c.company, '')) LIKE '%tj personal%'
)
  AND NOT EXISTS (
    SELECT 1 FROM myntmore.targets t
    WHERE t.client_id = c.id AND t.metric_id = 'L32' AND t.target_type = 'monthly' AND t.period = p.month_key
  );

NOTIFY pgrst, 'reload schema';

COMMIT;
