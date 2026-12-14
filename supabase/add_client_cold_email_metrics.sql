-- Run once in the Supabase SQL Editor (optional, safe to re-run).
-- Ensures clients with an explicit active_leadgen_metrics allowlist snapshot
-- also have the Cold Emailing metrics (L32-L38) enabled in client_settings.
-- Clients with NULL active_leadgen_metrics already include all metrics automatically.

BEGIN;

UPDATE myntmore.client_settings
SET active_leadgen_metrics = (
  SELECT array_agg(DISTINCT id)
  FROM unnest(active_leadgen_metrics || ARRAY['L32','L33','L34','L35','L36','L37','L38']) AS id
)
WHERE active_leadgen_metrics IS NOT NULL
  AND NOT (active_leadgen_metrics @> ARRAY['L32','L33','L34','L35','L36','L37','L38']);

NOTIFY pgrst, 'reload schema';

COMMIT;
