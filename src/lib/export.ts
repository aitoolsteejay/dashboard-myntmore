import { LOWER_IS_BETTER_METRIC_IDS } from '@/data/metricSemantics'
import { MEETING_TRACKERS, meetingTrackerFields } from '@/data/meetingTrackers'
import { supabase } from "@/integrations/supabase/client"
import writeExcelFile from 'write-excel-file/browser'
import { CONTENT_METRICS, LEADGEN_METRICS } from "@/data/metrics"
import {
  TJ_INSTAGRAM_METRICS, TJ_YOUTUBE_METRICS, TJ_TIKTOK_METRICS, TJ_PODCAST_METRICS, TJ_VIDEO_METRICS, TJ_AHA_METRICS,
  MM_LINKEDIN_METRICS, MM_INSTAGRAM_METRICS, MM_WEBSITE_METRICS, MM_SEO_METRICS, MM_OTHER_METRICS, MM_VIDEO_METRICS, MM_AHA_METRICS,
} from "@/data/company_metrics"
import { readNum, readText, readBool, readTotalPosts } from "@/utils/readMetric"
import { buildWeekMetrics } from "@/utils/metricCalculations"

// ─── helpers ────────────────────────────────────────────────────────────────

function n(v: number | null | undefined): number | string {
  return v ?? ''
}

function readField(metrics: Record<string, unknown>, id: string): number | string | boolean | null {
  const raw = metrics as Record<string, unknown>
  const field = raw[id] as Record<string, unknown> | number | string | boolean | null | undefined
  if (field === null || field === undefined) return ''
  if (typeof field === 'object' && 'value' in field) {
    const v = (field as { value: unknown }).value
    if (v === null || v === undefined || v === '') return ''
    if (typeof v === 'boolean') return v
    const num = Number(v)
    return isNaN(num) ? String(v) : num
  }
  if (typeof field === 'boolean') return field
  if (typeof field === 'number') return field
  if (typeof field === 'string') return field.trim() || ''
  return ''
}

function asRecord(json: unknown): Record<string, unknown> {
  if (json && typeof json === 'object' && !Array.isArray(json)) {
    return json as Record<string, unknown>
  }
  return {}
}

function pct(num: number | null, den: number | null): string {
  if (num === null || den === null || den === 0) return ''
  const r = (num / den) * 100
  return (Math.min(r, 100)).toFixed(1) + '%'
}

type ExportCell = string | number | boolean | Date | null

function objectRowsToSheet(rows: Record<string, unknown>[]) {
  if (rows.length === 0) return { data: [] as ExportCell[][], columns: [] as { width: number }[] }
  const headers = Object.keys(rows[0])
  const data: ExportCell[][] = [
    headers.map(header => header),
    ...rows.map(row => headers.map(header => {
      const value = row[header]
      return value instanceof Date || ['string', 'number', 'boolean'].includes(typeof value)
        ? value as ExportCell
        : value == null ? null : String(value)
    })),
  ]
  const columns = headers.map((header, columnIndex) => ({
    width: Math.min(
      Math.max(header.length + 2, ...data.slice(1).map(row => String(row[columnIndex] ?? '').length + 2), 10),
      40,
    ),
  }))
  return { data, columns }
}

// ─── sheet builders ──────────────────────────────────────────────────────────

function buildClientSheet(
  weeklyRows: ReturnType<typeof Object.values>,
  clients: { id: string; name: string; company: string | null }[],
  healthScores: { client_id: string | null; week_start: string; health_score: number | null; previous_score: number | null }[],
) {
  const clientMap = Object.fromEntries(clients.map(c => [c.id, c]))

  const rows = (weeklyRows as any[])
    .sort((a, b) => {
      const nameA = clientMap[a.client_id]?.name ?? ''
      const nameB = clientMap[b.client_id]?.name ?? ''
      if (nameA !== nameB) return nameA.localeCompare(nameB)
      return a.week_start.localeCompare(b.week_start)
    })
    .map((row: any) => {
      const client = clientMap[row.client_id] ?? { name: 'Unknown', company: '' }
      const cm = asRecord(row.content_metrics)
      const lm = asRecord(row.leadgen_metrics)
      const built = (buildWeekMetrics(row) ?? {}) as Record<string, number | null>

      // Rates
      const L05 = built.L05
      const L12 = built.L12
      const L14 = built.L14
      const L17 = built.L17
      const L18 = built.L18
      const L21 = built.L21
      const L26 = built.L26
      const C09  = built.C09 ?? (readNum(cm, 'C06') ?? 0) + (readNum(cm, 'C07') ?? 0) + (readNum(cm, 'C08') ?? 0)
      const C10  = built.C10
      const C26  = built.C26

      const health = healthScores.find(
        h => h.client_id === row.client_id && h.week_start === row.week_start,
      )

      const base: Record<string, unknown> = {
        'Client': client.name,
        'Company': client.company ?? '',
        'Week Start': row.week_start,
        'Week Label': row.week_label ?? '',
        'Content Submitted': row.content_submitted_at ? 'Yes' : 'No',
        'Leadgen Submitted': row.leadgen_submitted_at ? 'Yes' : 'No',
      }

      // Content metrics
      for (const m of CONTENT_METRICS) {
        if (m.type === 'auto') continue // add computed below
        const label = `[C] ${m.name}`
        base[label] = readField(cm, m.id)
      }
      base['[C] Total Posts (calc)'] = n(C09)
      base['[C] Total Impressions (calc)'] = n(C10)
      base['[C] Avg Impressions Per Post (calc)'] = n(C26)

      // Leadgen metrics
      for (const m of LEADGEN_METRICS) {
        if (m.type === 'auto') continue
        const label = `[L] ${m.name}`
        base[label] = readField(lm, m.id)
      }
      // Computed rates
      base['[L] InMail Acceptance %'] = L05 != null ? L05.toFixed(1) + '%' : ''
      base['[L] Acceptance Rate %']   = L12 != null ? L12.toFixed(1) + '%' : ''
      base['[L] Response Rate %']     = L14 != null ? L14.toFixed(1) + '%' : ''
      base['[L] Positive Rate %']     = L17 != null ? L17.toFixed(1) + '%' : ''
      base['[L] Negative Rate %']     = L18 != null ? L18.toFixed(1) + '%' : ''
      base['[L] Existing Conn Rate %']= L21 != null ? L21.toFixed(1) + '%' : ''
      base['[L] Show-Up Rate %']      = L26 != null ? L26.toFixed(1) + '%' : ''
      base['[L] Cold Email Reply Rate %']          = built.L34 != null ? built.L34.toFixed(1) + '%' : ''
      base['[L] Cold Email Positive Reply Rate %'] = built.L36 != null ? built.L36.toFixed(1) + '%' : ''

      // Health
      base['Health Score'] = n(health?.health_score)
      base['Prev Score']   = n(health?.previous_score)
      base['Score Delta']  = health?.health_score != null && health?.previous_score != null
        ? health.health_score - health.previous_score
        : ''

      return base
    })

  return rows
}

function buildTjSheet(rows: any[], customMetrics: any[] = []) {
  // Admin-defined custom metrics (Settings -> TJ Channels -> Custom Metrics)
  // bucketed onto the same 4 channels as the static catalog, so they show up
  // as extra columns with the same [IG]/[YT]/[Newsletter]/[Video] prefix
  // convention as the standard fields above.
  const customByChannel = (channel: string) => customMetrics.filter(m => m.channel === channel)

  return rows
    .sort((a, b) => a.week_start.localeCompare(b.week_start))
    .map((row: any) => {
      const ig = asRecord(row.instagram)
      const yt = asRecord(row.youtube)
      const tt = asRecord(row.tiktok)
      const em = asRecord(row.email_newsletter)
      const vid = asRecord(row.video_pipeline)
      const aha = asRecord(row.aha_moments)

      const base: Record<string, unknown> = {
        'Week Start': row.week_start,
        'Week Label': row.week_label ?? '',
      }
      for (const m of TJ_INSTAGRAM_METRICS)  base[`[IG] ${m.name}`]      = readField(ig, m.id)
      for (const m of customByChannel('instagram'))       base[`[IG] ${m.name}`]         = readField(ig, m.metric_key)
      for (const m of TJ_YOUTUBE_METRICS)    base[`[YT] ${m.name}`]      = readField(yt, m.id)
      for (const m of customByChannel('youtube'))         base[`[YT] ${m.name}`]         = readField(yt, m.metric_key)
      for (const m of TJ_TIKTOK_METRICS)     base[`[TikTok] ${m.name}`]  = readField(tt, m.id)
      for (const m of TJ_PODCAST_METRICS)    base[`[Newsletter] ${m.name}`] = readField(em, m.id)
      for (const m of customByChannel('email_newsletter')) base[`[Newsletter] ${m.name}`] = readField(em, m.metric_key)
      for (const m of TJ_VIDEO_METRICS)      base[`[Video] ${m.name}`]   = readField(vid, m.id)
      for (const m of customByChannel('video_pipeline'))  base[`[Video] ${m.name}`]      = readField(vid, m.metric_key)
      for (const m of TJ_AHA_METRICS)        base[`[Aha] ${m.name}`]     = readField(aha, m.id)
      return base
    })
}

function buildMmSheet(rows: any[]) {
  return rows
    .sort((a, b) => a.week_start.localeCompare(b.week_start))
    .map((row: any) => {
      const li  = asRecord(row.linkedin)
      const ig  = asRecord(row.instagram)
      const web = asRecord(row.website)
      const qr  = asRecord(row.quora)
      const rd  = asRecord(row.reddit)
      const vp  = asRecord(row.video_pipeline)
      const aha = asRecord(row.aha_moments)

      const base: Record<string, unknown> = {
        'Week Start': row.week_start,
        'Week Label': row.week_label ?? '',
      }
      for (const m of MM_LINKEDIN_METRICS)   base[`[LI] ${m.name}`]  = readField(li, m.id)
      const mmInNetwork = Number(readField(li, 'MML10'))
      const mmOutOfNetwork = Number(readField(li, 'MML11'))
      const hasMmSplit = readField(li, 'MML10') !== '' || readField(li, 'MML11') !== ''
      const mmTotal = hasMmSplit ? (mmInNetwork || 0) + (mmOutOfNetwork || 0) : Number(readField(li, 'MML02')) || 0
      const mmPosts = Number(readField(li, 'MML01')) || 0
      base['[LI] Total Impressions'] = mmTotal
      base['[LI] Avg Impressions Per Post'] = mmPosts > 0 ? Math.round((mmTotal / mmPosts) * 100) / 100 : ''
      for (const m of MM_INSTAGRAM_METRICS)  base[`[IG] ${m.name}`]  = readField(ig, m.id)
      for (const m of MM_WEBSITE_METRICS)    base[`[Web] ${m.name}`] = readField(web, m.id)
      for (const m of MM_SEO_METRICS) {
        base[`[SEO] ${m.name}`] = readField(web, m.id)
        // Metrics with a labeled note (e.g. the city names behind "City
        // Pages on Page 1") get their own column right after the value.
        if (m.noteLabel) {
          const f = web[m.id]
          const note = f && typeof f === 'object' && typeof (f as { note?: unknown }).note === 'string'
            ? ((f as { note: string }).note).trim() : ''
          base[`[SEO] ${m.name} - ${m.noteLabel}`] = note
        }
      }
      for (const m of MM_OTHER_METRICS) {
        const isMedium = m.id === 'MMO06'
        const isQuora = m.id === 'MMO01'
        const prefix = isMedium ? '[Medium]' : isQuora ? '[Quora]' : '[Reddit]'
        base[`${prefix} ${m.name}`] = readField(isQuora || isMedium ? qr : rd, m.id)
      }
      for (const m of MM_VIDEO_METRICS)      base[`[Video] ${m.name}`] = readField(vp, m.id)
      for (const m of MM_AHA_METRICS)        base[`[Aha] ${m.name}`]   = readField(aha, m.id)
      return base
    })
}

function buildSalesSheet(rows: any[]) {
  // Rebuilt against the actual field layout in SalesPage.tsx — the previous
  // version assumed every section followed the same "+10 offset" pattern as
  // TJ→Jahnvi, but Shirin adds an InMail sub-block first and Cold Email/
  // Meeting Tracker interleave raw counts and derived rates differently, so
  // most IDs here were silently attached to the wrong label (several
  // percentage fields were mislabeled as currency/counts, and some real
  // fields were never exported at all). Every ID below is matched 1:1
  // against SalesPage.tsx's <Label> text for its section.
  const SALES_FIELDS: Record<string, string> = {
    // TJ Outreach
    SO01: 'TJ: ICP Targeted This Week',
    SO02: 'TJ: Conn Requests Sent',
    SO03: 'TJ: Accepted Invitations',
    SO04: 'TJ: Acceptance Rate %',
    SO05: 'TJ: Answered Messages',
    SO06: 'TJ: Response Rate %',
    SO07: 'TJ: Hot Leads',
    SO08: 'TJ: Negative Replies',
    SO09: 'TJ: Meetings Booked',
    // Jahnvi (JJ) Outreach
    SO10: 'Jahnvi: ICP Targeted This Week',
    SO11: 'Jahnvi: Conn Requests Sent',
    SO12: 'Jahnvi: Accepted Invitations',
    SO13: 'Jahnvi: Acceptance Rate %',
    SO14: 'Jahnvi: Answered Messages',
    SO15: 'Jahnvi: Response Rate %',
    SO16: 'Jahnvi: Hot Leads',
    SO17: 'Jahnvi: Negative Replies',
    // Shirin Outreach (InMail + LinkedIn)
    SO18: 'Shirin: InMail ICP Targeted',
    SO19: 'Shirin: InMails Sent',
    SO20: 'Shirin: InMails Accepted',
    SO21: 'Shirin: InMail Acceptance Rate %',
    SO22: 'Shirin: LinkedIn Conn Requests Sent',
    SO23: 'Shirin: LinkedIn Accepted',
    SO24: 'Shirin: LinkedIn Acceptance Rate %',
    SO25: 'Shirin: Answered Messages',
    SO26: 'Shirin: Response Rate %',
    SO27: 'Shirin: Hot Leads',
    SO28: 'Shirin: Negative Replies',
    // Cold Email - Waalaxy
    SO29: 'Cold Email: Emails Sent',
    SO30: 'Cold Email: Emails Opened',
    SO31: 'Cold Email: Open Rate %',
    SO32: 'Cold Email: Replies Received',
    SO33: 'Cold Email: Positive Replies (Hot Leads)',
    SO34: 'Cold Email: Negative Replies',
    SO35: 'Cold Email: Response Rate %',
    // Cold Emailing
    SO50: 'Cold Emailing: Emails Sent (Week)',
    SO51: 'Cold Emailing: Replies',
    SO52: 'Cold Emailing: Reply Rate %',
    SO53: 'Cold Emailing: Positive Replies',
    SO54: 'Cold Emailing: Positive Reply Rate %',
    SO55: 'Cold Emailing: Replied with OOO',
    // Enwil / Tejas meeting trackers (same fields as the company total). SE04 / ST04 are the retired "Other" source.
    SE04: 'Enwil Meetings: Via Other (retired)',
    ST04: 'Tejas Meetings: Via Other (retired)',
    ...Object.fromEntries(MEETING_TRACKERS.flatMap(cfg =>
      meetingTrackerFields(cfg).map(f => [f.id, `${cfg.title}: ${f.label}${f.unit && f.kind === 'input' ? ` (${f.unit})` : ''}`]))),
    // Meeting Tracker (company total)
    SO36: 'Meetings: Via LinkedIn',
    SO37: 'Meetings: Via Cold Email',
    SO38: 'Meetings: Via Referral',
    SO39: 'Meetings: Via Other',
    SO56: 'Meetings: Via Website | AI',
    SO57: 'Meetings: Via WA',
    SO58: 'Meetings: Via TJ',
    SO40: 'Meetings: Total Booked',
    SO41: 'Meetings: Completed',
    SO42: 'Meetings: No-Show / Rescheduled',
    SO43: 'Meetings: Completion Rate %',
    SO44: 'Meetings: Proposals Sent',
    SO45: 'Meetings: Follow-ups Sent',
    SO46: 'Meetings: Conversions (New Clients)',
    SO47: 'Meetings: Conversion Rate %',
    SO48: 'Meetings: Avg Deal Size (₹)',
    SO49: 'Meetings: Revenue Closed (₹)',
    SO59: 'Aha Moments: Content Aha Moments',
    SO60: 'Aha Moments: Lead Gen Aha Moments',
  }

  return rows
    .sort((a, b) => a.week_start.localeCompare(b.week_start))
    .map((row: any) => {
      const flat: Record<string, unknown> = {
        ...asRecord(row.tj_outreach),
        ...asRecord(row.jahnvi_outreach),
        ...asRecord(row.shirin_outreach),
        ...asRecord(row.cold_email),
        ...asRecord(row.enwil_meetings),
        ...asRecord(row.tejas_meetings),
        ...asRecord(row.meeting_tracker),
        ...asRecord(row.aha_moments),
      }

      const base: Record<string, unknown> = {
        'Week Start': row.week_start,
        'Week Label': row.week_label ?? '',
      }
      for (const [id, label] of Object.entries(SALES_FIELDS)) {
        if (id === 'SO55') {
          const v = flat[id]
          base[label] = v != null ? (typeof v === 'object' && 'value' in (v as object) ? (v as any).value : v) : ''
          const ceBooked = asRecord(row.cold_email).SO56
          base['Cold Emailing: Meetings Booked'] = ceBooked != null ? (typeof ceBooked === 'object' && 'value' in (ceBooked as object) ? (ceBooked as any).value : ceBooked) : ''
          const ceTargets = asRecord(row.cold_email).SO57 ?? asRecord(row.cold_email).SO61
          base['Cold Emailing: Targets Achieved - 32000'] = ceTargets != null ? (typeof ceTargets === 'object' && 'value' in (ceTargets as object) ? (ceTargets as any).value : ceTargets) : ''
          continue
        }
        const v = (id === 'SO56' || id === 'SO57') ? asRecord(row.meeting_tracker)[id] : flat[id]
        base[label] = v != null ? (typeof v === 'object' && 'value' in (v as object) ? (v as any).value : v) : ''
      }
      return base
    })
}

function buildHealthSheet(
  healthScores: any[],
  clients: { id: string; name: string; company: string | null }[],
) {
  const clientMap = Object.fromEntries(clients.map(c => [c.id, c]))
  return healthScores
    .sort((a, b) => {
      const na = clientMap[a.client_id]?.name ?? ''
      const nb = clientMap[b.client_id]?.name ?? ''
      if (na !== nb) return na.localeCompare(nb)
      return a.week_start.localeCompare(b.week_start)
    })
    .map((h: any) => ({
      'Client': clientMap[h.client_id]?.name ?? '',
      'Company': clientMap[h.client_id]?.company ?? '',
      'Week Start': h.week_start,
      'Health Score': n(h.health_score),
      'Prev Score': n(h.previous_score),
      'Delta': h.health_score != null && h.previous_score != null ? h.health_score - h.previous_score : '',
      'On-Track Streak': n(h.on_track_streak),
      'Posts On-Target Streak': n(h.posts_on_target_streak),
    }))
}

function buildTargetsSheet(
  targets: any[],
  clients: { id: string; name: string }[],
) {
  const clientMap = Object.fromEntries(clients.map(c => [c.id, c]))
  const ALL = [...CONTENT_METRICS, ...LEADGEN_METRICS]
  const metricMap = Object.fromEntries(ALL.map(m => [m.id, m.name]))

  return targets
    .sort((a, b) => {
      const na = clientMap[a.client_id]?.name ?? ''
      const nb = clientMap[b.client_id]?.name ?? ''
      if (na !== nb) return na.localeCompare(nb)
      return a.period.localeCompare(b.period)
    })
    .map((t: any) => ({
      'Client': clientMap[t.client_id]?.name ?? '',
      'Metric ID': t.metric_id,
      'Metric Name': metricMap[t.metric_id] ?? t.metric_id,
      'Target Type': t.target_type ?? '',
      'Period': t.period,
      'Target Value': n(t.target_value),
    }))
}

function buildHighScoresSheet(
  highScores: any[],
  clients: { id: string; name: string }[],
) {
  const clientMap = Object.fromEntries(clients.map(c => [c.id, c]))
  return highScores
    .sort((a, b) => (clientMap[a.client_id]?.name ?? '').localeCompare(clientMap[b.client_id]?.name ?? ''))
    .map((s: any) => ({
      'Client': clientMap[s.client_id]?.name ?? '',
      'Metric ID': s.metric_id,
      'Metric Name': s.metric_name ?? '',
      'Lifetime High': n(s.lifetime_high),
      'Previous High': n(s.previous_high),
      'Achieved Week': s.achieved_week ?? '',
      'Updated At': s.updated_at ? new Date(s.updated_at).toLocaleDateString('en-GB') : '',
    }))
}

// Reads every row of a query in pages (PostgREST returns at most 1000 per request).
async function fetchAllRows(
  build: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: any }>,
): Promise<any[]> {
  const pageSize = 1000
  const rows: any[] = []
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await build(from, from + pageSize - 1)
    if (error) throw error
    rows.push(...(data ?? []))
    if (!data || data.length < pageSize) break
  }
  return rows
}

// ─── main export ─────────────────────────────────────────────────────────────

export async function generateLifetimeExport(options: {
  upToDate: string          // inclusive end date (YYYY-MM-DD)
  fromDate?: string         // optional start date
  clientId?: string         // optional - filter to one client
}) {
  const { upToDate, fromDate, clientId } = options

  const from = fromDate ?? '2000-01-01'
  const [
    clientsRes,
    weeklyData,
    healthScores,
    tjData,
    tjCustomRes,
    mmData,
    salesData,
    targets,
    highScores,
  ] = await Promise.all([
    supabase
      .from('clients')
      .select('id, name, company, status')
      .order('name'),

    // PostgREST caps a plain select at 1000 rows, so every big table is read in
    // ordered pages (and a failed page throws instead of exporting an empty sheet).
    fetchAllRows((a, b) => {
      let q = supabase.from('weekly_data').select('*').lte('week_start', upToDate).gte('week_start', from)
      if (clientId) q = q.eq('client_id', clientId)
      return q.order('week_start').order('id').range(a, b)
    }),

    fetchAllRows((a, b) => supabase.from('client_health_scores').select('*')
      .lte('week_start', upToDate).gte('week_start', from).order('week_start').order('id').range(a, b)),

    fetchAllRows((a, b) => supabase.from('tj_weekly_data').select('*')
      .lte('week_start', upToDate).gte('week_start', from).order('week_start').range(a, b)),

    supabase
      .from('tj_custom_metrics')
      .select('*')
      .eq('archived', false)
      .order('sort_order')
      .order('created_at'),

    fetchAllRows((a, b) => supabase.from('mm_weekly_data').select('*')
      .lte('week_start', upToDate).gte('week_start', from).order('week_start').range(a, b)),

    fetchAllRows((a, b) => supabase.from('sales_weekly_data').select('*')
      .lte('week_start', upToDate).gte('week_start', from).order('week_start').range(a, b)),

    fetchAllRows((a, b) => {
      let q = supabase.from('targets').select('*')
      if (clientId) q = q.eq('client_id', clientId)
      return q.order('id').range(a, b)
    }),

    fetchAllRows((a, b) => {
      let q = supabase.from('high_scores').select('*')
      if (clientId) q = q.eq('client_id', clientId)
      return q.order('client_id').order('metric_id').range(a, b)
    }),
  ])
  if (clientsRes.error) throw clientsRes.error
  if (tjCustomRes.error) throw tjCustomRes.error
  const clients = clientsRes.data
  const tjCustomMetrics = tjCustomRes.data

  const allClients = clients ?? []
  const displayClients = clientId ? allClients.filter(c => c.id === clientId) : allClients

  const clientRows = buildClientSheet(weeklyData ?? [], displayClients, healthScores ?? [])
  const healthRows = buildHealthSheet(
    clientId
      ? (healthScores ?? []).filter(h => h.client_id === clientId)
      : healthScores ?? [],
    displayClients,
  )
  const tjRows = !clientId ? buildTjSheet(tjData ?? [], tjCustomMetrics ?? []) : []
  const mmRows = !clientId ? buildMmSheet(mmData ?? []) : []
  const salesRows = !clientId ? buildSalesSheet(salesData ?? []) : []
  const targetRows = buildTargetsSheet(targets ?? [], displayClients)
  const hsRows = buildHighScoresSheet(highScores ?? [], displayClients)

  const summaryData: ExportCell[][] = [
    ['Export Summary', ''],
    ['Generated At', new Date().toLocaleString('en-IN')],
    ['Up To Date', upToDate],
    ['From Date', fromDate ?? 'All time'],
    ['Client Filter', clientId ? (displayClients[0]?.name ?? clientId) : 'All clients'],
    ['', ''],
    ['Sheet', 'Row Count'],
    ['Client Weekly Data', clientRows.length],
    ['Health Scores', healthRows.length],
    ...(!clientId ? [
      ['TJ Brand', (tjData ?? []).length],
      ['MM Content', (mmData ?? []).length],
      ['Sales & Outreach', (salesData ?? []).length],
    ] : []),
    ['Targets', targetRows.length],
    ['High Scores', hsRows.length],
  ]
  const sheets = [
    { data: summaryData, sheet: 'Summary', columns: [{ width: 24 }, { width: 24 }] },
    ...(clientRows.length ? [{ ...objectRowsToSheet(clientRows), sheet: 'Client Weekly Data' }] : []),
    ...(healthRows.length ? [{ ...objectRowsToSheet(healthRows), sheet: 'Health Scores' }] : []),
    ...(tjRows.length ? [{ ...objectRowsToSheet(tjRows), sheet: 'TJ Brand' }] : []),
    ...(mmRows.length ? [{ ...objectRowsToSheet(mmRows), sheet: 'MM Content' }] : []),
    ...(salesRows.length ? [{ ...objectRowsToSheet(salesRows), sheet: 'Sales & Outreach' }] : []),
    ...(targetRows.length ? [{ ...objectRowsToSheet(targetRows), sheet: 'Targets' }] : []),
    ...(hsRows.length ? [{ ...objectRowsToSheet(hsRows), sheet: 'High Scores' }] : []),
  ]

  // Trigger download
  const clientLabel = clientId ? `_${displayClients[0]?.name?.replace(/\s+/g, '-') ?? clientId}` : ''
  const fileName = `myntmore-export${clientLabel}_upto-${upToDate}.xlsx`
  await writeExcelFile(sheets).toFile(fileName)
}

// ─── legacy weekly text summary (kept for backward compat) ──────────────────

export async function generateWeeklySummary(weekStart: string) {
  const [
    { data: healthScores },
    { data: weeklyData },
    { data: clients },
    { data: alerts },
    { data: records },
    { data: actionables },
    { data: tjData },
    { data: salesData },
  ] = await Promise.all([
    supabase.from('client_health_scores').select('*').eq('week_start', weekStart),
    supabase.from('weekly_data').select('*').eq('week_start', weekStart),
    supabase.from('clients').select('id, name, company').eq('status', 'active'),
    supabase.from('client_alerts').select('*, clients(name)').eq('week_start', weekStart).eq('is_resolved', false),
    supabase.from('high_scores').select('*').eq('achieved_week', weekStart),
    supabase.from('actionables').select('*').eq('week_start', weekStart),
    supabase.from('tj_weekly_data').select('*').eq('week_start', weekStart).maybeSingle(),
    supabase.from('sales_weekly_data').select('*').eq('week_start', weekStart).maybeSingle(),
  ])

  // weekStart parses as UTC midnight — format in UTC too, or the printed
  // header shows a day earlier than the real week_start for any
  // negative-UTC-offset viewer (e.g. the Americas).
  let text = `MYNTMORE WEEKLY REVIEW - ${new Date(weekStart).toLocaleDateString('en-US', { timeZone: 'UTC' })} – ${new Date(new Date(weekStart).getTime() + 6 * 24 * 60 * 60 * 1000).toLocaleDateString('en-US', { timeZone: 'UTC' })}\n`
  text += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`
  text += `CLIENT PERFORMANCE SNAPSHOT\n────────────────────────────\n`

  clients?.forEach(client => {
    const health = healthScores?.find(h => h.client_id === client.id)
    const data = weeklyData?.find(w => w.client_id === client.id)
    const score = health?.health_score ?? '-'
    const delta = health?.previous_score != null && typeof health.health_score === 'number' ? health.health_score - health.previous_score : 0
    const deltaText = delta > 0 ? `↑${delta}` : delta < 0 ? `↓${Math.abs(delta)}` : `→0`
    const meetings = (data?.leadgen_metrics as any)?.L24?.value ?? 0
    const positiveReplies = (data?.leadgen_metrics as any)?.L15?.value ?? 0
    const posts = readTotalPosts(data?.content_metrics as any)
    text += `${client.name.split(' ')[0].padEnd(12)} | Score: ${score.toString().padEnd(3)} (${deltaText.padEnd(3)}) | Mtg: ${meetings.toString().padEnd(2)} | Pos Replies: ${positiveReplies.toString().padEnd(2)} | Posts: ${posts}/5 ${posts >= 5 ? '✓' : ''}\n`
  })

  if (tjData) {
    const tj = tjData as any
    text += `\nTJ PERSONAL BRAND\n────────────────────────────\n`
    text += `IG: ${tj.instagram?.TJI11?.value || '-'} followers (+${tj.instagram?.TJI10?.value || '0'})\n`
    text += `YT: ${tj.youtube?.TJY07?.value || '-'} subs (+${tj.youtube?.TJY06?.value || '0'})\n`
    text += `News: ${tj.email_newsletter?.TJP08?.value || '-'} emails sent\n`
  }

  if (salesData) {
    text += `\nSALES & OUTREACH\n────────────────────────────\n`
    const m = (salesData as any).meeting_tracker || {}
    // SO42 is "No-Show / Rescheduled" (see SALES_FIELDS above) — SO44 is the
    // actual "Proposals Sent" field this line is meant to report.
    text += `Booked: ${m.SO40 || '0'} | Proposals: ${m.SO44 || '0'} | Conversions: ${m.SO46 || '0'}\n`
    text += `Revenue: ₹${(parseFloat(m.SO49 || 0) / 100000).toFixed(1)}L\n`
  }

  text += `\n⚠️ ALERTS\n`
  alerts?.forEach(alert => { text += `${(alert as any).clients?.name} - ${alert.alert_message}\n` })
  if (!alerts || alerts.length === 0) text += `No active alerts.\n`

  text += `\n🏆 NEW RECORDS THIS WEEK\n`
  const clientNameById = new Map((clients ?? []).map(c => [c.id, c.name]))
  records?.filter((r: any) => !LOWER_IS_BETTER_METRIC_IDS.has(r.metric_id)).forEach((record: any) => {
    text += `${clientNameById.get(record.client_id) ?? 'Unknown client'} - ${record.metric_name}: ${record.lifetime_high} (prev best: ${record.previous_high || '-'})\n`
  })
  if (!records || !records.some((r: any) => !LOWER_IS_BETTER_METRIC_IDS.has(r.metric_id))) text += `No new records set.\n`

  const openActions = actionables?.filter(a => a.status !== 'done').length ?? 0
  text += `\n✅ OPEN ACTIONABLES: ${openActions}\n\n`
  text += `Generated by Myntmore Dashboard OS · command.myntmore.com`
  return text
}
