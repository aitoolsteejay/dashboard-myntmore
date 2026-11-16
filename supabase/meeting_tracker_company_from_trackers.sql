-- "Meeting Tracker (Company Total)" is now filled automatically from the Enwil and Tejas trackers
-- whenever either is saved in the app. This fills the same numbers in for weeks that were saved BEFORE
-- that change (the app only refreshes the company total when a tracker is edited).
--
-- For every week where Enwil or Tejas has any number entered, it sets the company fields:
--   SO36 LinkedIn, SO37 Cold Email, SO38 Referral, SO56 Website | AI, SO57 WA = Enwil + Tejas
--   SO58 TJ = Tejas only
--   SO40 total = those sources + the retired SO39 "Other" already in the row (left untouched)
--   SO41 completed, SO42 no-show, SO44 proposals, SO45 follow-ups, SO46 conversions = Enwil + Tejas
--   SO49 revenue = Enwil (conversions x avg deal) + Tejas (conversions x avg deal)
--   SO48 average deal size = SO49 / SO46,  SO43 completion rate = SO41 / SO40,  SO47 conversion rate = SO46 / SO40
-- Weeks where neither tracker has data are NOT touched, so older weeks keep their original company numbers.
-- Backs the rows up first (RLS on, no policies, like the earlier backup tables). Safe to re-run.
-- Run enwil_tejas_meetings_new_fields.sql first if you still want to move the old "Other" numbers.

BEGIN;
CREATE TABLE IF NOT EXISTS myntmore.backup_sales_meeting_tracker_before_auto AS
  SELECT id, week_start, meeting_tracker FROM myntmore.sales_weekly_data;
ALTER TABLE myntmore.backup_sales_meeting_tracker_before_auto ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION pg_temp.n(j jsonb, k text) RETURNS numeric LANGUAGE sql IMMUTABLE AS
  $$ SELECT COALESCE(NULLIF(j->>k, '')::numeric, 0) $$;
CREATE FUNCTION pg_temp.r(a numeric, b numeric) RETURNS numeric LANGUAGE sql IMMUTABLE AS
  $$ SELECT CASE WHEN b > 0 THEN round(a / b * 100, 1) ELSE 0 END $$;

WITH base AS (
  SELECT id,
         COALESCE(meeting_tracker, '{}'::jsonb) AS mt,
         enwil_meetings AS e,
         tejas_meetings AS t
  FROM myntmore.sales_weekly_data
  WHERE (  pg_temp.n(enwil_meetings,'SE01') + pg_temp.n(enwil_meetings,'SE02') + pg_temp.n(enwil_meetings,'SE03')
         + pg_temp.n(enwil_meetings,'SE05') + pg_temp.n(enwil_meetings,'SE07') + pg_temp.n(enwil_meetings,'SE08')
         + pg_temp.n(enwil_meetings,'SE09') + pg_temp.n(enwil_meetings,'SE11') + pg_temp.n(enwil_meetings,'SE12')
         + pg_temp.n(enwil_meetings,'SE13') + pg_temp.n(enwil_meetings,'SE15')
         + pg_temp.n(tejas_meetings,'ST01') + pg_temp.n(tejas_meetings,'ST02') + pg_temp.n(tejas_meetings,'ST03')
         + pg_temp.n(tejas_meetings,'ST05') + pg_temp.n(tejas_meetings,'ST07') + pg_temp.n(tejas_meetings,'ST08')
         + pg_temp.n(tejas_meetings,'ST09') + pg_temp.n(tejas_meetings,'ST10') + pg_temp.n(tejas_meetings,'ST12')
         + pg_temp.n(tejas_meetings,'ST13') + pg_temp.n(tejas_meetings,'ST14') + pg_temp.n(tejas_meetings,'ST16')) <> 0
), calc AS (
  SELECT id, mt,
    pg_temp.n(e,'SE01') + pg_temp.n(t,'ST01') AS so36,
    pg_temp.n(e,'SE02') + pg_temp.n(t,'ST02') AS so37,
    pg_temp.n(e,'SE03') + pg_temp.n(t,'ST03') AS so38,
    pg_temp.n(e,'SE05') + pg_temp.n(t,'ST05') AS so56,
    pg_temp.n(e,'SE07') + pg_temp.n(t,'ST07') AS so57,
    pg_temp.n(t,'ST08')                       AS so58,
    pg_temp.n(e,'SE08') + pg_temp.n(t,'ST09') AS so41,
    pg_temp.n(e,'SE09') + pg_temp.n(t,'ST10') AS so42,
    pg_temp.n(e,'SE11') + pg_temp.n(t,'ST12') AS so44,
    pg_temp.n(e,'SE12') + pg_temp.n(t,'ST13') AS so45,
    pg_temp.n(e,'SE13') + pg_temp.n(t,'ST14') AS so46,
    pg_temp.n(e,'SE13') * pg_temp.n(e,'SE15') + pg_temp.n(t,'ST14') * pg_temp.n(t,'ST16') AS so49
  FROM base
), tot AS (
  SELECT calc.*, so36 + so37 + so38 + so56 + so57 + so58 + pg_temp.n(mt,'SO39') AS so40 FROM calc
)
UPDATE myntmore.sales_weekly_data s
SET meeting_tracker = tot.mt || jsonb_build_object(
  'SO36', tot.so36, 'SO37', tot.so37, 'SO38', tot.so38, 'SO56', tot.so56, 'SO57', tot.so57, 'SO58', tot.so58,
  'SO40', tot.so40,
  'SO41', tot.so41, 'SO42', tot.so42, 'SO43', pg_temp.r(tot.so41, tot.so40),
  'SO44', tot.so44, 'SO45', tot.so45, 'SO46', tot.so46, 'SO47', pg_temp.r(tot.so46, tot.so40),
  'SO48', CASE WHEN tot.so46 > 0 THEN round(tot.so49 / tot.so46) ELSE 0 END,
  'SO49', tot.so49)
FROM tot
WHERE s.id = tot.id;
COMMIT;

-- Check afterwards: the company total should equal Enwil total + Tejas total (+ any old "Other").
SELECT week_start,
       enwil_meetings->>'SE06' AS enwil_total,
       tejas_meetings->>'ST06' AS tejas_total,
       meeting_tracker->>'SO39' AS old_other,
       meeting_tracker->>'SO40' AS company_total
FROM myntmore.sales_weekly_data
WHERE enwil_meetings <> '{}'::jsonb OR tejas_meetings <> '{}'::jsonb
ORDER BY week_start DESC;
