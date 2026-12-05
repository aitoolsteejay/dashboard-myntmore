import React, { useState, useEffect, useMemo } from 'react'
import { supabase } from "@/integrations/supabase/client"
import { useAuth } from "@/lib/auth"
import { ALL_METRICS, Metric } from "@/data/metrics"
import { fetchEffectiveMetrics } from "@/hooks/useEffectiveMetrics"
import { getPreviousWeekStart, getWeekOptions, getWeekEnd, getWeekLabel } from "@/utils/weekUtils"
import { toast } from "sonner"
import { Card } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { sortAlphabetically } from "@/utils/sort"
import { CompanyMetric, TJ_TIKTOK_METRICS } from "@/data/company_metrics"
import { useEffectiveTjMetrics } from "@/hooks/useEffectiveTjMetrics"
import { CUMULATIVE_METRIC_IDS, AVERAGED_NUMBER_IDS } from "@/data/metricSemantics"
import { nowAsIST } from "@/utils/dateUtils"
import { MM_LINKEDIN_METRICS, MM_INSTAGRAM_METRICS, MM_WEBSITE_METRICS, MM_SEO_METRICS, MM_OTHER_METRICS, MM_ADS_METRICS } from "@/data/company_metrics"
import { AHA_METRIC_IDS, DEFAULT_AHA_MONTHLY_TARGET, getAhaMomentCategory, getAhaMomentMonth, getAhaMomentScope } from "@/utils/ahaMoments"

interface TargetRowProps {
  metric: Metric
  currentTarget: number | undefined
  previousTarget: number | undefined
  mtdActual: number | undefined
  onChange: (metricId: string, value: number) => void
  targetType: 'weekly' | 'monthly'
}

function TargetRow({ metric, currentTarget, previousTarget, mtdActual, onChange, targetType }: TargetRowProps) {
  const achievement = currentTarget && mtdActual !== undefined
    ? Math.round((mtdActual / currentTarget) * 100)
    : null

  const achievementColor = achievement === null ? '#999'
    : achievement >= 100 ? '#3B82F6'
    : achievement >= 70 ? '#22C55E'
    : achievement >= 40 ? '#EAB308'
    : '#EF4444'

  return (
    <tr style={{ borderBottom: '1px solid #F5F5F5' }}>
      <td style={{ padding: '10px 8px', fontSize: '14px', color: '#000' }}>
        {metric.name}
        <span style={{ marginLeft: '6px', fontSize: '11px', color: '#bbb' }}>
          {metric.id}
        </span>
      </td>
      <td style={{ padding: '10px 8px' }}>
        <input
          type="number"
          value={currentTarget ?? ''}
          placeholder={metric.id.includes('AHA_') ? String(DEFAULT_AHA_MONTHLY_TARGET) : '-'}
          onChange={(e) => onChange(metric.id, Number(e.target.value))}
          onWheel={(e) => e.currentTarget.blur()}
          style={{
            width: '90px',
            padding: '6px 10px',
            border: '1px solid #E5E5E5',
            borderRadius: '6px',
            fontSize: '14px',
            fontWeight: '600',
            textAlign: 'right',
            outline: 'none'
          }}
          onFocus={(e) => e.target.style.borderColor = '#FFC947'}
          onBlur={(e) => e.target.style.borderColor = '#E5E5E5'}
        />
        {metric.unit === '%' && <span style={{ marginLeft: '4px', color: '#999' }}>%</span>}
      </td>
      <td style={{ padding: '10px 8px', color: '#999', fontSize: '14px', textAlign: 'right' }}>
        {previousTarget !== undefined ? previousTarget : '-'}
      </td>
      <td style={{ padding: '10px 8px', textAlign: 'right' }}>
        <span style={{ fontWeight: '600', fontSize: '14px' }}>
          {mtdActual !== undefined ? mtdActual.toLocaleString() : '-'}
        </span>
      </td>
      <td style={{ padding: '10px 8px', textAlign: 'right' }}>
        {achievement !== null ? (
          <span style={{
            color: achievementColor,
            fontWeight: '700',
            fontSize: '13px'
          }}>
            {achievement}%
          </span>
        ) : '-'}
      </td>
    </tr>
  )
}

function getMonthOptions(count = 6) {
  // UTC throughout: `period` used to be built via a local Date + toISOString()
  // while `label` was formatted in local time with no timeZone override — in
  // any UTC+ timezone (e.g. IST), the pair could silently disagree for the
  // first ~5.5 hours of a day (period one month behind its own label), and
  // since `period` is what actually gets written to the targets table,
  // targets could be saved under the wrong month while the UI showed the
  // right one.
  const now = nowAsIST() // IST wall clock, not UTC
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1))
    return {
      period: d.toISOString().slice(0, 7), // '2026-05'
      label: d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }) // 'May 2026'
    }
  })
}

const COLD_EMAIL_INTERNAL_METRICS = [
  { id: 'SO50', name: 'Emails Sent (Week)', auto: false },
  { id: 'SO51', name: 'Replies', auto: false },
  { id: 'SO52', name: 'Reply Rate', auto: true },
  { id: 'SO53', name: 'Positive Replies', auto: false },
  { id: 'SO54', name: 'Positive Reply Rate', auto: true },
  { id: 'SO55', name: 'Replied with OOO', auto: false },
]
const SALES_TARGET_METRIC_IDS = ['SO50', 'SO51', 'SO53', 'SO55', AHA_METRIC_IDS.sales.content, AHA_METRIC_IDS.sales.leadgen] // only non-auto ones get targets

const CLIENT_AHA_METRICS: Metric[] = [
  { id: AHA_METRIC_IDS.client.content, name: 'Content Aha Moments', type: 'number', category: 'content', group: 'Aha Moments', hasTarget: true, hasNote: false },
  { id: AHA_METRIC_IDS.client.leadgen, name: 'Lead Gen Aha Moments', type: 'number', category: 'leadgen', group: 'Aha Moments', hasTarget: true, hasNote: false },
]
const TJ_AHA_METRICS: CompanyMetric[] = [
  { id: AHA_METRIC_IDS.tj.content, name: 'Content Aha Moments', type: 'number', hasTarget: true },
  { id: AHA_METRIC_IDS.tj.leadgen, name: 'Lead Gen Aha Moments', type: 'number', hasTarget: true },
]
const MM_AHA_METRICS: CompanyMetric[] = [
  { id: AHA_METRIC_IDS.mm.content, name: 'Content Aha Moments', type: 'number', hasTarget: true },
  { id: AHA_METRIC_IDS.mm.leadgen, name: 'Lead Gen Aha Moments', type: 'number', hasTarget: true },
]
const SALES_AHA_METRICS = [
  { id: AHA_METRIC_IDS.sales.content, name: 'Content Aha Moments', auto: false },
  { id: AHA_METRIC_IDS.sales.leadgen, name: 'Lead Gen Aha Moments', auto: false },
]

export function SettingsTargetsPage() {
  const { user } = useAuth()
  const [activeSection, setActiveSection] = useState<'client' | 'sales' | 'tj' | 'mm'>('client')
  const [selectedClientId, setSelectedClientId] = useState<string>('')
  const [targetType, setTargetType] = useState<'weekly' | 'monthly'>('weekly')
  const [selectedWeekStart, setSelectedWeekStart] = useState(getPreviousWeekStart())
  const [selectedMonth, setSelectedMonth] = useState(getMonthOptions()[0].period)
  const [targetValues, setTargetValues] = useState<Record<string, number>>({})
  const [previousTargets, setPreviousTargets] = useState<Record<string, number>>({})
  const [mtdActuals, setMTDActuals] = useState<Record<string, number>>({})
  const [saving, setSaving] = useState(false)

  // Sales & Outreach internal targets state
  const [salesTargetValues, setSalesTargetValues] = useState<Record<string, number>>({})
  const [salesActuals, setSalesActuals] = useState<Record<string, number>>({})
  const [salesSaving, setSalesSaving] = useState(false)
  const [tjTargetValues, setTjTargetValues] = useState<Record<string, number>>({})
  const [tjActuals, setTjActuals] = useState<Record<string, number>>({})
  const [tjSaving, setTjSaving] = useState(false)
  const [mmTargetValues, setMmTargetValues] = useState<Record<string, number>>({})
  const [mmActuals, setMmActuals] = useState<Record<string, number>>({})
  const [mmSaving, setMmSaving] = useState(false)
  const [clients, setClients] = useState<any[]>([])
  const [customMetrics, setCustomMetrics] = useState<Metric[]>([])

  const effectiveTjMetrics = useEffectiveTjMetrics()
  const TJ_TARGET_GROUPS = useMemo(() => [
    { title: 'Instagram', metrics: effectiveTjMetrics.instagram.filter(metric => metric.hasTarget) },
    { title: 'YouTube', metrics: effectiveTjMetrics.youtube.filter(metric => metric.hasTarget) },
    { title: 'TikTok', metrics: TJ_TIKTOK_METRICS.filter(metric => metric.hasTarget) },
    { title: 'Newsletter', metrics: effectiveTjMetrics.newsletter.filter(metric => metric.hasTarget) },
    { title: 'Video Pipeline', metrics: effectiveTjMetrics.video.filter(metric => metric.hasTarget) },
    ...(targetType === 'monthly' ? [{ title: 'Aha Moments (Monthly)', metrics: TJ_AHA_METRICS }] : []),
  ], [effectiveTjMetrics, targetType])
  const TJ_TARGET_METRIC_IDS = useMemo(
    () => TJ_TARGET_GROUPS.flatMap(group => group.metrics.map(metric => metric.id)),
    [TJ_TARGET_GROUPS]
  )
  // A percentage-type TJ metric (standard or custom) must be averaged across
  // a month's weeks, not summed — same principle as the per-client MTD
  // aggregation a few lines below, just for TJ's own metric set.
  const tjPercentageIds = useMemo(
    () => new Set(TJ_TARGET_GROUPS.flatMap(group => group.metrics).filter(m => m.type === 'percentage').map(m => m.id)),
    [TJ_TARGET_GROUPS]
  )

  const period = targetType === 'weekly' ? selectedWeekStart : selectedMonth
  const monthOptions = useMemo(() => getMonthOptions(6), [])

  const weekOptions = useMemo(() => {
    // All weeks of current month (including future) + last 8 past weeks, deduped
    const now = nowAsIST() // IST wall clock, not UTC
    const year = now.getUTCFullYear()
    const month = now.getUTCMonth()
    const firstDay = new Date(Date.UTC(year, month, 1))
    const lastDay = new Date(Date.UTC(year, month + 1, 0))

    // Snap to the Monday on or before the 1st
    const cursor = new Date(firstDay)
    const dow = cursor.getUTCDay()
    cursor.setUTCDate(cursor.getUTCDate() - (dow === 0 ? 6 : dow - 1))

    const currentMonthWeeks: string[] = []
    while (cursor <= lastDay) {
      currentMonthWeeks.push(cursor.toISOString().split('T')[0])
      cursor.setUTCDate(cursor.getUTCDate() + 7)
    }

    // Past weeks (12 back) to fill the dropdown
    const pastWeeks = getWeekOptions(12).map(w => w.weekStart)

    // Merge: current month first (newest first), then past weeks not already listed
    const allWeekStarts = [
      ...currentMonthWeeks.slice().reverse(),
      ...pastWeeks.filter(w => !currentMonthWeeks.includes(w))
    ]

    return allWeekStarts.map(weekStart => ({
      weekStart,
      weekEnd: getWeekEnd(weekStart),
      label: getWeekLabel(weekStart),
    }))
  }, [])

  useEffect(() => {
    const fetchClients = async () => {
      const { data } = await supabase.from('clients').select('id, name, company').eq('status', 'active').order('name')
      setClients(sortAlphabetically(data || [], client => client.name))
      if (data && data.length > 0) setSelectedClientId(data[0].id)
    }
    fetchClients()
  }, [])

  const loadTargets = async (clientId: string, type: 'weekly' | 'monthly', p: string) => {
    const { data } = await supabase
      .from('targets')
      .select('metric_id, target_value')
      .eq('client_id', clientId)
      .eq('target_type', type)
      .eq('period', p)

    const targetMap: Record<string, number> = {}
    data?.forEach(t => { if (t.target_value !== null) targetMap[t.metric_id] = t.target_value })
    setTargetValues(targetMap)
  }

  const loadPreviousPeriodTargets = async (clientId: string, type: 'weekly' | 'monthly', currentPeriod: string) => {
    let prevPeriod: string
    if (type === 'weekly') {
      const d = new Date(currentPeriod)
      d.setDate(d.getDate() - 7)
      prevPeriod = d.toISOString().split('T')[0]
    } else {
      // UTC throughout — mixing a UTC-parsed date with local getMonth/setMonth
      // shifted the result by an extra month for negative-UTC-offset viewers.
      const [year, month] = currentPeriod.split('-').map(Number) // month is 1-indexed
      const prevMonthIndex = month - 2 // -1 for 0-indexing, -1 for "previous"
      const d = new Date(Date.UTC(year, prevMonthIndex, 1))
      prevPeriod = d.toISOString().slice(0, 7)
    }

    const { data } = await supabase
      .from('targets')
      .select('metric_id, target_value')
      .eq('client_id', clientId)
      .eq('target_type', type)
      .eq('period', prevPeriod)

    const prevMap: Record<string, number> = {}
    data?.forEach(t => { if (t.target_value !== null) prevMap[t.metric_id] = t.target_value })
    setPreviousTargets(prevMap)
  }

  const loadMTDActuals = async (clientId: string, p: string, type: 'weekly' | 'monthly') => {
    let weekStarts: string[] = []

    if (type === 'monthly') {
      // UTC throughout — this used to build local-midnight Dates and read
      // getDay()/setDate() (local), then serialize with toISOString() (UTC).
      // In any UTC+ timezone (e.g. IST), every emitted date landed on the
      // wrong weekday (a Sunday instead of the true Monday week_start),
      // so `.in('week_start', weekStarts)` matched zero rows and MTD
      // actuals were always blank for monthly targets.
      const [year, month] = p.split('-').map(Number)
      const end = new Date(Date.UTC(year, month, 0))
      const d = new Date(Date.UTC(year, month - 1, 1))
      while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1)
      while (d <= end) {
        weekStarts.push(d.toISOString().split('T')[0])
        d.setUTCDate(d.getUTCDate() + 7)
      }
    } else {
      weekStarts = [p]
    }

    const { data: weeklyRows } = await supabase
      .from('weekly_data')
      .select('week_start, content_metrics, leadgen_metrics')
      .eq('client_id', clientId)
      .in('week_start', weekStarts)
      .order('week_start', { ascending: true })

    const actuals: Record<string, number> = {}
    const counts: Record<string, number> = {}
    weeklyRows?.forEach(row => {
      [...ALL_METRICS, ...customMetrics].filter(m => m.hasTarget).forEach(metric => {
        const col = metric.category === 'content' ? 'content_metrics' : 'leadgen_metrics'
        const val = (row[col] as any)?.[metric.id]?.value
        if (val !== null && val !== undefined && val !== '' && !isNaN(Number(val))) {
          // Running totals (subscribers) are the latest week's reading; they are not sums.
          actuals[metric.id] = CUMULATIVE_METRIC_IDS.has(metric.id) ? Number(val) : (actuals[metric.id] ?? 0) + Number(val)
          counts[metric.id] = (counts[metric.id] ?? 0) + 1
        }
      })
    })
    // Percentages (open rate...) are per-week rates: average them, never sum.
    ;[...ALL_METRICS, ...customMetrics].forEach(metric => {
      if (metric.type === 'percentage' && counts[metric.id]) actuals[metric.id] = actuals[metric.id] / counts[metric.id]
    })

    if (type === 'monthly') {
      const { data: ahaRows } = await supabase
        .from('aha_moments')
        .select('*')
        .eq('client_id', clientId)
      const monthRows = (ahaRows ?? []).filter(
        r => getAhaMomentScope(r) === 'client' && getAhaMomentMonth(r) === p
      )
      actuals[AHA_METRIC_IDS.client.content] = monthRows.filter(r => getAhaMomentCategory(r) === 'content').length
      actuals[AHA_METRIC_IDS.client.leadgen] = monthRows.filter(r => getAhaMomentCategory(r) === 'leadgen').length
    }

    setMTDActuals(actuals)
  }

  useEffect(() => {
    if (!selectedClientId) { setCustomMetrics([]); return }
    fetchEffectiveMetrics(selectedClientId).then(effective => {
      setCustomMetrics(effective.all.filter(m => !ALL_METRICS.some(std => std.id === m.id)))
    })
  }, [selectedClientId])

  useEffect(() => {
    if (!selectedClientId || !period) return
    Promise.all([
      loadTargets(selectedClientId, targetType, period),
      loadPreviousPeriodTargets(selectedClientId, targetType, period),
      loadMTDActuals(selectedClientId, period, targetType)
    ])
  }, [selectedClientId, targetType, period, customMetrics])

  const handleTargetChange = (metricId: string, value: number) => {
    setTargetValues(prev => ({ ...prev, [metricId]: value }))
  }

  const saveAllTargets = async () => {
    if (!user) return
    setSaving(true)
    const rows = Object.entries(targetValues)
      .filter(([_, val]) => val !== null && val !== undefined)
      .map(([metricId, targetValue]) => ({
        client_id: selectedClientId,
        metric_id: metricId,
        target_type: targetType,
        period: period,
        target_value: Number(targetValue),
      }))

    const { error } = await supabase
      .from('targets')
      .upsert(rows, { onConflict: 'client_id,metric_id,target_type,period' })

    setSaving(false)
    if (error) { toast.error('Save failed: ' + error.message); return }
    toast.success('Targets saved successfully.')
  }

  // Load sales targets (client_id IS NULL)
  const loadSalesTargets = async (type: 'weekly' | 'monthly', p: string) => {
    const { data } = await supabase
      .from('targets')
      .select('metric_id, target_value')
      .is('client_id', null)
      .eq('target_type', type)
      .eq('period', p)
      .in('metric_id', SALES_TARGET_METRIC_IDS)
    const map: Record<string, number> = {}
    data?.forEach(t => { if (t.target_value !== null) map[t.metric_id] = t.target_value })
    setSalesTargetValues(map)
  }

  const loadSalesActuals = async (type: 'weekly' | 'monthly', p: string) => {
    const starts = type === 'weekly' ? [p] : weeksInMonth(p)
    const { data } = await supabase.from('sales_weekly_data').select('cold_email').in('week_start', starts)
    const sums: Record<string, number> = {}, counts: Record<string, number> = {}
    ;(data || []).forEach(row => SALES_TARGET_METRIC_IDS.forEach(id => { const v = (row.cold_email as any)?.[id]; if (v !== null && v !== undefined && !isNaN(Number(v))) { sums[id] = (sums[id] || 0) + Number(v); counts[id] = (counts[id] || 0) + 1 } }))
    const actuals: Record<string, number> = Object.fromEntries(Object.keys(sums).map(id => [id, type === 'monthly' && (id === 'SO52' || id === 'SO54') ? sums[id] / counts[id] : sums[id]]))
    if (type === 'monthly') {
      const { data: ahaRows } = await supabase.from('aha_moments').select('*').is('client_id', null)
      const monthRows = (ahaRows ?? []).filter(r => getAhaMomentScope(r) === 'sales' && getAhaMomentMonth(r) === p)
      actuals[AHA_METRIC_IDS.sales.content] = monthRows.filter(r => getAhaMomentCategory(r) === 'content').length
      actuals[AHA_METRIC_IDS.sales.leadgen] = monthRows.filter(r => getAhaMomentCategory(r) === 'leadgen').length
    }
    setSalesActuals(actuals)
  }

  useEffect(() => {
    if (activeSection !== 'sales') return
    const p = targetType === 'weekly' ? selectedWeekStart : selectedMonth
    loadSalesTargets(targetType, p)
    loadSalesActuals(targetType, p)
  }, [activeSection, selectedWeekStart, selectedMonth, targetType])

  const saveSalesTargets = async () => {
    setSalesSaving(true)
    try {
      // Delete existing, then insert fresh (avoids null upsert issues)
      const { error: deleteError } = await supabase.from('targets')
        .delete()
        .is('client_id', null)
        .eq('target_type', targetType)
        .eq('period', targetType === 'weekly' ? selectedWeekStart : selectedMonth)
        .in('metric_id', SALES_TARGET_METRIC_IDS)
      if (deleteError) throw deleteError

      const rows = Object.entries(salesTargetValues)
        .filter(([id]) => SALES_TARGET_METRIC_IDS.includes(id))
        .filter(([_, val]) => val !== null && val !== undefined)
        .map(([metricId, targetValue]) => ({
          client_id: null as string | null,
          metric_id: metricId,
          target_type: targetType,
          period: targetType === 'weekly' ? selectedWeekStart : selectedMonth,
          target_value: Number(targetValue),
        }))

      if (rows.length > 0) {
        const { error } = await supabase.from('targets').insert(rows)
        if (error) throw error
      }
      toast.success('Sales targets saved.')
    } catch (e: any) {
      toast.error('Save failed: ' + e.message)
    } finally {
      setSalesSaving(false)
    }
  }

  const loadTjTargets = async (type: 'weekly' | 'monthly', p: string) => {
    const { data } = await supabase
      .from('targets')
      .select('metric_id, target_value')
      .is('client_id', null)
      .eq('target_type', type)
      .eq('period', p)
      .in('metric_id', TJ_TARGET_METRIC_IDS)

    const map: Record<string, number> = {}
    data?.forEach(target => {
      if (target.target_value !== null) map[target.metric_id] = target.target_value
    })
    setTjTargetValues(map)
  }

  // Monday week-starts that begin inside the month, mirroring loadMTDActuals'
  // month-to-weeks expansion below (kept UTC throughout for the same reason:
  // a local-Date/getDay+toISOString mix lands on the wrong weekday in IST).
  const weeksInMonth = (p: string): string[] => {
    const [year, month] = p.split('-').map(Number)
    const end = new Date(Date.UTC(year, month, 0))
    const d = new Date(Date.UTC(year, month - 1, 1))
    while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1)
    const weeks: string[] = []
    while (d <= end) {
      weeks.push(d.toISOString().split('T')[0])
      d.setUTCDate(d.getUTCDate() + 7)
    }
    return weeks
  }

  const MM_TARGET_GROUPS = useMemo(() => [
    { title: 'LinkedIn', metrics: MM_LINKEDIN_METRICS.filter(m => m.hasTarget) },
    { title: 'Instagram', metrics: MM_INSTAGRAM_METRICS.filter(m => m.hasTarget) },
    { title: 'Website', metrics: MM_WEBSITE_METRICS.filter(m => m.hasTarget) },
    { title: 'SEO', metrics: MM_SEO_METRICS.filter(m => m.hasTarget) },
    { title: 'Other Channels', metrics: MM_OTHER_METRICS.filter(m => m.hasTarget) },
    { title: 'Ads', metrics: MM_ADS_METRICS.filter(m => m.hasTarget) },
    ...(targetType === 'monthly' ? [{ title: 'Aha Moments (Monthly)', metrics: MM_AHA_METRICS }] : []),
  ], [targetType])
  const MM_TARGET_METRIC_IDS = useMemo(() => MM_TARGET_GROUPS.flatMap(g => g.metrics.map(m => m.id)), [MM_TARGET_GROUPS])
  const loadMmTargets = async (type: 'weekly' | 'monthly', p: string) => {
    const { data } = await supabase.from('targets').select('metric_id,target_value').is('client_id', null).eq('target_type', type).eq('period', p).in('metric_id', MM_TARGET_METRIC_IDS)
    setMmTargetValues(Object.fromEntries((data || []).filter(r => r.target_value !== null).map(r => [r.metric_id, Number(r.target_value)])))
  }
  const loadMmActuals = async (type: 'weekly' | 'monthly', p: string) => {
    const { data } = await supabase.from('mm_weekly_data').select('week_start,linkedin,instagram,website,quora,reddit,ads').in('week_start', type === 'weekly' ? [p] : weeksInMonth(p)).order('week_start', { ascending: true })
    const sums: Record<string, number> = {}, counts: Record<string, number> = {}
    ;(data || []).forEach(row => MM_TARGET_GROUPS.forEach(g => g.metrics.forEach(m => { const columns = g.title === 'LinkedIn' ? ['linkedin'] : g.title === 'Instagram' ? ['instagram'] : g.title === 'Website' || g.title === 'SEO' ? ['website'] : g.title === 'Other Channels' ? ['quora','reddit'] : ['ads']; const raw = columns.map(c => (row as any)[c]?.[m.id]?.value).find(v => v !== undefined && v !== null); if (raw !== undefined && !isNaN(Number(raw))) { sums[m.id] = CUMULATIVE_METRIC_IDS.has(m.id) ? Number(raw) : (sums[m.id] || 0) + Number(raw); counts[m.id] = (counts[m.id] || 0) + 1 } })))
    const actuals: Record<string, number> = Object.fromEntries(Object.keys(sums).map(id => [id, type === 'monthly' && (MM_TARGET_GROUPS.flatMap(g => g.metrics).find(m => m.id === id)?.type === 'percentage' || AVERAGED_NUMBER_IDS.has(id)) ? sums[id] / counts[id] : sums[id]]))
    if (type === 'monthly') {
      const { data: ahaRows } = await supabase.from('aha_moments').select('*').is('client_id', null)
      const monthRows = (ahaRows ?? []).filter(r => getAhaMomentScope(r) === 'mm' && getAhaMomentMonth(r) === p)
      actuals[AHA_METRIC_IDS.mm.content] = monthRows.filter(r => getAhaMomentCategory(r) === 'content').length
      actuals[AHA_METRIC_IDS.mm.leadgen] = monthRows.filter(r => getAhaMomentCategory(r) === 'leadgen').length
    }
    setMmActuals(actuals)
  }
  useEffect(() => { if (activeSection !== 'mm') return; const p = targetType === 'weekly' ? selectedWeekStart : selectedMonth; loadMmTargets(targetType, p); loadMmActuals(targetType, p) }, [activeSection, targetType, selectedWeekStart, selectedMonth, MM_TARGET_METRIC_IDS])
  const saveMmTargets = async () => {
    setMmSaving(true); const p = targetType === 'weekly' ? selectedWeekStart : selectedMonth
    try { const { error: de } = await supabase.from('targets').delete().is('client_id', null).eq('target_type', targetType).eq('period', p).in('metric_id', MM_TARGET_METRIC_IDS); if (de) throw de; const rows = Object.entries(mmTargetValues).filter(([id]) => MM_TARGET_METRIC_IDS.includes(id)).map(([metric_id, target_value]) => ({ client_id: null as string | null, metric_id, target_type: targetType, period: p, target_value: Number(target_value) })); if (rows.length) { const { error } = await supabase.from('targets').insert(rows); if (error) throw error }; toast.success('MM Company Content targets saved.') } catch (e: any) { toast.error('Save failed: ' + e.message) } finally { setMmSaving(false) }
  }

  const loadTjActuals = async (type: 'weekly' | 'monthly', p: string) => {
    const weekStarts = type === 'monthly' ? weeksInMonth(p) : [p]
    const { data } = await supabase
      .from('tj_weekly_data')
      .select('week_start, instagram, youtube, tiktok, email_newsletter, video_pipeline')
      .in('week_start', weekStarts)
      .order('week_start', { ascending: true })

    const sums: Record<string, number> = {}
    const counts: Record<string, number> = {}
    data?.forEach(row => {
      const sources = [
        row.instagram,
        row.youtube,
        row.tiktok,
        row.email_newsletter,
        row.video_pipeline,
      ] as Array<Record<string, any> | null>

      TJ_TARGET_METRIC_IDS.forEach(metricId => {
        const entry = sources
          .map(source => source?.[metricId])
          .find(value => value !== null && value !== undefined)
        const rawValue = typeof entry === 'object' && entry !== null ? entry.value : entry
        if (rawValue !== null && rawValue !== undefined && !isNaN(Number(rawValue))) {
          // Running totals (total followers/subscribers) are the latest week's reading
          sums[metricId] = CUMULATIVE_METRIC_IDS.has(metricId) ? Number(rawValue) : (sums[metricId] ?? 0) + Number(rawValue)
          counts[metricId] = (counts[metricId] ?? 0) + 1
        }
      })
    })

    const actuals: Record<string, number> = {}
    TJ_TARGET_METRIC_IDS.forEach(metricId => {
      if (sums[metricId] === undefined) return
      actuals[metricId] = tjPercentageIds.has(metricId) ? sums[metricId] / counts[metricId] : sums[metricId]
    })
    if (type === 'monthly') {
      const { data: ahaRows } = await supabase.from('aha_moments').select('*').is('client_id', null)
      const monthRows = (ahaRows ?? []).filter(r => getAhaMomentScope(r) === 'tj' && getAhaMomentMonth(r) === p)
      actuals[AHA_METRIC_IDS.tj.content] = monthRows.filter(r => getAhaMomentCategory(r) === 'content').length
      actuals[AHA_METRIC_IDS.tj.leadgen] = monthRows.filter(r => getAhaMomentCategory(r) === 'leadgen').length
    }
    setTjActuals(actuals)
  }

  useEffect(() => {
    if (activeSection !== 'tj') return
    const tjPeriod = targetType === 'weekly' ? selectedWeekStart : selectedMonth
    loadTjTargets(targetType, tjPeriod)
    loadTjActuals(targetType, tjPeriod)
    // TJ_TARGET_METRIC_IDS starts as the static catalog and is replaced once
    // useEffectiveTjMetrics' async fetch resolves. Without it as a
    // dependency, opening the TJ tab before that fetch resolves loaded
    // targets/actuals filtered to the stale id list, silently omitting any
    // custom TJ metric until the week or tab was changed again.
  }, [activeSection, targetType, selectedWeekStart, selectedMonth, TJ_TARGET_METRIC_IDS])

  const saveTjTargets = async () => {
    setTjSaving(true)
    try {
      const tjPeriod = targetType === 'weekly' ? selectedWeekStart : selectedMonth
      const { error: deleteError } = await supabase
        .from('targets')
        .delete()
        .is('client_id', null)
        .eq('target_type', targetType)
        .eq('period', tjPeriod)
        .in('metric_id', TJ_TARGET_METRIC_IDS)
      if (deleteError) throw deleteError

      const rows = Object.entries(tjTargetValues)
        .filter(([metricId]) => TJ_TARGET_METRIC_IDS.includes(metricId))
        .filter(([, value]) => value !== null && value !== undefined)
        .map(([metricId, targetValue]) => ({
          client_id: null as string | null,
          metric_id: metricId,
          target_type: targetType,
          period: tjPeriod,
          target_value: Number(targetValue),
        }))

      if (rows.length > 0) {
        const { error } = await supabase.from('targets').insert(rows)
        if (error) throw error
      }
      toast.success('TJ personal channel targets saved.')
    } catch (error: any) {
      toast.error('Save failed: ' + error.message)
    } finally {
      setTjSaving(false)
    }
  }

  const renderInternalTargetRow = (
    metric: Pick<CompanyMetric, 'id' | 'name' | 'unit' | 'type'>,
    values: Record<string, number>,
    actuals: Record<string, number>,
    setValues: React.Dispatch<React.SetStateAction<Record<string, number>>>,
  ) => {
    // Percentage-type entries in company_metrics.ts (standard and custom)
    // don't always carry an explicit unit — derive '%' from type so the
    // suffix isn't silently missing, matching the same fallback added to
    // DashboardPage.tsx's TJChannelCard.
    const unit = metric.unit ?? (metric.type === 'percentage' ? '%' : undefined)
    const target = values[metric.id]
    const actual = actuals[metric.id]
    const achievement = target && actual !== undefined ? Math.round((actual / target) * 100) : null
    const achievementColor = achievement === null ? '#999'
      : achievement >= 100 ? '#3B82F6'
      : achievement >= 70 ? '#22C55E'
      : achievement >= 40 ? '#EAB308'
      : '#EF4444'

    return (
      <tr key={metric.id} style={{ borderBottom: '1px solid #F5F5F5' }}>
        <td style={{ padding: '10px 8px', fontSize: '14px' }}>
          {metric.name}
          <span style={{ marginLeft: '6px', fontSize: '11px', color: '#bbb' }}>{metric.id}</span>
        </td>
        <td style={{ padding: '10px 8px', textAlign: 'right' }}>
          <input
            type="number"
            onWheel={(e) => e.currentTarget.blur()}
            value={target ?? ''}
            placeholder={metric.id.includes('AHA_') ? String(DEFAULT_AHA_MONTHLY_TARGET) : '-'}
            onChange={event => setValues(previous => ({ ...previous, [metric.id]: Number(event.target.value) }))}
            style={{ width: '90px', padding: '6px 10px', border: '1px solid #E5E5E5', borderRadius: '6px', fontSize: '14px', fontWeight: '600', textAlign: 'right', outline: 'none' }}
            onFocus={event => event.target.style.borderColor = '#FFC947'}
            onBlur={event => event.target.style.borderColor = '#E5E5E5'}
          />
          {unit === '%' && <span style={{ marginLeft: '4px', color: '#999' }}>%</span>}
        </td>
        <td style={{ padding: '10px 8px', textAlign: 'right', fontWeight: '600', fontSize: '14px' }}>
          {actual !== undefined ? actual.toLocaleString() : '-'}
        </td>
        <td style={{ padding: '10px 8px', textAlign: 'right', fontWeight: '700', fontSize: '13px', color: achievementColor }}>
          {achievement !== null ? `${achievement}%` : '-'}
        </td>
      </tr>
    )
  }

  const targetableMetrics = [...ALL_METRICS, ...customMetrics].filter(m => m.hasTarget)
  const targetableContent = targetableMetrics.filter(m => m.category === 'content')
  const targetableLeadGen = targetableMetrics.filter(m => m.category === 'leadgen')

  const renderSection = (title: string, metrics: Metric[]) => (
    <>
      <tr>
        <th colSpan={5} style={{
          background: '#F9F9F9',
          padding: '10px 8px',
          fontSize: '12px',
          fontWeight: '700',
          color: '#666',
          textTransform: 'uppercase',
          letterSpacing: '0.5px',
          borderBottom: '1px solid #E5E5E5'
        }}>
          {title}
        </th>
      </tr>
      {metrics.map(m => (
        <TargetRow
          key={m.id}
          metric={m}
          currentTarget={targetValues[m.id]}
          previousTarget={previousTargets[m.id]}
          mtdActual={mtdActuals[m.id]}
          onChange={handleTargetChange}
          targetType={targetType}
        />
      ))}
    </>
  )

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
        <h1 className="text-2xl font-black uppercase tracking-tight">Set Targets</h1>
        <div className="flex gap-1 border rounded-lg p-1 bg-muted/40">
          <button
            onClick={() => setActiveSection('client')}
            className={`px-4 py-1.5 rounded text-xs font-black uppercase tracking-wider transition-all ${activeSection === 'client' ? 'bg-gold text-black shadow' : 'text-muted-foreground hover:text-foreground'}`}
          >Client Metrics</button>
          <button
            onClick={() => setActiveSection('sales')}
            className={`px-4 py-1.5 rounded text-xs font-black uppercase tracking-wider transition-all ${activeSection === 'sales' ? 'bg-gold text-black shadow' : 'text-muted-foreground hover:text-foreground'}`}
          >Sales & Outreach</button>
          <button
            onClick={() => setActiveSection('tj')}
            className={`px-4 py-1.5 rounded text-xs font-black uppercase tracking-wider transition-all ${activeSection === 'tj' ? 'bg-gold text-black shadow' : 'text-muted-foreground hover:text-foreground'}`}
          >TJ Personal Channels</button>
          <button onClick={() => setActiveSection('mm')} className={`px-4 py-1.5 rounded text-xs font-black uppercase tracking-wider transition-all ${activeSection === 'mm' ? 'bg-gold text-black shadow' : 'text-muted-foreground hover:text-foreground'}`}>MM Company Content</button>
        </div>
      </div>

      {activeSection === 'tj' && (
        <div className="space-y-6">
          <Card className="p-6 bg-muted/20 border-none shadow-none">
            <div className="flex flex-col md:flex-row gap-4 items-end">
              <Tabs value={targetType} onValueChange={(v: any) => setTargetType(v)}>
                <TabsList>
                  <TabsTrigger value="weekly">Weekly</TabsTrigger>
                  <TabsTrigger value="monthly">Monthly</TabsTrigger>
                </TabsList>
              </Tabs>
              <div className="space-y-2 min-w-[260px]">
                <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-widest">
                  {targetType === 'weekly' ? 'Week' : 'Month'}
                </Label>
                {targetType === 'weekly' ? (
                  <Select value={selectedWeekStart} onValueChange={setSelectedWeekStart}>
                    <SelectTrigger className="bg-background font-bold h-11"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {weekOptions.map(week => <SelectItem key={week.weekStart} value={week.weekStart}>{week.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                ) : (
                  <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                    <SelectTrigger className="bg-background font-bold h-11"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {monthOptions.map(month => <SelectItem key={month.period} value={month.period}>{month.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                )}
              </div>
              <p className="text-xs text-muted-foreground pb-2">
                {targetType === 'weekly' ? 'Weekly' : 'Monthly'} targets and actuals for TJ's Instagram, YouTube, Newsletter and Video Pipeline channels.
              </p>
            </div>
          </Card>

          <div className="border rounded-xl overflow-hidden bg-white shadow-sm">
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#FFC947' }}>
                  <th style={{ padding: '12px 10px', textAlign: 'left', fontSize: '11px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '1px' }}>Metric</th>
                  <th style={{ padding: '12px 10px', textAlign: 'right', fontSize: '11px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '1px' }}>
                    {targetType === 'weekly' ? 'This Week Target' : 'This Month Target'}
                  </th>
                  <th style={{ padding: '12px 10px', textAlign: 'right', fontSize: '11px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '1px' }}>
                    {targetType === 'weekly' ? 'This Week Actual' : 'MTD Actual'}
                  </th>
                  <th style={{ padding: '12px 10px', textAlign: 'right', fontSize: '11px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '1px' }}>Ach%</th>
                </tr>
              </thead>
              <tbody>
                {TJ_TARGET_GROUPS.map(group => (
                  <React.Fragment key={group.title}>
                    <tr>
                      <th colSpan={4} style={{ background: '#F9F9F9', padding: '10px 8px', fontSize: '12px', fontWeight: '700', color: '#666', textTransform: 'uppercase', letterSpacing: '0.5px', borderBottom: '1px solid #E5E5E5' }}>
                        {group.title}
                      </th>
                    </tr>
                    {group.metrics.map(metric => renderInternalTargetRow(metric, tjTargetValues, tjActuals, setTjTargetValues))}
                  </React.Fragment>
                ))}
              </tbody>
            </table>

            <div style={{ position: 'sticky', bottom: 0, background: 'white', borderTop: '1px solid #E5E5E5', padding: '16px 24px', display: 'flex', justifyContent: 'flex-end', gap: '12px', zIndex: 10 }}>
              <span style={{ color: '#999', fontSize: '13px', alignSelf: 'center', fontWeight: '500' }}>
                {Object.keys(tjTargetValues).length} targets configured
              </span>
              <button
                onClick={saveTjTargets}
                disabled={tjSaving}
                style={{ background: tjSaving ? '#E5E5E5' : '#FFC947', color: '#000', border: 'none', borderRadius: '8px', padding: '10px 28px', fontWeight: '800', fontSize: '15px', cursor: tjSaving ? 'not-allowed' : 'pointer', boxShadow: '0 4px 14px 0 rgba(255, 201, 71, 0.39)', transition: 'all 0.2s ease' }}
              >
                {tjSaving ? 'Saving...' : 'Save TJ Targets'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Sales & Outreach internal targets ─── */}
      {activeSection === 'sales' && (
        <div className="space-y-6">
          <Card className="p-6 bg-muted/20 border-none shadow-none">
            <div className="flex flex-col md:flex-row gap-4 items-end">
              <Tabs value={targetType} onValueChange={(v: any) => setTargetType(v)}><TabsList><TabsTrigger value="weekly">Weekly</TabsTrigger><TabsTrigger value="monthly">Monthly</TabsTrigger></TabsList></Tabs>
              <div className="space-y-2 min-w-[260px]">
                <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-widest">{targetType === 'weekly' ? 'Week' : 'Month'}</Label>
                {targetType === 'weekly' ? <Select value={selectedWeekStart} onValueChange={setSelectedWeekStart}>
                  <SelectTrigger className="bg-background font-bold h-11"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {weekOptions.map(w => <SelectItem key={w.weekStart} value={w.weekStart}>{w.label}</SelectItem>)}
                  </SelectContent>
                </Select> : <Select value={selectedMonth} onValueChange={setSelectedMonth}><SelectTrigger className="bg-background font-bold h-11"><SelectValue /></SelectTrigger><SelectContent>{monthOptions.map(m => <SelectItem key={m.period} value={m.period}>{m.label}</SelectItem>)}</SelectContent></Select>}
              </div>
              <p className="text-xs text-muted-foreground pb-2">
                These are internal {targetType} targets for the Cold Emailing section of Sales & Outreach.
              </p>
            </div>
          </Card>

          <div className="border rounded-xl overflow-hidden bg-white shadow-sm">
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#FFC947' }}>
                  <th style={{ padding: '12px 10px', textAlign: 'left', fontSize: '11px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '1px' }}>METRIC</th>
                  <th style={{ padding: '12px 10px', textAlign: 'right', fontSize: '11px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '1px' }}>THIS WEEK TARGET</th>
                  <th style={{ padding: '12px 10px', textAlign: 'right', fontSize: '11px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '1px' }}>THIS WEEK ACTUAL</th>
                  <th style={{ padding: '12px 10px', textAlign: 'right', fontSize: '11px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '1px' }}>ACH%</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ...COLD_EMAIL_INTERNAL_METRICS.filter(m => !m.auto),
                  ...(targetType === 'monthly' ? SALES_AHA_METRICS : []),
                ].map(m => {
                  const target = salesTargetValues[m.id]
                  const actual = salesActuals[m.id]
                  const ach = target && actual !== undefined ? Math.round((actual / target) * 100) : null
                  const achColor = ach === null ? '#999' : ach >= 100 ? '#3B82F6' : ach >= 70 ? '#22C55E' : ach >= 40 ? '#EAB308' : '#EF4444'
                  return (
                    <tr key={m.id} style={{ borderBottom: '1px solid #F5F5F5' }}>
                      <td style={{ padding: '10px 8px', fontSize: '14px' }}>
                        {m.name}
                        <span style={{ marginLeft: '6px', fontSize: '11px', color: '#bbb' }}>{m.id}</span>
                      </td>
                      <td style={{ padding: '10px 8px', textAlign: 'right' }}>
                        <input
                          type="number"
                          onWheel={(e) => e.currentTarget.blur()}
                          value={target ?? ''}
                          placeholder={m.id.includes('AHA_') ? String(DEFAULT_AHA_MONTHLY_TARGET) : '-'}
                          onChange={e => setSalesTargetValues(prev => ({ ...prev, [m.id]: Number(e.target.value) }))}
                          style={{ width: '90px', padding: '6px 10px', border: '1px solid #E5E5E5', borderRadius: '6px', fontSize: '14px', fontWeight: '600', textAlign: 'right', outline: 'none' }}
                          onFocus={e => e.target.style.borderColor = '#FFC947'}
                          onBlur={e => e.target.style.borderColor = '#E5E5E5'}
                        />
                      </td>
                      <td style={{ padding: '10px 8px', textAlign: 'right', fontWeight: '600', fontSize: '14px' }}>{actual !== undefined ? actual : '-'}</td>
                      <td style={{ padding: '10px 8px', textAlign: 'right', fontWeight: '700', fontSize: '13px', color: achColor }}>{ach !== null ? `${ach}%` : '-'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>

            <div style={{ position: 'sticky', bottom: 0, background: 'white', borderTop: '1px solid #E5E5E5', padding: '16px 24px', display: 'flex', justifyContent: 'flex-end', gap: '12px', zIndex: 10 }}>
              <span style={{ color: '#999', fontSize: '13px', alignSelf: 'center', fontWeight: '500' }}>
                {Object.keys(salesTargetValues).length} targets configured
              </span>
              <button
                onClick={saveSalesTargets}
                disabled={salesSaving}
                style={{ background: salesSaving ? '#E5E5E5' : '#FFC947', color: '#000', border: 'none', borderRadius: '8px', padding: '10px 28px', fontWeight: '800', fontSize: '15px', cursor: salesSaving ? 'not-allowed' : 'pointer', boxShadow: '0 4px 14px 0 rgba(255, 201, 71, 0.39)', transition: 'all 0.2s ease' }}
              >
                {salesSaving ? 'Saving...' : 'Save Sales Targets'}
              </button>
            </div>
          </div>
        </div>
      )}

      {activeSection === 'mm' && <div className="space-y-6"><Card className="p-6 bg-muted/20 border-none shadow-none"><div className="flex gap-4 items-end"><Tabs value={targetType} onValueChange={(v: any) => setTargetType(v)}><TabsList><TabsTrigger value="weekly">Weekly</TabsTrigger><TabsTrigger value="monthly">Monthly</TabsTrigger></TabsList></Tabs><div className="min-w-[260px]"><Label>Period</Label>{targetType === 'weekly' ? <Select value={selectedWeekStart} onValueChange={setSelectedWeekStart}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{weekOptions.map(w => <SelectItem key={w.weekStart} value={w.weekStart}>{w.label}</SelectItem>)}</SelectContent></Select> : <Select value={selectedMonth} onValueChange={setSelectedMonth}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{monthOptions.map(m => <SelectItem key={m.period} value={m.period}>{m.label}</SelectItem>)}</SelectContent></Select>}</div></div></Card><div className="border rounded-xl overflow-hidden bg-white shadow-sm"><table style={{width:'100%',borderCollapse:'collapse'}}><thead><tr style={{background:'#FFC947'}}><th style={{padding:12,textAlign:'left'}}>METRIC</th><th style={{padding:12,textAlign:'right'}}>TARGET</th><th style={{padding:12,textAlign:'right'}}>ACTUAL</th><th style={{padding:12,textAlign:'right'}}>ACH%</th></tr></thead><tbody>{MM_TARGET_GROUPS.map(g => <React.Fragment key={g.title}><tr><th colSpan={4} style={{textAlign:'left',padding:10,background:'#F9F9F9'}}>{g.title}</th></tr>{g.metrics.map(m => renderInternalTargetRow(m, mmTargetValues, mmActuals, setMmTargetValues))}</React.Fragment>)}</tbody></table><div style={{padding:16,textAlign:'right'}}><button onClick={saveMmTargets} disabled={mmSaving} style={{background:'#FFC947',border:0,borderRadius:8,padding:'10px 28px',fontWeight:800}}>{mmSaving ? 'Saving...' : 'Save MM Targets'}</button></div></div></div>}

      {activeSection === 'client' && <><Card className="p-6 bg-muted/20 border-none shadow-none">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="space-y-2">
            <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-widest">Client</Label>
            <Select value={selectedClientId} onValueChange={setSelectedClientId}>
              <SelectTrigger className="bg-background font-bold h-11">
                <SelectValue placeholder="Select client" />
              </SelectTrigger>
              <SelectContent>
                {clients.map(c => (
                  <SelectItem key={c.id} value={c.id}>{c.name} - {c.company}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-widest">Type</Label>
            <Tabs value={targetType} onValueChange={(v: any) => setTargetType(v)} className="w-full">
              <TabsList className="grid grid-cols-2 h-11 p-1 bg-background border">
                <TabsTrigger value="weekly" className="font-bold data-[state=active]:bg-gold data-[state=active]:text-black">Weekly</TabsTrigger>
                <TabsTrigger value="monthly" className="font-bold data-[state=active]:bg-gold data-[state=active]:text-black">Monthly</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          <div className="space-y-2">
            <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-widest">Period</Label>
            {targetType === 'weekly' ? (
              <Select value={selectedWeekStart} onValueChange={setSelectedWeekStart}>
                <SelectTrigger className="bg-background font-bold h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {weekOptions.map(w => (
                    <SelectItem key={w.weekStart} value={w.weekStart}>{w.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                <SelectTrigger className="bg-background font-bold h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {monthOptions.map(m => (
                    <SelectItem key={m.period} value={m.period}>{m.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
        </div>
      </Card>

      <div className="border rounded-xl overflow-hidden bg-white shadow-sm">
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#FFC947' }}>
              <th style={{ padding: '12px 10px', textAlign: 'left', fontSize: '11px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '1px' }}>
                METRIC
              </th>
              <th style={{ padding: '12px 10px', textAlign: 'right', fontSize: '11px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '1px' }}>
                {targetType === 'weekly' ? 'THIS WEEK TARGET' : 'THIS MONTH TARGET'}
              </th>
              <th style={{ padding: '12px 10px', textAlign: 'right', fontSize: '11px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '1px' }}>
                {targetType === 'weekly' ? 'LAST WEEK TARGET' : 'LAST MONTH TARGET'}
              </th>
              <th style={{ padding: '12px 10px', textAlign: 'right', fontSize: '11px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '1px' }}>
                {targetType === 'weekly' ? 'THIS WEEK ACTUAL' : 'MTD ACTUAL'}
              </th>
              <th style={{ padding: '12px 10px', textAlign: 'right', fontSize: '11px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '1px' }}>
                ACH%
              </th>
            </tr>
          </thead>
          <tbody>
            {renderSection("Content Metrics", targetableContent)}
            {renderSection("Lead Gen Metrics", targetableLeadGen)}
            {targetType === 'monthly' && renderSection("Aha Moments (Monthly)", CLIENT_AHA_METRICS)}
          </tbody>
        </table>
        
        <div style={{
          position: 'sticky',
          bottom: 0,
          background: 'white',
          borderTop: '1px solid #E5E5E5',
          padding: '16px 24px',
          display: 'flex',
          justifyContent: 'flex-end',
          gap: '12px',
          zIndex: 10
        }}>
          <span style={{ color: '#999', fontSize: '13px', alignSelf: 'center', fontWeight: '500' }}>
            {Object.keys(targetValues).length} targets configured
          </span>
          <button
            onClick={saveAllTargets}
            disabled={saving || !selectedClientId}
            style={{
              background: saving ? '#E5E5E5' : '#FFC947',
              color: '#000',
              border: 'none',
              borderRadius: '8px',
              padding: '10px 28px',
              fontWeight: '800',
              fontSize: '15px',
              cursor: saving ? 'not-allowed' : 'pointer',
              boxShadow: '0 4px 14px 0 rgba(255, 201, 71, 0.39)',
              transition: 'all 0.2s ease'
            }}
          >
            {saving ? 'Saving...' : 'Save All Targets'}
          </button>
        </div>
      </div>
      </>}
    </div>
  )
}
