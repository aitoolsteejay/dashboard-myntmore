import { supabase } from '@/integrations/supabase/client'
import { SALES_SECTIONS } from '@/data/sales_metrics'
import { SALES_RATE_DEPENDENCIES } from './salesRates'
import { MEETING_TRACKERS, MEETING_TRACKER_AVG_DEAL, COMPANY_TOTAL_SOURCE_IDS } from '@/data/meetingTrackers'
import { CUMULATIVE_METRIC_IDS } from '@/data/metricSemantics'
import { computeLifetimeHighs, type LifetimeHighs, type RatePair } from './lifetimeHighs'

const SALES_COLUMNS = ['tj_outreach', 'jahnvi_outreach', 'shirin_outreach', 'cold_email', 'enwil_meetings', 'tejas_meetings', 'meeting_tracker', 'aha_moments'] as const

export type SalesLifetimeHighs = LifetimeHighs

// Monthly rate bests come from the month's summed numerators/denominators,
// and Average Deal Size from month revenue / month conversions.
const RATE_PAIRS: Record<string, RatePair> = {
  ...Object.fromEntries(Object.entries(SALES_RATE_DEPENDENCIES).map(([id, [num, den]]) => [id, [num, den, 100] as RatePair])),
  SO48: ['SO49', 'SO46', 1],
  ...Object.fromEntries(MEETING_TRACKER_AVG_DEAL.map(([avg, revenue, conversions]) => [avg, [revenue, conversions, 1] as RatePair])),
}

export async function fetchSalesLifetimeHighs(): Promise<SalesLifetimeHighs> {
  const { data } = await supabase
    .from('sales_weekly_data')
    // '*' so this keeps working before the enwil/tejas meeting columns exist.
    .select('*')
  if (!data) return {}

  const num = (sec: Record<string, any>, id: string) => {
    const raw = sec[id]
    const v = typeof raw === 'object' && raw !== null && 'value' in raw ? raw.value : raw
    if (v === null || v === undefined || v === '') return null
    const n = Number(v)
    return Number.isFinite(n) ? n : null
  }
  const patchSectionRates = (sec: Record<string, any>) => {
    const patched = { ...sec }
    for (const [rateId, [numId, denId]] of Object.entries(SALES_RATE_DEPENDENCIES)) {
      if (patched[rateId] !== undefined && patched[rateId] !== null && patched[rateId] !== '') continue
      const nVal = num(patched, numId)
      const dVal = num(patched, denId)
      if (nVal !== null && dVal !== null && dVal > 0) {
        patched[rateId] = Math.round((nVal / dVal) * 1000) / 10
      }
    }
    return patched
  }

  // Derive missing totals/revenue/rates on older rows so legacy weeks still count in weekly & monthly highs.
  const rows = (data as any[]).map(row => {
    const patchedRow: Record<string, any> = { ...row }
    if (row.meeting_tracker) {
      const mt = { ...row.meeting_tracker }
      if ((mt.SO40 === undefined || mt.SO40 === null || mt.SO40 === '') && COMPANY_TOTAL_SOURCE_IDS.some(id => num(mt, id) !== null)) {
        mt.SO40 = COMPANY_TOTAL_SOURCE_IDS.reduce((sum, id) => sum + (num(mt, id) ?? 0), 0)
      }
      if ((mt.SO49 === undefined || mt.SO49 === null || mt.SO49 === '') && (num(mt, 'SO46') !== null || num(mt, 'SO48') !== null)) {
        mt.SO49 = (num(mt, 'SO46') ?? 0) * (num(mt, 'SO48') ?? 0)
      }
      patchedRow.meeting_tracker = patchSectionRates(mt)
    }
    for (const tracker of MEETING_TRACKERS) {
      const rawSec = row[tracker.key]
      if (!rawSec) continue
      const sec = { ...rawSec }
      if ((sec[tracker.totalId] === undefined || sec[tracker.totalId] === null || sec[tracker.totalId] === '') && tracker.sources.some(s => num(sec, s.id) !== null)) {
        sec[tracker.totalId] = tracker.sources.reduce((sum, s) => sum + (num(sec, s.id) ?? 0), 0)
      }
      if ((sec[tracker.revenueId] === undefined || sec[tracker.revenueId] === null || sec[tracker.revenueId] === '') && (num(sec, tracker.conversionsId) !== null || num(sec, tracker.avgDealId) !== null)) {
        sec[tracker.revenueId] = (num(sec, tracker.conversionsId) ?? 0) * (num(sec, tracker.avgDealId) ?? 0)
      }
      patchedRow[tracker.key] = patchSectionRates(sec)
    }
    for (const key of ['tj_outreach', 'jahnvi_outreach', 'shirin_outreach', 'cold_email'] as const) {
      if (row[key]) patchedRow[key] = patchSectionRates(row[key])
    }
    return patchedRow
  })

  const percentageIds = new Set(
    SALES_SECTIONS.flatMap(s => s.metrics).filter(m => m.type === 'percentage').map(m => m.id)
  )
  // Compute cold_email separately from meeting_tracker so Cold Emailing's SO56/SO57
  // ("Meetings Booked" / "Targets Achieved - 32000") and Meeting Tracker's SO56/SO57
  // ("Booked via Website | AI" / "Booked via WA") never collide in weekly highs or monthly sums.
  const otherColumns = SALES_COLUMNS.filter(c => c !== 'cold_email')
  const nonColdEmailHighs = computeLifetimeHighs(rows, otherColumns, { averagedIds: percentageIds, cumulativeIds: CUMULATIVE_METRIC_IDS, ratePairs: RATE_PAIRS })
  const coldEmailHighs = computeLifetimeHighs(rows, ['cold_email'], { averagedIds: percentageIds, cumulativeIds: CUMULATIVE_METRIC_IDS, ratePairs: RATE_PAIRS })
  const { SO56: coldEmailMeetingsHigh, SO57: coldEmailTargetsHigh, ...restColdEmailHighs } = coldEmailHighs
  return {
    ...nonColdEmailHighs,
    ...restColdEmailHighs,
    ...(coldEmailMeetingsHigh ? { 'cold_email:SO56': coldEmailMeetingsHigh } : {}),
    ...(coldEmailTargetsHigh ? { 'cold_email:SO57': coldEmailTargetsHigh } : {}),
  }
}
