// The per-person Meeting Trackers (Enwil, Tejas). Each one has the same fields as the
// company-wide "Meeting Tracker (Company Total)" — meetings booked per source, a total, then
// completed / no-show / completion rate / proposals / follow-ups / conversions / conversion
// rate / average deal size / revenue — with its own list of sources.
//
// This is the single definition behind the Sales entry form, the dashboard blocks, the
// derived totals and rates, the records and the export, so they cannot drift apart.
// A retired source id (the old "Booked via Other") is kept in `retiredIds`: it is no longer
// shown or counted, but it is carried through saves so the stored number is never wiped.

export interface MeetingTrackerSource { id: string; label: string }

export interface MeetingTrackerConfig {
  key: 'enwil_meetings' | 'tejas_meetings'
  title: string
  sources: MeetingTrackerSource[]
  retiredIds: string[]
  totalId: string
  completedId: string
  noShowId: string
  completionRateId: string
  proposalsId: string
  followUpsId: string
  conversionsId: string
  conversionRateId: string
  avgDealId: string
  revenueId: string
}

export const ENWIL_MEETINGS: MeetingTrackerConfig = {
  key: 'enwil_meetings',
  title: 'Enwil Meetings',
  sources: [
    { id: 'SE01', label: 'Booked via LinkedIn' },
    { id: 'SE02', label: 'Booked via Cold Email' },
    { id: 'SE03', label: 'Booked via Referral' },
    { id: 'SE05', label: 'Booked via Website | AI' },
    { id: 'SE07', label: 'Booked via WA' },
  ],
  retiredIds: ['SE04'],
  totalId: 'SE06',
  completedId: 'SE08',
  noShowId: 'SE09',
  completionRateId: 'SE10',
  proposalsId: 'SE11',
  followUpsId: 'SE12',
  conversionsId: 'SE13',
  conversionRateId: 'SE14',
  avgDealId: 'SE15',
  revenueId: 'SE16',
}

export const TEJAS_MEETINGS: MeetingTrackerConfig = {
  key: 'tejas_meetings',
  title: 'Tejas Meetings',
  sources: [
    { id: 'ST01', label: 'Booked via LinkedIn' },
    { id: 'ST02', label: 'Booked via Cold Email' },
    { id: 'ST03', label: 'Booked via Referral' },
    { id: 'ST05', label: 'Booked via Website | AI' },
    { id: 'ST07', label: 'Booked via WA' },
    { id: 'ST08', label: 'Booked via TJ' },
  ],
  retiredIds: ['ST04'],
  totalId: 'ST06',
  completedId: 'ST09',
  noShowId: 'ST10',
  completionRateId: 'ST11',
  proposalsId: 'ST12',
  followUpsId: 'ST13',
  conversionsId: 'ST14',
  conversionRateId: 'ST15',
  avgDealId: 'ST16',
  revenueId: 'ST17',
}

export const MEETING_TRACKERS: MeetingTrackerConfig[] = [ENWIL_MEETINGS, TEJAS_MEETINGS]

export type MeetingTrackerFieldKind = 'input' | 'sum' | 'rate' | 'revenue'

export interface MeetingTrackerField {
  id: string
  label: string
  kind: MeetingTrackerFieldKind
  unit?: string
}

// Every field, in display order (same order as the company-total tracker).
export function meetingTrackerFields(cfg: MeetingTrackerConfig): MeetingTrackerField[] {
  return [
    ...cfg.sources.map(s => ({ id: s.id, label: s.label, kind: 'input' as const })),
    { id: cfg.totalId, label: 'Total Meetings Booked', kind: 'sum' },
    { id: cfg.completedId, label: 'Meetings Completed', kind: 'input' },
    { id: cfg.noShowId, label: 'No-Show / Rescheduled', kind: 'input' },
    { id: cfg.completionRateId, label: 'Completion Rate', kind: 'rate' },
    { id: cfg.proposalsId, label: 'Proposals Sent', kind: 'input' },
    { id: cfg.followUpsId, label: 'Follow-ups Sent', kind: 'input' },
    { id: cfg.conversionsId, label: 'Conversions (New Clients)', kind: 'input' },
    { id: cfg.conversionRateId, label: 'Conversion Rate', kind: 'rate' },
    { id: cfg.avgDealId, label: 'Average Deal Size', kind: 'input', unit: '₹' },
    { id: cfg.revenueId, label: 'Total Revenue Closed', kind: 'revenue', unit: '₹' },
  ]
}

// Ids this tracker saves: shown fields plus the retired ones (kept, never shown).
export function meetingTrackerStoredIds(cfg: MeetingTrackerConfig): string[] {
  return [...meetingTrackerFields(cfg).map(f => f.id), ...cfg.retiredIds]
}

const num = (v: unknown) => parseFloat(v as string) || 0
const rate = (n: unknown, d: unknown) => (num(d) > 0 ? Math.round((num(n) / num(d)) * 1000) / 10 : 0)

export function meetingTrackerTotal(cfg: MeetingTrackerConfig, d: Record<string, unknown>): number {
  return cfg.sources.reduce((sum, s) => sum + num(d[s.id]), 0)
}

// The values saved alongside whichever raw field was just edited (same rounding as the
// company-total tracker: rates to 1 decimal, 0 when the denominator is 0).
export function deriveMeetingTracker(cfg: MeetingTrackerConfig, d: Record<string, unknown>): Record<string, number> {
  const total = meetingTrackerTotal(cfg, d)
  return {
    [cfg.totalId]: total,
    [cfg.completionRateId]: rate(d[cfg.completedId], total),
    [cfg.conversionRateId]: rate(d[cfg.conversionsId], total),
    [cfg.revenueId]: num(d[cfg.conversionsId]) * num(d[cfg.avgDealId]),
  }
}

// [rate id, numerator id, denominator id] — used to recompute rates from summed weeks.
export const MEETING_TRACKER_RATE_PAIRS: Record<string, [string, string]> = Object.fromEntries(
  MEETING_TRACKERS.flatMap(cfg => [
    [cfg.completionRateId, [cfg.completedId, cfg.totalId]],
    [cfg.conversionRateId, [cfg.conversionsId, cfg.totalId]],
  ]),
)

// [average deal id, revenue id, conversions id] — a monthly average deal size is revenue ÷ conversions.
export const MEETING_TRACKER_AVG_DEAL: [string, string, string][] = MEETING_TRACKERS.map(
  cfg => [cfg.avgDealId, cfg.revenueId, cfg.conversionsId],
)

export const MEETING_TRACKER_NO_SHOW_IDS: string[] = MEETING_TRACKERS.map(cfg => cfg.noShowId)

// ---------------------------------------------------------------------------------------------
// Company total. "Meeting Tracker (Company Total)" is no longer typed in: it is filled from the
// Enwil and Tejas trackers whenever either is saved. Each company source adds the matching source
// of both trackers (WA from both, TJ from Tejas only). SO39 "Booked via Other" is the retired
// source: it stays in old weeks (and on the dashboard) so history still adds up, but a week built
// from the trackers has SO39 = 0.
// ---------------------------------------------------------------------------------------------

// Company source id -> [Enwil source id, Tejas source id] (undefined = that tracker has no such source).
export const COMPANY_SOURCES: { id: string; label: string; enwil?: string; tejas?: string }[] = [
  { id: 'SO36', label: 'Booked via LinkedIn', enwil: 'SE01', tejas: 'ST01' },
  { id: 'SO37', label: 'Booked via Cold Email', enwil: 'SE02', tejas: 'ST02' },
  { id: 'SO38', label: 'Booked via Referral', enwil: 'SE03', tejas: 'ST03' },
  { id: 'SO56', label: 'Booked via Website | AI', enwil: 'SE05', tejas: 'ST05' },
  { id: 'SO57', label: 'Booked via WA', enwil: 'SE07', tejas: 'ST07' },
  { id: 'SO58', label: 'Booked via TJ', tejas: 'ST08' },
]
export const COMPANY_RETIRED_SOURCE_ID = 'SO39'

// Every company id that makes up the total (new sources, plus the retired one so old weeks still add up).
export const COMPANY_TOTAL_SOURCE_IDS: string[] = [...COMPANY_SOURCES.map(s => s.id), COMPANY_RETIRED_SOURCE_ID]

export interface CompanyTrackerField { id: string; label: string; kind: MeetingTrackerFieldKind; unit?: string }

// The company tracker's fields in display order, for the read-only entry tiles. SO39 is shown only
// when the week has a value (history), so it is not listed here.
export const COMPANY_TRACKER_FIELDS: CompanyTrackerField[] = [
  ...COMPANY_SOURCES.map(s => ({ id: s.id, label: s.label, kind: 'input' as const })),
  { id: 'SO40', label: 'Total Meetings Booked', kind: 'sum' },
  { id: 'SO41', label: 'Meetings Completed', kind: 'input' },
  { id: 'SO42', label: 'No-Show / Rescheduled', kind: 'input' },
  { id: 'SO43', label: 'Completion Rate', kind: 'rate' },
  { id: 'SO44', label: 'Proposals Sent', kind: 'input' },
  { id: 'SO45', label: 'Follow-ups Sent', kind: 'input' },
  { id: 'SO46', label: 'Conversions (New Clients)', kind: 'input' },
  { id: 'SO47', label: 'Conversion Rate', kind: 'rate' },
  { id: 'SO48', label: 'Average Deal Size', kind: 'input', unit: '₹' },
  { id: 'SO49', label: 'Total Revenue Closed', kind: 'revenue', unit: '₹' },
]

// Company values from the two trackers' saved sections. For a week built this way the company
// total is EXACTLY Enwil + Tejas: the old hand-typed "Booked via Other" (SO39) is set to 0, because
// those meetings are already inside the two trackers' numbers (counting it again would double count).
// Weeks never built this way keep their old SO39 untouched.
export function deriveCompanyTracker(
  enwil: Record<string, unknown>,
  tejas: Record<string, unknown>,
): Record<string, number> {
  const out: Record<string, number> = { [COMPANY_RETIRED_SOURCE_ID]: 0 }
  for (const s of COMPANY_SOURCES) {
    out[s.id] = (s.enwil ? num(enwil[s.enwil]) : 0) + (s.tejas ? num(tejas[s.tejas]) : 0)
  }
  const total = COMPANY_SOURCES.reduce((sum, s) => sum + out[s.id], 0)
  const both = (e: string, t: string) => num(enwil[e]) + num(tejas[t])
  out.SO40 = total
  out.SO41 = both(ENWIL_MEETINGS.completedId, TEJAS_MEETINGS.completedId)
  out.SO42 = both(ENWIL_MEETINGS.noShowId, TEJAS_MEETINGS.noShowId)
  out.SO44 = both(ENWIL_MEETINGS.proposalsId, TEJAS_MEETINGS.proposalsId)
  out.SO45 = both(ENWIL_MEETINGS.followUpsId, TEJAS_MEETINGS.followUpsId)
  out.SO46 = both(ENWIL_MEETINGS.conversionsId, TEJAS_MEETINGS.conversionsId)
  out.SO49 = both(ENWIL_MEETINGS.revenueId, TEJAS_MEETINGS.revenueId)
  out.SO43 = rate(out.SO41, total)
  out.SO47 = rate(out.SO46, total)
  // Average deal size is revenue ÷ conversions (the sum of the two trackers' revenue).
  out.SO48 = out.SO46 > 0 ? Math.round(out.SO49 / out.SO46) : 0
  return out
}
