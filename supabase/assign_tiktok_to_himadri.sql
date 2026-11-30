-- Run once in the Supabase SQL editor.
-- Assigns the TJ Personal Brand TikTok channel to Himadri Jain.
-- (Can be changed later in Settings -> TJ Channels.)

insert into myntmore.tj_channel_assignments (channel, owner_id, updated_at)
select 'tiktok', p.id, now()
from myntmore.profiles p
where p.full_name ilike 'Himadri Jain'
limit 1
on conflict (channel) do update
  set owner_id = excluded.owner_id, updated_at = excluded.updated_at;
