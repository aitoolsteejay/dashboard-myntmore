import { CUMULATIVE_METRIC_IDS, periodTotal } from '@/data/metricSemantics'
import { nowAsIST } from '@/utils/dateUtils'
import React, { useState, useEffect, useMemo } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { supabase } from '@/integrations/supabase/client'
import { useAuth } from '@/lib/auth'
import { buildWeekMetrics, formatPct } from '@/utils/metricCalculations'
import { RATE_DEPENDENCIES, computeVolumeWeightedRate } from '@/utils/rateAggregation'
import { CONTENT_METRICS, LEADGEN_METRICS, ALL_METRICS, Metric } from '@/data/metrics'
import { fetchEffectiveMetrics } from '@/hooks/useEffectiveMetrics'
import { formatDashboardValue } from '@/utils/dataUtils'
import { readMetricScalar } from '@/utils/readMetric'
import { getWeekOptions, getPreviousWeekStart, getWeeksInSameMonth } from '@/utils/weekUtils'
import { CampaignMonthTable } from '@/components/monday/CampaignMonthTable'
import { CampaignDetailsDialog } from '@/components/portal/CampaignDetailsDialog'
import { ClientActionPlan } from '@/components/portal/ClientActionPlan'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, LineChart, Line, Legend
} from 'recharts'
import { LogOut, TrendingUp, Users, FileText, BarChart2, Loader2, ArrowUpRight, ArrowDownRight, Minus, Calendar, Table2, ArrowLeftRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import myntmoreLogo from '@/assets/myntmore-logo.png'
import { assertClientRow, assertClientRows } from '@/utils/clientScope'
import { AHA_CATEGORY_LABELS, getAhaMomentCategory } from '@/utils/ahaMoments'
import { toast } from 'sonner'

// ─── Reports tab helpers ────────────────────────────────────────────────────

function snapToMonday(dateStr: string): string {
  const d = new Date(dateStr)
  const dow = d.getUTCDay()
  d.setUTCDate(d.getUTCDate() - (dow === 0 ? 6 : dow - 1))
  return d.toISOString().split('T')[0]
}

function getMondaysBetween(from: string, to: string): string[] {
  if (!from || !to) return []
  const weeks: string[] = []
  const cursor = new Date(snapToMonday(from))
  const end = new Date(to)
  while (cursor <= end) {
    weeks.push(cursor.toISOString().split('T')[0])
    cursor.setUTCDate(cursor.getUTCDate() + 7)
  }
  return weeks
}

function getNWeeksBack(n: number): { from: string; to: string } {
  const today = nowAsIST()
  const dow = today.getUTCDay()
  const monday = new Date(today)
  monday.setUTCDate(today.getUTCDate() - (dow === 0 ? 6 : dow - 1))
  const to = monday.toISOString().split('T')[0]
  const from = new Date(monday)
  from.setUTCDate(monday.getUTCDate() - (n - 1) * 7)
  return { from: from.toISOString().split('T')[0], to }
}

function getMonthRange(offset: number): { from: string; to: string } {
  const d = nowAsIST()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + offset)
  const year = d.getUTCFullYear(), month = d.getUTCMonth()
  // A week belongs to the month containing its Monday (matching
  // MonthlyProgressPage.tsx's getWeeksInMonth) — start from the first Monday
  // ON OR AFTER the 1st, not the raw 1st itself. getMondaysBetween below
  // snaps `from` BACKWARD to the nearest Monday if it isn't one already, so
  // passing the bare 1st here (e.g. Tue Sep 1) pulled in a trailing week
  // (Mon Aug 31) that's mostly the *previous* month's data.
  const first = new Date(Date.UTC(year, month, 1))
  const dow = first.getUTCDay()
  first.setUTCDate(first.getUTCDate() + (dow === 0 ? 1 : (8 - dow) % 7))
  return {
    from: first.toISOString().split('T')[0],
    to: new Date(Date.UTC(year, month + 1, 0)).toISOString().split('T')[0],
  }
}

function fmtWeekShort(dateStr: string): string {
  const d = new Date(dateStr)
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
}

function achTextColor(pct: number | null): string {
  if (pct === null) return ''
  if (pct >= 100) return 'text-blue-600'
  if (pct >= 75) return 'text-green-600'
  if (pct >= 50) return 'text-amber-600'
  return 'text-red-600'
}

function achBgColor(pct: number | null): string {
  if (pct === null) return ''
  if (pct >= 100) return 'bg-blue-50'
  if (pct >= 75) return 'bg-green-50'
  if (pct >= 50) return 'bg-amber-50'
  return 'bg-red-50'
}

function achBadge(pct: number | null) {
  if (pct === null) return null
  if (pct >= 100) return { label: 'Hit!', cls: 'bg-blue-100 text-blue-700 border-blue-200' }
  if (pct >= 75) return { label: 'On Track', cls: 'bg-green-100 text-green-700 border-green-200' }
  if (pct >= 50) return { label: 'Behind', cls: 'bg-amber-100 text-amber-700 border-amber-200' }
  return { label: 'Critical', cls: 'bg-red-100 text-red-700 border-red-200' }
}

type DatePreset = '4w' | '8w' | '12w' | 'this_month' | 'last_month' | 'lifetime' | 'custom'
type ViewMode = 'table' | 'trends' | 'summary'
type CategoryFilter = 'all' | 'content' | 'leadgen'
type PerformancePeriod = 'weekly' | 'monthly'

const DATE_PRESETS: { id: DatePreset; label: string }[] = [
  { id: '4w', label: 'Last 4W' },
  { id: '8w', label: 'Last 8W' },
  { id: '12w', label: 'Last 12W' },
  { id: 'this_month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'lifetime', label: 'Lifetime' },
  { id: 'custom', label: 'Custom' },
]

const GOLD = '#FFC947'

// Metrics to highlight in the overview cards
const OVERVIEW_METRICS = [
  { id: 'C09', label: 'Total Posts', icon: FileText },
  { id: 'C36', label: 'In-Network Share', icon: Users, percentage: true },
  { id: 'C37', label: 'Out-of-Network Share', icon: ArrowLeftRight, percentage: true },
  { id: 'C10', label: 'Total Impressions', icon: BarChart2 },
  { id: 'C26', label: 'Avg Impressions / Post', icon: BarChart2 },
  { id: 'L10', label: 'Connection Requests', icon: Users },
  { id: 'L24', label: 'Meetings Booked', icon: TrendingUp },
]

// Metrics to show trend charts for
const TREND_METRICS = [
  { id: 'C10', label: 'Impressions', color: '#FFC947' },
  { id: 'C09', label: 'Total Posts', color: '#60A5FA' },
  { id: 'L10', label: 'Connection Requests Sent', color: '#34D399' },
  { id: 'L24', label: 'Meetings Booked', color: '#F472B6' },
]

function formatVal(val: any): string {
  if (val === null || val === undefined || val === '') return '-'
  const n = Number(val)
  if (isNaN(n)) return '-'
  return n.toLocaleString('en-IN')
}

function Delta({ curr, prev }: { curr: any; prev: any }) {
  // A real 0 (5 posts -> 0) is data, not "missing" — only null/blank is.
  const missing = (v: any) => v === null || v === undefined || v === ''
  const c = Number(curr), p = Number(prev)
  if (missing(curr) || missing(prev) || isNaN(c) || isNaN(p)) return <span className="text-muted-foreground">-</span>
  const diff = c - p
  if (diff === 0) return <span className="text-muted-foreground flex items-center gap-0.5"><Minus className="w-3 h-3" />0</span>
  const pctText = p === 0 ? '' : ` (${Math.abs(Math.round((diff / p) * 100))}%)`
  return diff > 0
    ? <span className="text-green-600 font-bold flex items-center gap-0.5"><ArrowUpRight className="w-3 h-3" />+{formatVal(diff)}<span className="text-xs font-normal opacity-70">{pctText}</span></span>
    : <span className="text-red-500 font-bold flex items-center gap-0.5"><ArrowDownRight className="w-3 h-3" />{formatVal(diff)}<span className="text-xs font-normal opacity-70">{pctText}</span></span>
}

function aggregatePeriodMetrics(rows: any[], extraMetrics: Metric[] = []): Record<string, any> | null {
  if (!rows.length) return null
  const builtRows = rows
    .slice()
    .sort((a, b) => (a.week_start ?? '').localeCompare(b.week_start ?? ''))
    .map(row => buildWeekMetrics(row, extraMetrics))
    .filter(Boolean) as Record<string, any>[]
  if (!builtRows.length) return null

  const totals: Record<string, any> = {}
  const latestValueMetrics = CUMULATIVE_METRIC_IDS

  for (const metric of [...ALL_METRICS, ...extraMetrics]) {
    if (metric.type === 'auto' || metric.type === 'textarea' || metric.type === 'boolean') continue
    // Number(null) is 0 — a blank/unsubmitted week must not count as a real 0.
    const values = builtRows
      .map(row => row[metric.id])
      .filter(v => v !== null && v !== undefined && v !== '')
      .map(Number)
      .filter(Number.isFinite)
    if (!values.length) {
      totals[metric.id] = null
    } else if (latestValueMetrics.has(metric.id)) {
      totals[metric.id] = values[values.length - 1]
    } else if (metric.type === 'percentage') {
      // Any percentage-type metric (standard or custom) is a per-week rate —
      // average it across weeks, don't sum it. A hardcoded id allowlist here
      // (previously just C34-C37) silently summed every custom percentage
      // metric instead, and any future standard one, since it wouldn't be
      // added to that list. The L05/L12/L14/L17/L18/L21/L26 rate metrics are
      // recomputed from raw numerator/denominator totals below regardless of
      // what this branch produces for them.
      totals[metric.id] = Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 100) / 100
    } else {
      totals[metric.id] = values.reduce((sum, value) => sum + value, 0)
    }
  }

  const impressions = Number(totals.C10 || 0)

  totals.C09 = Number(totals.C06 || 0) + Number(totals.C07 || 0) + Number(totals.C08 || 0)
  totals.C26 = totals.C09 > 0 ? Math.round((impressions / totals.C09) * 100) / 100 : null
  totals.L05 = totals.L02 > 0 ? Math.min(100, Math.round((totals.L03 / totals.L02) * 10000) / 100) : null
  totals.L12 = totals.L10 > 0 ? Math.min(100, Math.round((totals.L11 / totals.L10) * 10000) / 100) : null
  totals.L14 = totals.L11 > 0 ? Math.min(100, Math.round((totals.L13 / totals.L11) * 10000) / 100) : null
  totals.L17 = totals.L13 > 0 ? Math.min(100, Math.round((totals.L15 / totals.L13) * 10000) / 100) : null
  totals.L18 = totals.L13 > 0 ? Math.min(100, Math.round((totals.L16 / totals.L13) * 10000) / 100) : null
  totals.L21 = totals.L19 > 0 ? Math.min(100, Math.round((totals.L20 / totals.L19) * 10000) / 100) : null
  totals.L26 = totals.L24 > 0 ? Math.min(100, Math.round((totals.L25 / totals.L24) * 10000) / 100) : null
  return totals
}

export function ClientPortalPage() {
  const { user, clientRecord, isClient, isAdmin, loading: authLoading, signOut } = useAuth()
  const navigate = useNavigate()
  const weekOptions = useMemo(() => getWeekOptions(12), [])
  const [selectedWeek, setSelectedWeek] = useState(getPreviousWeekStart())
  const [performancePeriod, setPerformancePeriod] = useState<PerformancePeriod>('weekly')
  const [selectedMonth, setSelectedMonth] = useState(() => getPreviousWeekStart().slice(0, 7))
  const [activeTab, setActiveTab] = useState<'overview' | 'content' | 'leadgen' | 'campaigns' | 'actions' | 'trends' | 'reports' | 'highlights'>('overview')
  const [currentData, setCurrentData] = useState<any>(null)
  const [prevData, setPrevData] = useState<any>(null)
  const [historyData, setHistoryData] = useState<any[]>([])
  const [campaigns, setCampaigns] = useState<any[]>([])
  const [selectedCampaign, setSelectedCampaign] = useState<any | null>(null)
  const [ahaMoments, setAhaMoments] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [mtdData, setMtdData] = useState<any[]>([])
  const [previousMonthData, setPreviousMonthData] = useState<any[]>([])
  const monthOptions = useMemo(() => Array.from({ length: 12 }, (_, offset) => {
    const date = nowAsIST()
    date.setUTCDate(1)
    date.setUTCMonth(date.getUTCMonth() - offset)
    return {
      value: date.toISOString().slice(0, 7),
      label: date.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
    }
  }), [])
  const monthWeeks = useMemo(
    () => getWeeksInSameMonth(performancePeriod === 'monthly' ? `${selectedMonth}-01` : selectedWeek),
    [performancePeriod, selectedMonth, selectedWeek],
  )

  // Reports tab state
  const [reportWeeklyData, setReportWeeklyData] = useState<any[]>([])
  const [reportTargets, setReportTargets] = useState<any[]>([])
  const [reportLoading, setReportLoading] = useState(false)
  const [datePreset, setDatePreset] = useState<DatePreset>('8w')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')
  const [reportCategory, setReportCategory] = useState<CategoryFilter>('all')
  const [reportView, setReportView] = useState<ViewMode>('table')
  const [earliestWeekStart, setEarliestWeekStart] = useState<string | null>(null)
  const [customMetrics, setCustomMetrics] = useState<Metric[]>([])

  // Earliest week of real data on file for this client — powers the "Lifetime" preset.
  useEffect(() => {
    if (!clientRecord) return
    supabase.from('weekly_data').select('client_id, week_start')
      .eq('client_id', clientRecord.id)
      .order('week_start', { ascending: true })
      .limit(1)
      .then(({ data, error }: { data: any[] | null; error: any }) => {
        if (error) { console.error('Failed to load earliest week:', error); return }
        try {
          setEarliestWeekStart(assertClientRows(data, clientRecord.id, 'earliest week')[0]?.week_start ?? null)
        } catch (assertError) {
          console.error('Failed to load earliest week:', assertError)
        }
      })
  }, [clientRecord])

  // This client's own custom metrics, defined in Settings > Metric Fields.
  useEffect(() => {
    if (!clientRecord) return
    fetchEffectiveMetrics(clientRecord.id).then(effective => {
      setCustomMetrics(effective.all.filter(m => !ALL_METRICS.some(std => std.id === m.id)))
    })
  }, [clientRecord])

  const reportDateRange = useMemo(() => {
    if (datePreset === '4w') return getNWeeksBack(4)
    if (datePreset === '8w') return getNWeeksBack(8)
    if (datePreset === '12w') return getNWeeksBack(12)
    if (datePreset === 'this_month') return getMonthRange(0)
    if (datePreset === 'last_month') return getMonthRange(-1)
    if (datePreset === 'lifetime') return { from: earliestWeekStart ?? getNWeeksBack(52).from, to: getNWeeksBack(1).to }
    return { from: customFrom, to: customTo }
  }, [datePreset, customFrom, customTo, earliestWeekStart])

  const reportWeekList = useMemo(() => getMondaysBetween(reportDateRange.from, reportDateRange.to), [reportDateRange])

  useEffect(() => {
    if (!clientRecord || activeTab !== 'reports' || reportWeekList.length === 0) return
    setReportLoading(true)
    Promise.all([
      supabase.from('weekly_data').select('*')
        .eq('client_id', clientRecord.id)
        .gte('week_start', reportWeekList[0])
        .lte('week_start', reportWeekList[reportWeekList.length - 1]),
      supabase.from('targets').select('*')
        .eq('client_id', clientRecord.id)
        .eq('target_type', 'weekly')
        // Targets aren't re-entered every week — include earlier-set ones.
        .lte('period', reportWeekList[reportWeekList.length - 1]),
    ]).then(([{ data: wd }, { data: tg }]) => {
      setReportWeeklyData(assertClientRows(wd, clientRecord.id, 'report metrics'))
      setReportTargets(assertClientRows(tg, clientRecord.id, 'report targets'))
      setReportLoading(false)
    }).catch(error => {
      setReportWeeklyData([])
      setReportTargets([])
      setReportLoading(false)
      toast.error(error.message)
    })
  }, [clientRecord, activeTab, reportWeekList.join(',')])

  const reportAvailableMetrics = useMemo(() => {
    const base = [...ALL_METRICS, ...customMetrics].filter(m => m.type !== 'textarea' && m.type !== 'boolean' && m.type !== 'slider')
    return reportCategory === 'content' ? base.filter(m => m.category === 'content')
      : reportCategory === 'leadgen' ? base.filter(m => m.category === 'leadgen')
      : base
  }, [reportCategory, customMetrics])

  const getReportCellValue = (weekStart: string, metricId: string): number | null => {
    const row = reportWeeklyData.find(r => r.week_start === weekStart)
    if (!row) return null
    const built = buildWeekMetrics(row, customMetrics)
    const val = built?.[metricId as keyof typeof built]
    if (val === null || val === undefined) return null
    const n = Number(val)
    return isNaN(n) ? null : n
  }

  // A rate metric's Total/Avg across weeks can't be a sum or a simple mean of
  // each week's already-computed rate — recompute one volume-weighted value
  // from each week's summed raw numerator/denominator instead.
  const getReportVolumeWeightedRate = (weekStarts: string[], metricId: string): number | null => {
    const deps = RATE_DEPENDENCIES[metricId]
    if (!deps) return null
    const rows = weekStarts
      .map(w => reportWeeklyData.find(r => r.week_start === w))
      .filter(Boolean)
    const category = ALL_METRICS.find(m => m.id === metricId)?.category === 'content' ? 'content' : 'leadgen'
    return computeVolumeWeightedRate(rows, metricId, category)
  }

  const getReportTarget = (metricId: string, weekStart?: string): number | null => {
    let t = weekStart
      ? reportTargets.find(t => t.metric_id === metricId && t.period === weekStart)
      : null
    if (!t) {
      const all = reportTargets
        .filter(t => t.metric_id === metricId && t.target_value !== null)
        .sort((a, b) => (b.period ?? '').localeCompare(a.period ?? ''))
      t = all[0] ?? null
    }
    if (!t?.target_value) return null
    const n = Number(t.target_value)
    return isNaN(n) ? null : n
  }

  // Redirect non-clients away - but only to a destination they can actually
  // land on. Bouncing every non-client to /dashboard creates an infinite
  // redirect loop for accounts that are neither a client nor an admin
  // (e.g. a team member without a role assigned yet), since /dashboard's
  // own guard immediately redirects non-admins back to /portal.
  useEffect(() => {
    if (authLoading) return
    if (!user) { navigate({ to: '/login' }); return }
    if (!isClient && isAdmin) { navigate({ to: '/dashboard' }); return }
  }, [authLoading, user, isClient, isAdmin])

  useEffect(() => {
    if (!clientRecord) return
    fetchData()
    fetchCampaigns()
    ;(supabase as any).from('aha_moments').select('*')
      .eq('client_id', clientRecord.id)
      .order('created_at', { ascending: false })
      .then(({ data }: { data: any[] | null }) => setAhaMoments(assertClientRows(data, clientRecord.id, 'highlights')))
      .catch((error: Error) => { setAhaMoments([]); toast.error(error.message) })
  }, [clientRecord, selectedWeek, selectedMonth, performancePeriod])

  const fetchCampaigns = async () => {
    if (!clientRecord) return
    try {
      const { data } = await supabase
      .from('campaigns')
      .select('*')
      .eq('client_id', clientRecord.id)
      .order('created_at', { ascending: false })

    const scopedCampaigns = assertClientRows(data, clientRecord.id, 'campaigns')
    if (scopedCampaigns.length === 0) {
      setCampaigns([])
      return
    }

    const { data: cdata } = await supabase
      .from('campaign_weekly_data')
      .select('*')
      .eq('client_id', clientRecord.id)
      .in('campaign_id', scopedCampaigns.map(c => c.id))

    const scopedCampaignWeeks = assertClientRows(cdata, clientRecord.id, 'campaign weekly data')

    const enriched = scopedCampaigns.map(c => {
      const byWeek: Record<string, any> = {}
      scopedCampaignWeeks.filter(r => r.campaign_id === c.id).forEach(r => {
        byWeek[r.week_start] = r
      })
      return { ...c, byWeek }
    })

    const sortedCampaigns = enriched.slice().sort((a, b) => {
      const aActive = String(a.status).toLowerCase() === 'active'
      const bActive = String(b.status).toLowerCase() === 'active'
      if (aActive !== bActive) return aActive ? -1 : 1

      const aDate = a.started_date || a.created_at || ''
      const bDate = b.started_date || b.created_at || ''
      const dateOrder = bDate.localeCompare(aDate)
      if (dateOrder !== 0) return dateOrder
      return String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' })
    })

      setCampaigns(sortedCampaigns)
    } catch (error: any) {
      setCampaigns([])
      toast.error(error.message || 'Campaign isolation check failed.')
    }
  }

  const fetchData = async () => {
    if (!clientRecord) return
    setLoading(true)
    try {
      // Month boundaries for the selected reporting period
      const periodMonth = performancePeriod === 'monthly' ? selectedMonth : selectedWeek.slice(0, 7)
      const selDate = new Date(`${periodMonth}-01T00:00:00Z`)
      const year = selDate.getUTCFullYear(), month = selDate.getUTCMonth()
      const monthStart = new Date(Date.UTC(year, month, 1)).toISOString().split('T')[0]
      const monthEnd = new Date(Date.UTC(year, month + 1, 0)).toISOString().split('T')[0]
      const previousMonthStart = new Date(Date.UTC(year, month - 1, 1)).toISOString().split('T')[0]
      const previousMonthEnd = new Date(Date.UTC(year, month, 0)).toISOString().split('T')[0]

      const [
        { data: curr },
        { data: history },
        { data: mtdRows },
        { data: previousMonthRows },
      ] = await Promise.all([
        supabase.from('weekly_data').select('client_id, content_metrics, leadgen_metrics, content_submitted_at, leadgen_submitted_at, week_start')
          .eq('client_id', clientRecord.id).eq('week_start', selectedWeek).maybeSingle(),
        supabase.from('weekly_data').select('client_id, content_metrics, leadgen_metrics, content_submitted_at, leadgen_submitted_at, week_start, week_label')
          .eq('client_id', clientRecord.id).order('week_start', { ascending: false }).limit(12),
        supabase.from('weekly_data').select('client_id, content_metrics, leadgen_metrics, content_submitted_at, leadgen_submitted_at, week_start')
          .eq('client_id', clientRecord.id)
          .gte('week_start', monthStart)
          .lte('week_start', monthEnd),
        supabase.from('weekly_data').select('client_id, content_metrics, leadgen_metrics, content_submitted_at, leadgen_submitted_at, week_start')
          .eq('client_id', clientRecord.id)
          .gte('week_start', previousMonthStart)
          .lte('week_start', previousMonthEnd),
      ])
      setCurrentData(assertClientRow(curr, clientRecord.id, 'weekly data'))
      setMtdData(assertClientRows(mtdRows, clientRecord.id, 'monthly metrics'))
      setPreviousMonthData(assertClientRows(previousMonthRows, clientRecord.id, 'previous monthly metrics'))

      // Previous week
      const selectedIdx = weekOptions.findIndex(w => w.weekStart === selectedWeek)
      const prevWeek = weekOptions[selectedIdx + 1]?.weekStart
      if (prevWeek) {
        const { data: prev } = await supabase.from('weekly_data')
          .select('client_id, content_metrics, leadgen_metrics, content_submitted_at, leadgen_submitted_at').eq('client_id', clientRecord.id)
          .eq('week_start', prevWeek).maybeSingle()
        setPrevData(assertClientRow(prev, clientRecord.id, 'previous weekly data'))
      } else {
        setPrevData(null)
      }

      setHistoryData(assertClientRows(history, clientRecord.id, 'history').reverse())
    } catch (error: any) {
      setCurrentData(null)
      setPrevData(null)
      setHistoryData([])
      setMtdData([])
      setPreviousMonthData([])
      toast.error(error.message || 'Client data isolation check failed.')
    } finally {
      setLoading(false)
    }
  }

  const handleSignOut = async () => {
    await signOut()
    navigate({ to: '/login' })
  }

  if (authLoading || (!isClient && isAdmin)) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-gold" />
      </div>
    )
  }

  if (!isClient) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 text-center px-4">
        <p className="font-semibold">Your account isn't linked to a client yet.</p>
        <p className="text-sm text-muted-foreground">Ask an admin to assign you a role or link your account to a client.</p>
        <Button variant="outline" onClick={handleSignOut} className="mt-2">Sign out</Button>
      </div>
    )
  }

  if (!clientRecord) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-gold" />
      </div>
    )
  }

  const currentBuilt = performancePeriod === 'monthly' ? aggregatePeriodMetrics(mtdData, customMetrics) : buildWeekMetrics(currentData, customMetrics)
  const prevBuilt = performancePeriod === 'monthly' ? aggregatePeriodMetrics(previousMonthData, customMetrics) : buildWeekMetrics(prevData, customMetrics)

  const currentPeriodLabel = performancePeriod === 'monthly' ? 'This Month' : 'This Week'
  const previousPeriodLabel = performancePeriod === 'monthly' ? 'Prev Month' : 'Prev Week'

  // Chart data
  const chartData = historyData.map(row => {
    const built = buildWeekMetrics(row, customMetrics)
    const label = row.week_label?.split(' – ')[0] || row.week_start?.slice(5) || ''
    const entry: Record<string, any> = { week: label }
    TREND_METRICS.forEach(m => {
      entry[m.id] = Number(built?.[m.id as keyof typeof built] ?? 0) || 0
    })
    return entry
  })

  const customContentMetrics = customMetrics.filter(m => m.category === 'content' && m.type !== 'textarea')
  const customLeadgenMetrics = customMetrics.filter(m => m.category === 'leadgen' && m.type !== 'textarea')
  const contentMetrics = [...CONTENT_METRICS.filter(m => m.group !== 'Qualitative' && m.type !== 'boolean' && m.type !== 'textarea'), ...customContentMetrics]
  const leadgenMetrics = [...LEADGEN_METRICS.filter(m => m.group !== 'Qualitative' && m.type !== 'boolean' && m.type !== 'textarea'), ...customLeadgenMetrics]
  const contentMetricGroups = [
    { name: 'Performance', label: 'Audience Performance', description: 'How your published content performed with your audience.' },
    { name: 'Post Output', label: 'Content Published', description: 'The content delivered and published during this period.' },
    { name: 'Production Pipeline', label: 'Content Pipeline', description: 'Work currently moving through ideation, drafting and approval.' },
    { name: 'Email Newsletter', label: 'Email Newsletter Performance', description: 'Email newsletter output, audience and engagement.' },
    { name: 'LinkedIn Newsletter', label: 'LinkedIn Newsletter Performance', description: 'LinkedIn newsletter subscribers, issues, views and open rate.' },
    { name: 'Custom', label: 'Custom Metrics', description: 'Metrics tracked specifically for your account.' },
  ].map(group => ({
    ...group,
    metrics: contentMetrics.filter(metric => metric.group === group.name),
  })).filter(group => group.metrics.length > 0)

  const formatContentMetric = (metric: Metric, value: unknown) =>
    metric.unit === '%' ? formatPct(value as number) : formatVal(value)
  const leadgenMetricGroups = [
    { name: 'Connection Request Outreach', label: 'Campaign Outreach', description: 'Prospects contacted and how they responded to the campaign.' },
    { name: 'InMail Outreach', label: 'InMail Outreach', description: 'Performance of direct LinkedIn InMail activity.' },
    { name: 'Existing Connections', label: 'Existing Network', description: 'Conversations and opportunities generated from existing connections.' },
    { name: 'Pipeline & Conversion', label: 'Leads & Meetings', description: 'Qualified outcomes created from outreach activity.' },
    { name: 'Custom', label: 'Custom Metrics', description: 'Metrics tracked specifically for your account.' },
  ].map(group => ({
    ...group,
    metrics: leadgenMetrics.filter(metric => metric.group === group.name),
  })).filter(group => group.metrics.length > 0)

  const formatLeadgenMetric = (metric: Metric, value: unknown) =>
    metric.unit === '%' ? formatPct(value as number) : formatVal(value)

  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'content', label: 'Content' },
    { id: 'leadgen', label: 'Lead Gen' },
    { id: 'campaigns', label: 'Campaigns' },
    { id: 'actions', label: 'Action Plan' },
    { id: 'trends', label: 'Trends' },
    { id: 'highlights', label: '✨ Highlights' },
    { id: 'reports', label: 'Reports' },
  ] as const

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b shadow-sm sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-6 py-3 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <a href="https://myntmore.com" target="_blank" rel="noopener noreferrer">
              <img src={myntmoreLogo} alt="Myntmore" className="h-10 object-contain" />
            </a>
            <div className="h-6 w-px bg-border" />
            <div>
              <p className="text-sm font-black tracking-tight">{clientRecord?.name}</p>
              <p className="text-[10px] text-muted-foreground uppercase tracking-widest">{clientRecord?.company}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Badge variant="outline" className="text-xs font-bold border-gold/40 text-gold bg-gold/5">
              Campaign Tracker
            </Badge>
            {isAdmin && (
              <Button variant="outline" size="sm" onClick={() => navigate({ to: '/dashboard' })} className="gap-1.5 font-bold">
                <ArrowLeftRight className="w-3.5 h-3.5" />
                Back to Dashboard
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={handleSignOut} className="text-muted-foreground hover:text-foreground gap-1.5">
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-6 py-8 space-y-6">
        {/* Controls */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h1 className="text-2xl font-black tracking-tight">Your Campaign Performance</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              {performancePeriod === 'monthly' ? 'Monthly' : 'Weekly'} metrics for your LinkedIn campaign.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch gap-2">
            <div className="grid grid-cols-2 rounded-lg border bg-white p-1 shadow-sm" aria-label="Performance period">
              {(['weekly', 'monthly'] as const).map(period => (
                <button
                  key={period}
                  type="button"
                  onClick={() => setPerformancePeriod(period)}
                  aria-pressed={performancePeriod === period}
                  className={cn(
                    'rounded-md px-4 py-2 text-xs font-black transition-all',
                    performancePeriod === period
                      ? 'bg-gold text-black shadow-sm'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  {period === 'weekly' ? 'Weekly' : 'Monthly'}
                </button>
              ))}
            </div>
            <div className="min-w-[220px]">
              {performancePeriod === 'weekly' ? (
                <Select value={selectedWeek} onValueChange={setSelectedWeek}>
                  <SelectTrigger className="bg-white font-bold h-10 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {weekOptions.map(w => <SelectItem key={w.weekStart} value={w.weekStart}>{w.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              ) : (
                <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                  <SelectTrigger className="bg-white font-bold h-10 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {monthOptions.map(month => <SelectItem key={month.value} value={month.value}>{month.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              )}
            </div>
          </div>
        </div>

        {/* Tab bar */}
        <div className="flex gap-1 overflow-x-auto border-b">
          {tabs.map(t => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={cn(
                'px-5 py-2.5 text-sm font-bold transition-all border-b-2 -mb-px',
                activeTab === t.id
                  ? 'border-gold text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-gold" />
          </div>
        ) : (
          <>
            {/* OVERVIEW TAB */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                {/* KPI Cards */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {OVERVIEW_METRICS.map(m => {
                    const curr = currentBuilt?.[m.id as keyof typeof currentBuilt] ?? null
                    const prev = prevBuilt?.[m.id as keyof typeof prevBuilt] ?? null
                    const Icon = m.icon
                    return (
                      <Card key={m.id} className="bg-white border shadow-sm">
                        <CardContent className="p-5">
                          <div className="flex items-center justify-between mb-2">
                            <p className="text-[10px] font-black uppercase text-muted-foreground tracking-widest">{m.label}</p>
                            <Icon className="w-4 h-4 text-gold" />
                          </div>
                          <p className="text-3xl font-black text-foreground">{formatVal(curr)}{m.percentage && curr !== null ? '%' : ''}</p>
                          <div className="mt-1.5 text-xs">
                            <Delta curr={curr} prev={prev} />
                          </div>
                        </CardContent>
                      </Card>
                    )
                  })}
                </div>

                {/* Quick metrics grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <Card className="bg-white border shadow-sm">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm font-black uppercase tracking-wider flex items-center gap-2">
                        <FileText className="w-4 h-4 text-gold" /> Content Highlights
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {[
                        { id: 'C15', label: 'New Followers' },
                        { id: 'C13', label: 'Engagement Total' },
                        { id: 'C17', label: 'Engagement on Other Profiles' },
                        { id: 'C16', label: 'Total Follower Count' },
                      ].map(m => {
                        const curr = currentBuilt?.[m.id as keyof typeof currentBuilt]
                        const prev = prevBuilt?.[m.id as keyof typeof prevBuilt]
                        return (
                          <div key={m.id} className="flex items-center justify-between py-1.5 border-b border-dashed border-muted last:border-0">
                            <span className="text-sm text-muted-foreground">{m.label}</span>
                            <div className="flex items-center gap-3">
                              <span className="text-sm font-black">{formatVal(curr)}</span>
                              <span className="text-xs w-24 text-right"><Delta curr={curr} prev={prev} /></span>
                            </div>
                          </div>
                        )
                      })}
                    </CardContent>
                  </Card>

                  <Card className="bg-white border shadow-sm">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm font-black uppercase tracking-wider flex items-center gap-2">
                        <Users className="w-4 h-4 text-gold" /> Lead Gen Highlights
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {[
                        { id: 'L11', label: 'Accepted Invitations' },
                        { id: 'L12', label: 'Acceptance Rate', pct: true },
                        { id: 'L13', label: 'Answered Messages' },
                        { id: 'L15', label: 'Positive Replies' },
                      ].map(m => {
                        const curr = currentBuilt?.[m.id as keyof typeof currentBuilt]
                        const prev = prevBuilt?.[m.id as keyof typeof prevBuilt]
                        return (
                          <div key={m.id} className="flex items-center justify-between py-1.5 border-b border-dashed border-muted last:border-0">
                            <span className="text-sm text-muted-foreground">{m.label}</span>
                            <div className="flex items-center gap-3">
                              <span className="text-sm font-black">
                                {(m as any).pct ? formatPct(curr as number) : formatVal(curr)}
                              </span>
                              <span className="text-xs w-24 text-right"><Delta curr={curr} prev={prev} /></span>
                            </div>
                          </div>
                        )
                      })}
                    </CardContent>
                  </Card>
                </div>

              </div>
            )}

            {/* CONTENT TAB */}
            {activeTab === 'content' && (
              <div className="space-y-6">
                <div>
                  <p className="text-xs font-black uppercase tracking-[0.18em] text-gold">Content performance</p>
                  <h2 className="mt-1 text-2xl font-black">What your content achieved</h2>
                  <p className="mt-1 text-sm text-muted-foreground">A clear view of reach, output and the work currently in progress.</p>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[
                    { id: 'C09', label: 'Posts Published', icon: FileText },
                    { id: 'C10', label: 'Total Impressions', icon: BarChart2 },
                    { id: 'C26', label: 'Avg. Impressions / Post', icon: TrendingUp },
                    { id: 'C15', label: 'New Followers', icon: Users },
                  ].map(item => {
                    const curr = currentBuilt?.[item.id as keyof typeof currentBuilt] ?? null
                    const prev = prevBuilt?.[item.id as keyof typeof prevBuilt] ?? null
                    const Icon = item.icon
                    return (
                      <Card key={item.id} className="bg-white border shadow-sm overflow-hidden">
                        <CardContent className="p-5">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{item.label}</p>
                              <p className="mt-2 text-3xl font-black tabular-nums">{formatVal(curr)}</p>
                            </div>
                            <div className="rounded-lg bg-gold/10 p-2 text-gold"><Icon className="h-4 w-4" /></div>
                          </div>
                          <div className="mt-3 flex items-center justify-between gap-2 border-t pt-3 text-xs">
                            <span className="text-muted-foreground">vs {previousPeriodLabel.toLowerCase()}</span>
                            <Delta curr={curr} prev={prev} />
                          </div>
                        </CardContent>
                      </Card>
                    )
                  })}
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
                  {contentMetricGroups.map(group => (
                    <Card key={group.name} className="bg-white border shadow-sm overflow-hidden">
                      <CardHeader className="border-b bg-muted/10 py-4">
                        <CardTitle className="text-sm font-black flex items-center gap-2">
                          <FileText className="w-4 h-4 text-gold" /> {group.label}
                        </CardTitle>
                        <p className="text-xs text-muted-foreground">{group.description}</p>
                      </CardHeader>
                      <CardContent className="p-0">
                        <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-4 border-b bg-muted/20 px-5 py-2.5 text-[9px] font-black uppercase tracking-wider text-muted-foreground">
                          <span>Metric</span>
                          <span className="text-right">{currentPeriodLabel}</span>
                          <span className="hidden text-right sm:block">Change</span>
                        </div>
                        <div className="divide-y">
                          {group.metrics.map(metric => {
                            const curr = currentBuilt?.[metric.id as keyof typeof currentBuilt] ?? null
                            const prev = prevBuilt?.[metric.id as keyof typeof prevBuilt] ?? null
                            return (
                              <div key={metric.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-4 px-5 py-3.5 hover:bg-muted/10">
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-medium">{metric.name}</p>
                                  <p className="mt-0.5 text-[10px] text-muted-foreground">Previously {formatContentMetric(metric, prev)}</p>
                                </div>
                                <span className="min-w-16 text-right text-base font-black tabular-nums">{formatContentMetric(metric, curr)}</span>
                                <span className="hidden min-w-24 justify-end text-xs sm:flex"><Delta curr={curr} prev={prev} /></span>
                              </div>
                            )
                          })}
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            )}

            {/* LEAD GEN TAB */}
            {activeTab === 'leadgen' && (
              <div className="space-y-6">
                <div>
                  <p className="text-xs font-black uppercase tracking-[0.18em] text-gold">Lead generation</p>
                  <h2 className="mt-1 text-2xl font-black">How outreach is converting</h2>
                  <p className="mt-1 text-sm text-muted-foreground">See campaign activity, response quality and pipeline outcomes at a glance.</p>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[
                    { id: 'L10', label: 'Prospects Contacted', icon: Users, rate: false },
                    { id: 'L12', label: 'Acceptance Rate', icon: ArrowLeftRight, rate: true },
                    { id: 'L15', label: 'Positive Replies', icon: TrendingUp, rate: false },
                    { id: 'L24', label: 'Meetings Booked', icon: Calendar, rate: false },
                  ].map(item => {
                    const curr = currentBuilt?.[item.id as keyof typeof currentBuilt] ?? null
                    const prev = prevBuilt?.[item.id as keyof typeof prevBuilt] ?? null
                    const Icon = item.icon
                    return (
                      <Card key={item.id} className="bg-white border shadow-sm overflow-hidden">
                        <CardContent className="p-5">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{item.label}</p>
                              <p className="mt-2 text-3xl font-black tabular-nums">{item.rate ? formatPct(curr as number) : formatVal(curr)}</p>
                            </div>
                            <div className="rounded-lg bg-gold/10 p-2 text-gold"><Icon className="h-4 w-4" /></div>
                          </div>
                          <div className="mt-3 flex items-center justify-between gap-2 border-t pt-3 text-xs">
                            <span className="text-muted-foreground">vs {previousPeriodLabel.toLowerCase()}</span>
                            <Delta curr={curr} prev={prev} />
                          </div>
                        </CardContent>
                      </Card>
                    )
                  })}
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
                  {leadgenMetricGroups.map(group => (
                    <Card key={group.name} className="bg-white border shadow-sm overflow-hidden">
                      <CardHeader className="border-b bg-muted/10 py-4">
                        <CardTitle className="text-sm font-black flex items-center gap-2">
                          <Users className="w-4 h-4 text-gold" /> {group.label}
                        </CardTitle>
                        <p className="text-xs text-muted-foreground">{group.description}</p>
                      </CardHeader>
                      <CardContent className="p-0">
                        <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-4 border-b bg-muted/20 px-5 py-2.5 text-[9px] font-black uppercase tracking-wider text-muted-foreground">
                          <span>Metric</span>
                          <span className="text-right">{currentPeriodLabel}</span>
                          <span className="hidden text-right sm:block">Change</span>
                        </div>
                        <div className="divide-y">
                          {group.metrics.map(metric => {
                            const curr = currentBuilt?.[metric.id as keyof typeof currentBuilt] ?? null
                            const prev = prevBuilt?.[metric.id as keyof typeof prevBuilt] ?? null
                            return (
                              <div key={metric.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-4 px-5 py-3.5 hover:bg-muted/10">
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-medium">{metric.name}</p>
                                  <p className="mt-0.5 text-[10px] text-muted-foreground">Previously {formatLeadgenMetric(metric, prev)}</p>
                                </div>
                                <span className="min-w-16 text-right text-base font-black tabular-nums">{formatLeadgenMetric(metric, curr)}</span>
                                <span className="hidden min-w-24 justify-end text-xs sm:flex"><Delta curr={curr} prev={prev} /></span>
                              </div>
                            )
                          })}
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            )}

            {/* CAMPAIGNS TAB */}
            {activeTab === 'campaigns' && (
              <Card className="bg-white border shadow-sm">
                <CardHeader>
                  <CardTitle className="text-sm font-black uppercase tracking-wider flex items-center gap-2">
                    <Users className="w-4 h-4 text-gold" /> Your Campaigns
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {campaigns.length === 0 ? (
                    <p className="text-sm text-muted-foreground py-6 text-center">No campaigns yet.</p>
                  ) : (
                    <div className="space-y-4">
                      {campaigns.map(c => (
                        <CampaignMonthTable key={c.id} campaign={c} monthWeeks={monthWeeks} onViewDetails={setSelectedCampaign} readOnly />
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {/* ACTION PLAN TAB */}
            {activeTab === 'actions' && (
              <ClientActionPlan clientId={clientRecord.id} canManageInternally={isAdmin} />
            )}

            {/* TRENDS TAB */}
            {activeTab === 'trends' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {TREND_METRICS.map(m => (
                  <Card key={m.id} className="bg-white border shadow-sm">
                    <CardHeader>
                      <CardTitle className="text-sm font-bold uppercase tracking-wider">{m.label}</CardTitle>
                    </CardHeader>
                    <CardContent className="h-[220px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={chartData} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                          <defs>
                            <linearGradient id={`grad-${m.id}`} x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor={m.color} stopOpacity={0.15} />
                              <stop offset="95%" stopColor={m.color} stopOpacity={0} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F0F0F0" />
                          <XAxis dataKey="week" fontSize={10} tickLine={false} axisLine={false} />
                          <YAxis fontSize={10} tickLine={false} axisLine={false} width={36} />
                          <Tooltip
                            contentStyle={{ fontSize: '12px', border: '1px solid #E5E5E5', borderRadius: '8px' }}
                            formatter={(v: any) => [formatVal(v), m.label]}
                          />
                          <Area
                            type="monotone" dataKey={m.id}
                            stroke={m.color} strokeWidth={2.5}
                            fill={`url(#grad-${m.id})`}
                            dot={false} activeDot={{ r: 4, strokeWidth: 0 }}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

            {/* HIGHLIGHTS TAB */}
            {activeTab === 'highlights' && (
              <div className="space-y-6">
                {/* Aha Moments */}
                <div>
                  <h2 className="text-base font-black uppercase tracking-wider mb-3 flex items-center gap-2">
                    🎉 Aha Moments
                  </h2>
                  {ahaMoments.length === 0 ? (
                    <Card className="bg-white border shadow-sm">
                      <CardContent className="py-10 text-center text-sm text-muted-foreground">
                        No highlights yet - your account manager will post milestone wins here.
                      </CardContent>
                    </Card>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {ahaMoments.map(m => (
                        <Card key={m.id} className="bg-white border shadow-sm overflow-hidden">
                          <CardContent className="p-5">
                            <div className="flex items-start gap-3">
                              <span className="text-3xl leading-none mt-0.5">{m.emoji || '🎉'}</span>
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="font-black text-base leading-tight">{m.title}</p>
                                  <span
                                    className={cn(
                                      'inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider',
                                      getAhaMomentCategory(m) === 'leadgen'
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : 'bg-blue-100 text-blue-800'
                                    )}
                                  >
                                    {AHA_CATEGORY_LABELS[getAhaMomentCategory(m)]}
                                  </span>
                                </div>
                                {m.description && (
                                  <p className="text-sm text-muted-foreground mt-1 leading-relaxed">{m.description}</p>
                                )}
                                <p className="text-[10px] text-muted-foreground mt-2 uppercase tracking-widest">
                                  {new Date(m.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                                </p>
                              </div>
                            </div>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  )}
                </div>

                {/* Weekly qualitative notes */}
                <div>
                  <h2 className="text-base font-black uppercase tracking-wider mb-3 flex items-center gap-2">
                    📝 This Week's Notes
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {[
                      { id: 'C24', label: "What's Working (Content)", cat: 'content_metrics', icon: '✅' },
                      { id: 'C25', label: "What's Not Working (Content)", cat: 'content_metrics', icon: '⚠️' },
                      { id: 'L28', label: "What's Working (Lead Gen)", cat: 'leadgen_metrics', icon: '✅' },
                      { id: 'L29', label: "What's Not Working / Blockers", cat: 'leadgen_metrics', icon: '⚠️' },
                    ].map(m => {
                      const raw = currentData?.[m.cat as keyof typeof currentData]
                      // Notes are stored as { value, ... } objects, and a week that was never
                      // submitted reads as blank like every other portal figure.
                      const submitted = m.cat === 'content_metrics' ? currentData?.content_submitted_at : currentData?.leadgen_submitted_at
                      const val = raw && submitted ? readMetricScalar((raw as any)[m.id]) : null
                      return (
                        <Card key={m.id} className="bg-white border shadow-sm">
                          <CardContent className="p-5">
                            <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-2 flex items-center gap-1.5">
                              {m.icon} {m.label}
                            </p>
                            <p className="text-sm leading-relaxed text-foreground/80 italic">
                              {val !== null && val !== '' ? `"${String(val)}"` : 'No input this week.'}
                            </p>
                          </CardContent>
                        </Card>
                      )
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* REPORTS TAB */}
            {activeTab === 'reports' && (
              <div className="space-y-4">
                {/* Filter bar */}
                <Card className="bg-white border shadow-sm">
                  <CardContent className="p-4 space-y-3">
                    <div className="flex flex-wrap gap-2 items-center">
                      <span className="text-[10px] text-muted-foreground font-semibold uppercase mr-1">Period:</span>
                      {DATE_PRESETS.map(p => (
                        <button
                          key={p.id}
                          onClick={() => setDatePreset(p.id)}
                          className={cn(
                            "px-2.5 py-1 text-xs rounded-md border transition-all",
                            datePreset === p.id
                              ? "bg-gold text-black border-gold font-bold shadow-sm"
                              : "bg-background hover:bg-muted border-border text-muted-foreground"
                          )}
                        >
                          {p.label}
                        </button>
                      ))}
                      {datePreset === 'custom' && (
                        <div className="flex items-center gap-2">
                          <input
                            type="date" value={customFrom}
                            onChange={e => setCustomFrom(e.target.value)}
                            className="border rounded-md px-2 py-1 text-xs h-8 bg-background"
                          />
                          <span className="text-muted-foreground text-xs">→</span>
                          <input
                            type="date" value={customTo}
                            onChange={e => setCustomTo(e.target.value)}
                            className="border rounded-md px-2 py-1 text-xs h-8 bg-background"
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2 items-center justify-between">
                      <div className="flex gap-0.5 border rounded-lg p-0.5 bg-muted/30">
                        {(['all', 'content', 'leadgen'] as const).map(cat => (
                          <button
                            key={cat}
                            onClick={() => setReportCategory(cat)}
                            className={cn(
                              "px-2.5 py-1 text-xs rounded-md transition-all",
                              reportCategory === cat ? "bg-background shadow-sm font-bold" : "text-muted-foreground hover:text-foreground"
                            )}
                          >
                            {cat === 'all' ? 'All' : cat === 'content' ? 'Content' : 'Lead Gen'}
                          </button>
                        ))}
                      </div>

                      <div className="flex gap-0.5 border rounded-lg p-0.5 bg-muted/30">
                        {([
                          ['table', Table2, 'Table'],
                          ['trends', TrendingUp, 'Trends'],
                          ['summary', BarChart2, 'Summary'],
                        ] as const).map(([id, Icon, label]) => (
                          <button
                            key={id}
                            onClick={() => setReportView(id)}
                            className={cn(
                              "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs transition-all",
                              reportView === id ? "bg-background shadow-sm font-bold" : "text-muted-foreground hover:text-foreground"
                            )}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {reportWeekList.length > 0 && (
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Calendar className="h-3.5 w-3.5" />
                        <span className="font-medium">{reportWeekList.length} weeks</span>
                        <span>·</span>
                        <span>{fmtWeekShort(reportWeekList[0])} → {fmtWeekShort(reportWeekList[reportWeekList.length - 1])}</span>
                      </div>
                    )}
                  </CardContent>
                </Card>

                {reportLoading ? (
                  <div className="flex items-center justify-center py-20">
                    <Loader2 className="w-8 h-8 animate-spin text-gold" />
                  </div>
                ) : reportWeekList.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-20 text-center text-sm text-muted-foreground">
                    Pick a date range to see your report.
                  </div>
                ) : (
                  <>
                    {reportView === 'table' && (
                      <Card className="bg-white border shadow-sm overflow-hidden">
                        <div className="overflow-x-auto">
                          <Table>
                            <TableHeader className="bg-muted/20">
                              <TableRow>
                                <TableHead className="text-[10px] font-black uppercase min-w-[180px] sticky left-0 bg-muted/20 z-10">Metric</TableHead>
                                {reportWeekList.map(w => (
                                  <TableHead key={w} className="text-[10px] font-black uppercase text-center whitespace-nowrap min-w-[70px]">
                                    {fmtWeekShort(w)}
                                  </TableHead>
                                ))}
                                <TableHead className="text-[10px] font-black uppercase text-center bg-amber-50 min-w-[60px]">Total</TableHead>
                                <TableHead className="text-[10px] font-black uppercase text-center bg-amber-50 min-w-[70px]">Avg/wk</TableHead>
                                <TableHead className="text-[10px] font-black uppercase text-center min-w-[70px]">Wk Target</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {reportAvailableMetrics.map(m => {
                                const values = reportWeekList.map(w => getReportCellValue(w, m.id))
                                const numVals = values.filter(v => v !== null) as number[]
                                const isRate = !!RATE_DEPENDENCIES[m.id]
                                const total = numVals.length > 0 ? periodTotal(m.id, numVals) : null
                                const weekSum = numVals.reduce((a, b) => a + b, 0)
                                // Rate metrics recompute one volume-weighted value from summed
                                // raw fields instead of averaging each week's already-computed rate.
                                const avg = isRate
                                  ? getReportVolumeWeightedRate(reportWeekList, m.id)
                                  : numVals.length > 0 ? weekSum / numVals.length : null
                                const tgt = getReportTarget(m.id)

                                return (
                                  <TableRow key={m.id} className="h-8 hover:bg-muted/10">
                                    <TableCell className="py-1 text-xs font-medium sticky left-0 bg-background border-r z-[5] whitespace-nowrap max-w-[180px] truncate">
                                      {m.name}
                                    </TableCell>
                                    {values.map((val, wi) => {
                                      const weekTgt = getReportTarget(m.id, reportWeekList[wi])
                                      const pct = weekTgt && val !== null ? Math.round((val / weekTgt) * 100) : null
                                      return (
                                        <TableCell
                                          key={reportWeekList[wi]}
                                          className={cn(
                                            "py-1 text-center text-xs font-bold tabular-nums",
                                            val !== null ? cn(achTextColor(pct), achBgColor(pct)) : 'text-muted-foreground/40'
                                          )}
                                        >
                                          {val !== null ? formatDashboardValue(val, m.id) : '-'}
                                        </TableCell>
                                      )
                                    })}
                                    <TableCell className="py-1 text-center text-xs font-black bg-amber-50/60 tabular-nums">
                                      {/* Summing a %-type metric across weeks is meaningless — only Avg/wk applies to rates. */}
                                      {m.unit === '%' ? '—' : total !== null ? formatDashboardValue(total, m.id) : '-'}
                                    </TableCell>
                                    <TableCell className="py-1 text-center text-xs font-bold bg-amber-50/60 tabular-nums">
                                      {avg !== null ? formatDashboardValue(Math.round(avg * 10) / 10, m.id) : '-'}
                                    </TableCell>
                                    <TableCell className="py-1 text-center text-xs text-muted-foreground tabular-nums">
                                      {tgt !== null ? formatDashboardValue(tgt, m.id) : '-'}
                                    </TableCell>
                                  </TableRow>
                                )
                              })}
                            </TableBody>
                          </Table>
                        </div>
                      </Card>
                    )}

                    {reportView === 'trends' && (
                      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                        {reportAvailableMetrics.slice(0, 12).map(m => {
                          const chartData = reportWeekList.map(w => ({
                            week: fmtWeekShort(w),
                            value: getReportCellValue(w, m.id),
                          }))
                          const maxTarget = getReportTarget(m.id) ?? 0

                          return (
                            <Card key={m.id} className="overflow-hidden">
                              <CardHeader className="pb-1 pt-3 px-4">
                                <div className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">{m.group}</div>
                                <CardTitle className="text-sm font-bold leading-tight">{m.name}</CardTitle>
                              </CardHeader>
                              <CardContent className="px-2 pb-3">
                                <ResponsiveContainer width="100%" height={150}>
                                  <LineChart data={chartData} margin={{ top: 4, right: 12, bottom: 0, left: -18 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                                    <XAxis dataKey="week" tick={{ fontSize: 9 }} tickLine={false} />
                                    <YAxis tick={{ fontSize: 9 }} tickLine={false} axisLine={false} />
                                    <Tooltip
                                      contentStyle={{ fontSize: 11, borderRadius: 8, border: '1px solid #e5e7eb' }}
                                      labelStyle={{ fontWeight: 'bold', marginBottom: 4 }}
                                    />
                                    <Line
                                      type="monotone" dataKey="value"
                                      stroke={GOLD} strokeWidth={2}
                                      dot={{ r: 3, fill: GOLD }}
                                      activeDot={{ r: 5 }}
                                      connectNulls={false}
                                    />
                                  </LineChart>
                                </ResponsiveContainer>
                              </CardContent>
                            </Card>
                          )
                        })}
                        {reportAvailableMetrics.length > 12 && (
                          <div className="col-span-full text-center text-xs text-muted-foreground py-4">
                            Showing first 12 metrics. Narrow the category filter to see more.
                          </div>
                        )}
                      </div>
                    )}

                    {reportView === 'summary' && (
                      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                        {reportAvailableMetrics.map(m => {
                          const values = reportWeekList.map(w => getReportCellValue(w, m.id))
                          const numVals = values.filter(v => v !== null) as number[]
                          if (numVals.length === 0) return null
                          const isRate = !!RATE_DEPENDENCIES[m.id]
                          const total = periodTotal(m.id, numVals)
                          const weekSum = numVals.reduce((a, b) => a + b, 0)
                          const avg = isRate ? (getReportVolumeWeightedRate(reportWeekList, m.id) ?? weekSum / numVals.length) : weekSum / numVals.length
                          const best = Math.max(...numVals)
                          const bestWeekIdx = values.findIndex(v => v === best)
                          const bestWeek = bestWeekIdx >= 0 ? fmtWeekShort(reportWeekList[bestWeekIdx]) : '-'
                          const tgt = getReportTarget(m.id)
                          const avgAch = tgt ? Math.round((avg / tgt) * 100) : null
                          const badge = achBadge(avgAch)

                          return (
                            <Card key={m.id} className="overflow-hidden">
                              <CardContent className="p-3">
                                <div className="text-[9px] font-black uppercase tracking-widest text-muted-foreground truncate mb-1">{m.name}</div>
                                {/* Headline number — a %-metric summed across weeks (e.g. "312%")
                                    is meaningless, so its headline is the (volume-weighted) average instead. */}
                                <div className={cn("text-2xl font-black tabular-nums leading-none", achTextColor(avgAch))}>
                                  {formatDashboardValue(m.unit === '%' ? Math.round(avg * 10) / 10 : total, m.id)}
                                </div>
                                <div className="text-[9px] text-muted-foreground mt-0.5">{m.unit === '%' ? 'avg' : 'total'} · {numVals.length}w</div>
                                <div className="mt-2.5 space-y-1">
                                  {m.unit !== '%' && <div className="flex items-center justify-between text-[10px]">
                                    <span className="text-muted-foreground">Avg/wk</span>
                                    <span className="font-bold tabular-nums">{formatDashboardValue(Math.round(avg * 10) / 10, m.id)}</span>
                                  </div>}
                                  <div className="flex items-center justify-between text-[10px]">
                                    <span className="text-muted-foreground">Best wk</span>
                                    <span className="font-bold tabular-nums">{formatDashboardValue(best, m.id)}</span>
                                  </div>
                                  {tgt !== null && (
                                    <div className="flex items-center justify-between text-[10px]">
                                      <span className="text-muted-foreground">Wk target</span>
                                      <span className="font-bold tabular-nums">{formatDashboardValue(tgt, m.id)}</span>
                                    </div>
                                  )}
                                  <div className="flex items-center justify-between text-[10px]">
                                    <span className="text-muted-foreground">Peak date</span>
                                    <span className="font-bold">{bestWeek}</span>
                                  </div>
                                </div>
                                {badge && (
                                  <div className={cn("mt-2 text-center text-[10px] font-black rounded-md py-1 border", badge.cls)}>
                                    {avgAch}% · {badge.label}
                                  </div>
                                )}
                              </CardContent>
                            </Card>
                          )
                        }).filter(Boolean)}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </>
        )}

        {/* Footer */}
        <div className="pt-6 border-t text-center">
          <p className="text-xs text-muted-foreground">
            Powered by <a href="https://myntmore.com" target="_blank" rel="noopener noreferrer" className="font-bold text-foreground hover:underline">Myntmore</a> · Data refreshes weekly
          </p>
        </div>
      </div>
      <CampaignDetailsDialog campaign={selectedCampaign} open={!!selectedCampaign} onOpenChange={open => !open && setSelectedCampaign(null)} />
    </div>
  )
}
