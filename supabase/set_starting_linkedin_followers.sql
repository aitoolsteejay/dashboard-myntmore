-- Run once in the Supabase SQL editor.
-- Sets initial LinkedIn follower counts (`starting_linkedin_followers`) for
-- external clients.

BEGIN;

UPDATE myntmore.clients
SET starting_linkedin_followers = CASE
  WHEN lower(trim(name)) LIKE 'aditya%' THEN 4880
  WHEN lower(trim(name)) LIKE 'amey%' THEN 5095
  WHEN lower(trim(name)) LIKE 'chaitu%' THEN 1963
  WHEN lower(trim(name)) = 'dev' OR lower(trim(name)) LIKE 'dev %' THEN 2092
  WHEN lower(trim(name)) LIKE 'divya%' THEN 5702
  WHEN lower(trim(name)) LIKE '%ganesan%' THEN 19656
  WHEN lower(trim(name)) LIKE 'neil%' THEN 7483
  WHEN lower(trim(name)) LIKE 'ramesh%' THEN 2870
  WHEN lower(trim(name)) LIKE 'vinu%' THEN 12301
  ELSE starting_linkedin_followers
END
WHERE lower(trim(name)) LIKE 'aditya%'
   OR lower(trim(name)) LIKE 'amey%'
   OR lower(trim(name)) LIKE 'chaitu%'
   OR lower(trim(name)) = 'dev'
   OR lower(trim(name)) LIKE 'dev %'
   OR lower(trim(name)) LIKE 'divya%'
   OR lower(trim(name)) LIKE '%ganesan%'
   OR lower(trim(name)) LIKE 'neil%'
   OR lower(trim(name)) LIKE 'ramesh%'
   OR lower(trim(name)) LIKE 'vinu%';

COMMIT;
