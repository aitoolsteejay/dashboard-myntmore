-- Run once in the Supabase SQL editor.
-- TJ Personal Brand autosave now writes a TikTok section to tj_weekly_data.
-- Without this column, PostgREST rejects the TikTok save.

alter table myntmore.tj_weekly_data
  add column if not exists tiktok jsonb not null default '{}'::jsonb;

comment on column myntmore.tj_weekly_data.tiktok is
  'Weekly TikTok metrics keyed by metric ID (TJT##).';
