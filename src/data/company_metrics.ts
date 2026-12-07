// Metrics for TJ Personal Brand and Myntmore Company Content
//
// TJ Personal Brand also supports admin-defined custom metrics (see
// supabase/add_tj_custom_metrics.sql + src/hooks/useEffectiveTjMetrics.ts),
// stored with a reserved 'Y##' metric_key prefix — deliberately distinct from
// the per-client custom_metrics table's 'X##' prefix (see
// supabase/add_custom_metrics.sql) so the two id namespaces never collide.

export interface CompanyMetric {
  id: string
  name: string
  type: 'number' | 'percentage' | 'textarea' | 'auto' | 'boolean'
  unit?: string
  hasTarget?: boolean
  hasNote?: boolean
  // Optional overrides for the note field's label/placeholder (defaults:
  // "Note (optional)" / "Add context...").
  noteLabel?: string
  notePlaceholder?: string
}

// --- TJ PERSONAL BRAND ---

export const TJ_INSTAGRAM_METRICS: CompanyMetric[] = [
  { id: 'TJI01', name: 'Stories Posted', type: 'number', hasTarget: true },
  { id: 'TJI02', name: 'Carousels Posted', type: 'number', hasTarget: true },
  { id: 'TJI03', name: 'Reels Posted', type: 'number', hasTarget: true },
  { id: 'TJI04', name: 'Total Posts', type: 'auto', unit: '', hasTarget: true },
  { id: 'TJI05', name: 'Impressions', type: 'number', hasTarget: true },
  { id: 'TJI14', name: 'Viewers', type: 'number' },
  { id: 'TJI15', name: 'Views by Followers', type: 'number' },
  { id: 'TJI16', name: 'Views by Non-Followers', type: 'number' },
  { id: 'TJI06', name: 'Likes', type: 'number' },
  { id: 'TJI07', name: 'Comments', type: 'number' },
  { id: 'TJI08', name: 'Shares', type: 'number' },
  { id: 'TJI09', name: 'Saves', type: 'number' },
  { id: 'TJI10', name: 'Followers Gained', type: 'number', hasTarget: true },
  { id: 'TJI11', name: 'Total Follower Count', type: 'number' },
  { id: 'TJI17', name: 'Profile Visits', type: 'number' },
  { id: 'TJI12', name: 'Trial Reel Count', type: 'number', hasTarget: true },
  { id: 'TJI13', name: 'Trial Reel Views', type: 'number', hasTarget: true },
]

export const TJ_TIKTOK_METRICS: CompanyMetric[] = [
  { id: 'TJT01', name: 'TikToks Posted', type: 'number', hasTarget: true },
  { id: 'TJT07', name: 'Views', type: 'number' },
  { id: 'TJT03', name: 'Likes', type: 'number' },
  { id: 'TJT04', name: 'Comments', type: 'number' },
  { id: 'TJT05', name: 'New Followers', type: 'number' },
  { id: 'TJT06', name: 'Total Followers', type: 'number' },
]

export const TJ_YOUTUBE_METRICS: CompanyMetric[] = [
  { id: 'TJY01', name: 'Shorts Uploaded', type: 'number', hasTarget: true },
  { id: 'TJY02', name: 'Views', type: 'number' },
  { id: 'TJY03', name: 'Impressions', type: 'number' },
  { id: 'TJY04', name: 'Likes', type: 'number' },
  { id: 'TJY05', name: 'Comments', type: 'number' },
  { id: 'TJY06', name: 'New Subscribers', type: 'number', hasTarget: true },
  { id: 'TJY07', name: 'Total Subscribers', type: 'number' },
  { id: 'TJY08', name: 'Watch Time', type: 'number', unit: 'hrs' },
]

export const TJ_PODCAST_METRICS: CompanyMetric[] = [
  { id: 'TJP08', name: 'Emails Sent', type: 'number' },
  { id: 'TJP09', name: 'Delivery Rate', type: 'percentage' },
  { id: 'TJP10', name: 'Open Rate', type: 'percentage' },
  { id: 'TJP11', name: 'Click Rate', type: 'percentage' },
  { id: 'TJP12', name: 'CTOR (Click-to-Open Rate)', type: 'percentage' },
  { id: 'TJP13', name: 'Unsubscribed', type: 'number' },
]

export const MM_ADS_METRICS: CompanyMetric[] = [
  { id: 'MMA01', name: 'Google Ads Clicks', type: 'number' },
  { id: 'MMA03', name: 'Google Ads CTR', type: 'percentage' },
  { id: 'MMA04', name: 'Google Ads Cost', type: 'number', unit: '₹' },
  { id: 'MMA09', name: 'Google Ads Cost per Lead', type: 'number', unit: '₹' },
  { id: 'MMA11', name: 'Google Ads Website Visits', type: 'number' },
  { id: 'MMA06', name: 'Meta Ads Cost', type: 'number', unit: '₹' },
  { id: 'MMA10', name: 'Meta Ads Cost per Lead', type: 'number', unit: '₹' },
  { id: 'MMA12', name: 'Meta Ads Lead Form Filled', type: 'number' },
]

// MM Company Content's own video pipeline — mirrors TJ Personal Brand's (shot -> edited -> scheduled).
export const MM_VIDEO_METRICS: CompanyMetric[] = [
  { id: 'MMV01', name: 'Videos Shot', type: 'number' },
  { id: 'MMV02', name: 'Videos Edited', type: 'number' },
  { id: 'MMV03', name: 'Videos Scheduled', type: 'number' },
]

export const TJ_VIDEO_METRICS: CompanyMetric[] = [
  { id: 'TJV01', name: 'Videos Shot', type: 'number' },
  { id: 'TJV02', name: 'Videos Edited', type: 'number' },
  { id: 'TJV03', name: 'Videos Scheduled', type: 'number' },
]

export const TJ_AHA_METRICS: CompanyMetric[] = [
  { id: 'TJA01', name: 'Content Aha Moments', type: 'number', hasTarget: true, hasNote: true },
  { id: 'TJA02', name: 'Lead Gen Aha Moments', type: 'number', hasTarget: true, hasNote: true },
]

// --- MM COMPANY CONTENT ---

export const MM_LINKEDIN_METRICS: CompanyMetric[] = [
  { id: 'MML01', name: 'Posts Published', type: 'number', hasTarget: true },
  // MML10/MML11 (In-Network/Out-of-Network Impressions split) are retired —
  // Total Impressions is now entered directly as one number. The ids stay
  // reserved (never reused) since historical weekly_data rows still have
  // them, and every reader (DashboardPage's aggregateMmLinkedInRows/
  // withLinkedInImpressionTotals, export.ts, mmHighScores.ts) keeps its
  // hasSplit fallback so that old data still totals correctly.
  { id: 'MML02', name: 'Total Impressions', type: 'number', hasTarget: true },
  { id: 'MML12', name: 'Avg Impressions Per Post', type: 'auto' },
  { id: 'MML03', name: 'Reactions', type: 'number' },
  { id: 'MML04', name: 'Comments', type: 'number' },
  { id: 'MML05', name: 'New Followers', type: 'number', hasTarget: true },
  { id: 'MML06', name: 'Total Followers', type: 'number' },
  { id: 'MML07', name: 'Page Views', type: 'number' },
  { id: 'MML08', name: 'LinkedIn Articles Published', type: 'number' },
  { id: 'MML09', name: 'LinkedIn Article Impressions', type: 'number' },
  { id: 'MML13', name: 'Invite to Follow', type: 'number', hasTarget: true },
]

export const MM_INSTAGRAM_METRICS: CompanyMetric[] = [
  { id: 'MMI01', name: 'Posts', type: 'number', hasTarget: true },
  { id: 'MMI02', name: 'Stories', type: 'number' },
  { id: 'MMI03', name: 'Reels', type: 'number' },
  { id: 'MMI04', name: 'Impressions', type: 'number' },
  { id: 'MMI05', name: 'Reach', type: 'number' },
  { id: 'MMI06', name: 'Engagement', type: 'number' },
  { id: 'MMI07', name: 'New Followers', type: 'number', hasTarget: true },
  { id: 'MMI08', name: 'Total Followers', type: 'number' },
  { id: 'MMI09', name: 'Comments', type: 'number' },
]

export const MM_WEBSITE_METRICS: CompanyMetric[] = [
  { id: 'MMW01', name: 'Active Users', type: 'number', hasTarget: true },
  { id: 'MMW02', name: 'New Users', type: 'number' },
  { id: 'MMW03', name: 'Avg Session Duration', type: 'number', unit: 's' },
  { id: 'MMW04', name: 'Bounce Rate', type: 'percentage' },
  { id: 'MMW05', name: 'Blogs Published', type: 'number', hasTarget: true },
  { id: 'MMW06', name: 'Blog Traffic', type: 'number' },
]

// SEO — a separate section within the Website tab (same 'website' jsonb
// column in mm_weekly_data as MM_WEBSITE_METRICS, just its own id prefix and
// its own labeled group in the UI, so no schema change is needed for it).
export const MM_SEO_METRICS: CompanyMetric[] = [
  { id: 'MMS01', name: 'Organic Leads', type: 'number' },
  { id: 'MMS02', name: 'Non-Brand Clicks', type: 'number' },
  { id: 'MMS03', name: 'Non-Brand Impressions', type: 'number' },
  { id: 'MMS04', name: 'Queries Ranking in Top 10', type: 'number' },
  // "out of 8" / "out of 5" (MMS05, MMS10 below) are modeled as a plain
  // number with hasTarget — the app's existing target system already shows
  // "actual / target" everywhere, so the admin just sets the target to 8
  // (or 5) in Settings > Targets rather than this needing a hardcoded
  // denominator field of its own.
  { id: 'MMS05', name: 'City Pages on Page 1', type: 'number', hasTarget: true, hasNote: true, noteLabel: 'Cities', notePlaceholder: 'e.g. Mumbai, Delhi, Bangalore' },
  { id: 'MMS06', name: 'Indexed Pages', type: 'number' },
  { id: 'MMS07', name: 'Submitted Pages', type: 'number' },
  { id: 'MMS08', name: 'Site Health Check', type: 'boolean', hasNote: true },
  { id: 'MMS09', name: 'Schema Coverage', type: 'percentage' },
  { id: 'MMS10', name: 'AI Referral Sessions', type: 'number' },
  { id: 'MMS11', name: 'AI Citation Rate', type: 'number', hasTarget: true },
]

export const MM_OTHER_METRICS: CompanyMetric[] = [
  { id: 'MMO01', name: 'Quora Engagement', type: 'number', hasTarget: true },
  { id: 'MMO05', name: 'Reddit Engagement', type: 'number', hasTarget: true },
  { id: 'MMO06', name: 'Medium Blogs Published', type: 'number' },
]

export const MM_AHA_METRICS: CompanyMetric[] = [
  { id: 'MMH01', name: 'Content Aha Moments', type: 'number', hasTarget: true, hasNote: true },
  { id: 'MMH02', name: 'Lead Gen Aha Moments', type: 'number', hasTarget: true, hasNote: true },
]
