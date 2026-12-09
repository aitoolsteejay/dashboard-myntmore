import { supabase } from '@/integrations/supabase/client'
import { TJ_INSTAGRAM_METRICS, TJ_YOUTUBE_METRICS, TJ_TIKTOK_METRICS, TJ_PODCAST_METRICS, TJ_VIDEO_METRICS, TJ_AHA_METRICS } from '@/data/company_metrics'
import { CUMULATIVE_METRIC_IDS, AVERAGED_NUMBER_IDS } from '@/data/metricSemantics'
import { computeLifetimeHighs, type HighEntry, type LifetimeHighs } from './lifetimeHighs'

// The JSON columns in tj_weekly_data that hold {metricId: {value, target}} maps —
// scanned across every week's history for each metric's all-time highs. There's no
// separate highscores table for TJ's own metrics (unlike per-client metrics, which
// use `high_scores`), so this is computed on the fly instead of stored.
const TJ_METRIC_COLUMNS = ['instagram', 'youtube', 'tiktok', 'linkedin_newsletter', 'email_newsletter', 'podcast', 'video_pipeline', 'aha_moments'] as const

export type TJHighScoreEntry = HighEntry
export type TJLifetimeHighs = LifetimeHighs

export async function fetchTJLifetimeHighs(): Promise<TJLifetimeHighs> {
  const [{ data }, { data: customMetrics }] = await Promise.all([
    // '*' so highs keep working before supabase/add_aha_moment_metrics.sql has run.
    supabase.from('tj_weekly_data').select('*'),
    // No `archived` filter — this set decides how to derive a HISTORICAL
    // month's value (average vs sum), which must hold for every week that
    // ever existed, not just currently-visible metrics. Excluding an
    // archived percentage metric would make its past weeks sum instead of
    // average, corrupting its Best Ever Month into an impossible >100%.
    supabase.from('tj_custom_metrics').select('metric_key, type'),
  ])
  if (!data) return {}

  // A percentage-type metric (standard or custom) is a per-week rate — a
  // month's value is the average across its weeks, never the sum.
  const percentageIds = new Set([
    ...[...TJ_INSTAGRAM_METRICS, ...TJ_YOUTUBE_METRICS, ...TJ_TIKTOK_METRICS, ...TJ_PODCAST_METRICS, ...TJ_VIDEO_METRICS, ...TJ_AHA_METRICS]
      .filter(m => m.type === 'percentage').map(m => m.id),
    ...(customMetrics ?? []).filter(m => m.type === 'percentage').map(m => m.metric_key),
  ])

  // Backfill missing derived Total Posts (TJI04 = Carousels TJI02 + Reels TJI03) on older rows.
  const rows = (data as any[]).map(row => {
    const ig = row.instagram as Record<string, { value?: unknown }> | null
    if (!ig || (ig.TJI04?.value !== undefined && ig.TJI04?.value !== null && ig.TJI04?.value !== '')) return row
    const carousels = Number(ig.TJI02?.value ?? 0) || 0
    const reels = Number(ig.TJI03?.value ?? 0) || 0
    if (carousels === 0 && reels === 0) return row
    return { ...row, instagram: { ...ig, TJI04: { value: carousels + reels } } }
  })

  return computeLifetimeHighs(rows, TJ_METRIC_COLUMNS, {
    averagedIds: new Set([...percentageIds, ...AVERAGED_NUMBER_IDS]),
    cumulativeIds: CUMULATIVE_METRIC_IDS,
  })
}
