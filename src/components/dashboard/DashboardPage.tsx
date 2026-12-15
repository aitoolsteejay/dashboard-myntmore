import React, { useState, useEffect, useMemo, useRef } from 'react'
import { pagedSelect } from '@/utils/pagedSelect'
import { Link } from "@tanstack/react-router"
import { useAuth } from "@/lib/auth"
import { syncClientNotifications, dismissClientNotification } from "@/lib/notifications"
import { supabase } from "@/integrations/supabase/client"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { AlertCircle, TrendingUp, TrendingDown, CheckCircle2, AlertTriangle, Users, Target, Activity, Instagram, Youtube, Mail, Mic, Music2, ArrowRight, LayoutDashboard, Send, Handshake, IndianRupee, FileText, Star, Globe, Linkedin, ChevronDown, ChevronUp, MessageSquare, Trophy, Search, Pin, PinOff, Sparkles, Rocket } from "lucide-react"
// Removed lib/notifications import
import { Gift, Cake, Calendar, Bell, Check } from "lucide-react"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import { getPreviousWeekStart, getWeekLabel, getWeeksInSameMonth, isLastWeekOfMonth } from "@/utils/weekUtils"
import { CampaignMonthTable } from "../monday/CampaignMonthTable"
import { EditCampaignModal } from "../monday/EditCampaignModal"
import { GrowthInitiativesBoard } from "../growth/GrowthInitiativesBoard"
import { CONTENT_METRICS, LEADGEN_METRICS, ALL_METRICS, Metric } from "@/data/metrics"
import { orderMetricsByGroup } from "@/utils/metricOrder"
import { MEETING_TRACKERS, COMPANY_TOTAL_SOURCE_IDS } from "@/data/meetingTrackers"
import { useSalesSectionSettings } from "@/hooks/useSalesSectionSettings"
import { customMetricToMetric } from "@/hooks/useEffectiveMetrics"
import { MM_LINKEDIN_METRICS, MM_INSTAGRAM_METRICS, MM_WEBSITE_METRICS, MM_SEO_METRICS, MM_OTHER_METRICS, MM_ADS_METRICS, MM_VIDEO_METRICS, MM_AHA_METRICS, TJ_TIKTOK_METRICS, TJ_AHA_METRICS } from "@/data/company_metrics"
import { useEffectiveTjMetrics } from "@/hooks/useEffectiveTjMetrics"
import { findTarget } from "@/utils/targets"
import { getClientType, sortByClientType, CLIENT_TYPE_LABELS } from "@/utils/clientType"
import { getStartingFollowers } from "@/utils/clientFollowers"
import { CUMULATIVE_METRIC_IDS, AVERAGED_NUMBER_IDS, LOWER_IS_BETTER_METRIC_IDS } from "@/data/metricSemantics"
import { applySalesRates } from "@/utils/salesRates"
import { RATE_DEPENDENCIES, computeVolumeWeightedRate } from "@/utils/rateAggregation"
import { mv, mt, fmt, delta, deltaColor, tjVal, salesVal, sv, readMetric, formatMetricValue, formatDashboardValue } from "@/utils/dataUtils"

import { fmt as gFmt, fmtDelta, Delta, fmtPct, fmtPctDelta } from "@/utils/format"
import { calcRateCapped, readNum } from "@/utils/readMetric"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { buildWeekMetrics, formatMetricDisplay, formatPct } from "@/utils/metricCalculations"
import { backfillHighScores, fetchAllHighScores } from "@/utils/highScores"
import { fetchTJLifetimeHighs, TJLifetimeHighs } from "@/utils/tjHighScores"
import { fetchMMLifetimeHighs, MMLifetimeHighs } from "@/utils/mmHighScores"
import { fetchSalesLifetimeHighs, SalesLifetimeHighs } from "@/utils/salesHighScores"
import { SALES_SECTIONS } from "@/data/sales_metrics"
import { formatWeekDate, getTodayIST } from "@/utils/dateUtils"
import { sortAlphabetically } from "@/utils/sort"
import { useWorkspace } from "@/lib/workspace"
import type {
  WeeklyData, WeeklyDataSummary, Profile, MetricTarget, Actionable,
  Campaign, MyntmoreProcess, ProcessUpdate, TjWeeklyData, SalesWeeklyData,
  MmWeeklyData, AppNotification, ClientAlertRow, ClientWithManagers, HighScore,
} from '@/types'

// Helpers replaced by @/utils/dataUtils
function asDashboardRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

// --- DeliverableAlertRow sub-component ---
interface DeliverableAlertItem {
  clientId: string
  clientName: string
  notSubmitted: boolean
  lacking: Array<{ metricId: string; metricName: string; actual: number | null; target: number; pct: number | null }>
  worstPct: number | null
}

function DeliverableAlertRow({ item, displayWeek }: { item: DeliverableAlertItem; displayWeek: string }) {
  const [expanded, setExpanded] = React.useState(false)

  const pctColor = (pct: number | null) => {
    if (pct === null) return 'text-red-600'
    if (pct < 50) return 'text-red-600'
    if (pct < 80) return 'text-amber-600'
    return 'text-amber-500'
  }

  const dotColor = item.notSubmitted ? 'bg-red-500 animate-pulse' :
    (item.worstPct === null || item.worstPct < 50) ? 'bg-red-500' :
    item.worstPct < 80 ? 'bg-amber-500' : 'bg-amber-400'

  return (
    <div className="transition-colors">
      {/* Collapsed row */}
      <div
        className="flex items-center justify-between px-3 py-2.5 hover:bg-amber-50/60 cursor-pointer"
        onClick={() => !item.notSubmitted && setExpanded(e => !e)}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className={cn('w-2 h-2 rounded-full shrink-0', dotColor)} />
          <span className="text-xs font-black text-amber-950 truncate">{item.clientName}</span>
          {item.notSubmitted ? (
            <span className="text-[10px] font-bold text-red-600 bg-red-50 border border-red-200 rounded px-1.5 py-0.5 shrink-0">No data submitted</span>
          ) : (
            <span className="text-[10px] font-bold text-amber-700 shrink-0">
              {item.lacking.length} metric{item.lacking.length > 1 ? 's' : ''} below target
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link
            to="/data-entry"
            onClick={e => e.stopPropagation()}
            className="text-[10px] font-black text-amber-800 hover:text-amber-950 underline-offset-2 hover:underline"
          >
            Enter data →
          </Link>
          {!item.notSubmitted && (
            <ChevronDown className={cn('w-3 h-3 text-amber-600 transition-transform shrink-0', expanded && 'rotate-180')} />
          )}
        </div>
      </div>

      {/* Expanded metric breakdown */}
      {expanded && !item.notSubmitted && (
        <div className="px-8 pb-3 grid grid-cols-2 gap-x-6 gap-y-1.5 bg-amber-50/30">
          {item.lacking.map(m => (
            <div key={m.metricId} className="flex items-center justify-between gap-2">
              <span className="text-[10px] text-amber-900 font-semibold truncate">{m.metricName}</span>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className={cn('text-[10px] font-black tabular-nums', pctColor(m.pct))}>
                  {m.actual ?? 0} / {m.target}
                </span>
                <div className="w-16 h-1.5 bg-amber-100 rounded-full overflow-hidden">
                  <div
                    className={cn('h-full rounded-full', m.pct !== null && m.pct >= 80 ? 'bg-amber-400' : m.pct !== null && m.pct >= 50 ? 'bg-amber-500' : 'bg-red-500')}
                    style={{ width: `${Math.min(m.pct ?? 0, 100)}%` }}
                  />
                </div>
                <span className={cn('text-[9px] font-bold tabular-nums', pctColor(m.pct))}>
                  {m.pct !== null ? `${m.pct}%` : '-'}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function DashboardPage() {
  const { session, profile, isAdmin } = useAuth()
  const [clients, setClients] = useState<ClientWithManagers[]>([])
  const [alerts, setAlerts] = useState<ClientAlertRow[]>([])
  const [tjData, setTjData] = useState<TjWeeklyData | null>(null)
  const [tjPrev, setTjPrev] = useState<TjWeeklyData | null>(null)
  const [tjLifetimeHighs, setTjLifetimeHighs] = useState<TJLifetimeHighs>({})
  const effectiveTjMetrics = useEffectiveTjMetrics()
  const { isEnabled: isSalesSectionEnabled } = useSalesSectionSettings()
  const [mmLifetimeHighs, setMmLifetimeHighs] = useState<MMLifetimeHighs>({})
  // Individual sub-sections (a channel, Content Metrics, ...) the user has folded away
  const [collapsedBlocks, setCollapsedBlocks] = useState<Set<string>>(new Set())
  // Tables the user has frozen. Kept here, not in each table: the tables are
  // declared inside this component, so React remounts them on every render
  // and any state they own would reset.
  const [frozenTables, setFrozenTables] = useState<Set<string>>(new Set())
  const toggleFrozen = (id: string) => setFrozenTables(prev => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })
  // Client cards whose summary row stays pinned under the top bar while the card
  // is open, so you still see whose numbers you are reading further down.
  const [frozenClients, setFrozenClients] = useState<Set<string>>(new Set())
  const toggleFrozenClient = (id: string) => setFrozenClients(prev => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })
  const clientRowClass = (clientId: string, open: boolean) => cn(
    "flex flex-wrap items-center justify-between p-4 cursor-pointer transition-colors min-w-0 gap-x-4 gap-y-3",
    open && frozenClients.has(clientId)
      ? "sticky top-14 z-30 bg-card border-b shadow-md"
      : "hover:bg-muted/30",
  )
  const renderFreezeButton = (clientId: string) => {
    const frozen = frozenClients.has(clientId)
    return (
      <button
        type="button"
        onClick={e => { e.stopPropagation(); toggleFrozenClient(clientId) }}
        title={frozen ? 'Unfreeze this row' : 'Freeze this row while scrolling'}
        aria-pressed={frozen}
        className={cn(
          'ml-auto flex shrink-0 items-center gap-1 rounded border px-2 py-1 text-[10px] font-semibold transition-colors',
          frozen
            ? 'border-primary bg-primary text-primary-foreground'
            : 'border-border bg-background text-muted-foreground hover:border-primary hover:text-primary',
        )}
      >
        {frozen ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
        {frozen ? 'Unfreeze' : 'Freeze'}
      </button>
    )
  }
  const [salesLifetimeHighs, setSalesLifetimeHighs] = useState<SalesLifetimeHighs>({})
  const [salesData, setSalesData] = useState<SalesWeeklyData | null>(null)
  const [salesPrev, setSalesPrev] = useState<SalesWeeklyData | null>(null)
  const [mmData, setMmData] = useState<MmWeeklyData | null>(null)
  const [prevMmData, setPrevMmData] = useState<MmWeeklyData | null>(null)
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [weeklyData, setWeeklyData] = useState<WeeklyData[]>([])
  const [prevWeeklyData, setPrevWeeklyData] = useState<WeeklyData[]>([])
  const [monthWeeklyData, setMonthWeeklyData] = useState<WeeklyDataSummary[]>([])
  const [targets, setTargets] = useState<MetricTarget[]>([])
  const [monthlyTargets, setMonthlyTargets] = useState<MetricTarget[]>([])
  const [highScores, setHighScores] = useState<HighScore[]>([])
  const [editingCampaign, setEditingCampaign] = useState<Campaign | null>(null)
  const [actionables, setActionables] = useState<Actionable[]>([])
  const [processesData, setProcessesData] = useState<MyntmoreProcess[]>([])
  const [processesUpdates, setProcessesUpdates] = useState<ProcessUpdate[]>([])
  const [expandedProcesses, setExpandedProcesses] = useState<Set<string>>(new Set())
  const [expandedClients, setExpandedClients] = useState<Set<string>>(new Set())
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(new Set(['alerts']))
  const [loading, setLoading] = useState(true)
  const [isMonthlyView, setIsMonthlyView] = useState(false)
  const [monthTjRows, setMonthTjRows] = useState<any[]>([])
  const [monthSalesRows, setMonthSalesRows] = useState<any[]>([])
  const [monthMmRows, setMonthMmRows] = useState<any[]>([])
  const [weeklyBreakdownClients, setWeeklyBreakdownClients] = useState<Set<string>>(new Set())
  const [notifications, setNotifications] = useState<AppNotification[]>([])
  const [clientSettings, setClientSettings] = useState<Record<string, {
    active_content_metrics: string[] | null
    active_leadgen_metrics: string[] | null
    content_enabled: boolean
    leadgen_enabled: boolean
  }>>({})
  // Every client's own custom metrics, bulk-fetched once (not N+1 per client).
  const [customMetricsByClient, setCustomMetricsByClient] = useState<Record<string, Metric[]>>({})
  // A week switch can leave an older, slower request in flight. Its response
  // must never replace the data for the newly selected week.
  const dashboardRequestRef = useRef(0)

  // Moved up from further down in this component so monthTjAgg/monthSalesAgg/
  // monthMmAgg (below) can scope their "(Month to Date)" totals to the
  // selected week, matching clientMtdRows' behavior for client metrics.
  const { selectedWeek: displayWeek } = useWorkspace()

  const isServiceEnabled = (clientId: string, category: 'content' | 'leadgen') => {
    const settings = clientSettings[clientId]
    return category === 'content'
      ? settings?.content_enabled ?? true
      : settings?.leadgen_enabled ?? true
  }

  const customMetricsFor = (clientId: string, category: 'content' | 'leadgen') =>
    (customMetricsByClient[clientId] ?? []).filter(m => m.category === category)

  const renderClientAhaSummary = (clientId: string, clientMonthlyTargetsList: any[], mtdTotals?: Record<string, number>) => {
    const contentOn = isServiceEnabled(clientId, 'content')
    const leadgenOn = isServiceEnabled(clientId, 'leadgen')
    if (!contentOn && !leadgenOn) return null
    const monthKey = displayWeek.slice(0, 7)
    const contentCount = Number(mtdTotals?.C45 ?? 0)
    const leadgenCount = Number(mtdTotals?.L31 ?? 0)
    const contentTarget = findTarget(clientMonthlyTargetsList, 'C45', monthKey) ?? 2
    const leadgenTarget = findTarget(clientMonthlyTargetsList, 'L31', monthKey) ?? 2
    return (
      <p className="text-[10px] font-semibold text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2">
        <span>Aha (Mo):</span>
        {contentOn && (
          <span className={cn('font-bold', contentCount >= contentTarget ? 'text-green-600' : 'text-foreground/80')}>
            Content {contentCount}/{contentTarget}
          </span>
        )}
        {leadgenOn && (
          <span className={cn('font-bold', leadgenCount >= leadgenTarget ? 'text-green-600' : 'text-foreground/80')}>
            Lead Gen {leadgenCount}/{leadgenTarget}
          </span>
        )}
      </p>
    )
  }

  const activeMetricsFor = (clientId: string, category: 'content' | 'leadgen') => {
    const metrics = orderMetricsByGroup([...(category === 'content' ? CONTENT_METRICS : LEADGEN_METRICS), ...customMetricsFor(clientId, category)])
    const ids = category === 'content'
      ? clientSettings[clientId]?.active_content_metrics
      : clientSettings[clientId]?.active_leadgen_metrics
    if (ids === null || ids === undefined) return metrics
    const impressionIds = new Set(['C10', 'C26', 'C36', 'C37'])
    const impressionsEnabled = category === 'content' && ids.includes('C10')
    return metrics.filter(metric => ids.includes(metric.id) || (impressionsEnabled && impressionIds.has(metric.id)))
  }

  const handleDismissNotification = async (notification: any) => {
    setNotifications(prev => prev.filter(n => n.id !== notification.id))
    toast.success("Notification dismissed")
    // Persist the dismissal so it doesn't reappear on the next data refresh
    // (switching displayWeek, reloading, or another teammate opening the
    // dashboard) — it used to live only in this component's local state.
    await dismissClientNotification(notification.clientId, notification.type, notification.triggerDate)
  }

  // Helper: the actual next occurrence (with correct rollover year) of an
  // annual date, plus how many days away it is. Both the birthday/anniversary
  // trigger date (used for persistence + display) and the "years" count for
  // anniversaries are derived from this SAME computation so they can't drift
  // out of sync with each other the way they used to.
  const getNextOccurrence = (dateStr: string, today: Date): { date: Date; daysUntil: number; dateKey: string } => {
    // dateStr ("YYYY-MM-DD") parses as UTC midnight — read it back with UTC
    // getters, not local ones, or the month/day silently shift back a day
    // for any negative-UTC-offset viewer (e.g. the Americas).
    const d = new Date(dateStr)
    const thisYear = today.getFullYear()

    let next = new Date(thisYear, d.getUTCMonth(), d.getUTCDate())
    next.setHours(0, 0, 0, 0)

    if (next < today) {
      next = new Date(thisYear + 1, d.getUTCMonth(), d.getUTCDate())
    }

    const daysUntil = Math.round((next.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
    // `next` is a LOCAL date already representing the right calendar day —
    // next.toISOString() would re-serialize it via UTC and roll it back a
    // day for any positive-UTC-offset viewer (e.g. IST, +5:30), even though
    // `next` itself is correct. Format from the same local getters instead.
    const dateKey = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`
    return { date: next, daysUntil, dateKey }
  }

  const checkNotifications = async () => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const upcoming: any[] = []

    const { data: clients } = await supabase
      .from('clients')
      .select('id, name, birthday, myntmore_start_date')
      .eq('status', 'active')

    clients?.forEach(client => {
      // Birthday check - 21 days ahead
      if (client.birthday) {
        const { date: bdayNext, daysUntil, dateKey: triggerDate } = getNextOccurrence(client.birthday, today)
        if (daysUntil >= 0 && daysUntil <= 21) {
          const bdayLabel = bdayNext.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })
          upcoming.push({
            id: client.id + '_bday',
            clientId: client.id,
            clientName: client.name,
            type: 'birthday',
            triggerDate,
            daysUntil,
            severity: daysUntil <= 3 ? 'high' : daysUntil <= 7 ? 'medium' : 'low',
            message: daysUntil === 0
              ? `🎂 Today is ${client.name}'s birthday! Don't forget to wish them.`
              : `🎂 ${client.name}'s birthday is in ${daysUntil} day${daysUntil > 1 ? 's' : ''} · ${bdayLabel}`
          })
        }
      }

      // Work anniversary check - 21 days ahead
      if (client.myntmore_start_date) {
        const start = new Date(client.myntmore_start_date)
        const { date: annivNext, daysUntil, dateKey: triggerDate } = getNextOccurrence(client.myntmore_start_date, today)
        const years = annivNext.getFullYear() - start.getFullYear()

        if (daysUntil >= 0 && daysUntil <= 21 && years > 0) {
          const annexLabel = annivNext.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })
          upcoming.push({
            id: client.id + '_anniv',
            clientId: client.id,
            clientName: client.name,
            type: 'work_anniversary',
            triggerDate,
            daysUntil,
            severity: daysUntil <= 3 ? 'high' : daysUntil <= 7 ? 'medium' : 'low',
            message: daysUntil === 0
              ? `🎉 Today is ${client.name}'s ${years}-year anniversary with Myntmore!`
              : `🎉 ${client.name}'s ${years}-year Myntmore anniversary is in ${daysUntil} day${daysUntil > 1 ? 's' : ''} · ${annexLabel}`
          })
        }
      }
    })

    // Persist the current window so the topbar's badge count (and any other
    // reader of client_notifications) reflects reality instead of a table
    // nothing wrote to, and filter out anything already dismissed so it
    // doesn't reappear just because this ran again.
    const dismissedKeys = await syncClientNotifications(upcoming.map(n => ({
      clientId: n.clientId, notificationType: n.type, triggerDate: n.triggerDate, message: n.message,
    })))
    const stillActive = upcoming.filter(n => !dismissedKeys.has(`${n.clientId}:${n.type}:${n.triggerDate}`))

    stillActive.sort((a, b) => a.daysUntil - b.daysUntil)
    setNotifications(stillActive)
  }

  const toggleClient = (id: string) => {
    const next = new Set(expandedClients)
    if (next.has(id)) {
      next.delete(id)
      setExpandedClients(next)
    } else {
      next.add(id)
      setExpandedClients(next)
    }
  }

  const toggleWeeklyBreakdown = (id: string) => {
    const next = new Set(weeklyBreakdownClients)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setWeeklyBreakdownClients(next)
  }

  const toggleSection = (id: string) => {
    const next = new Set(collapsedSections)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setCollapsedSections(next)
  }

  const toggleBlock = (id: string) => {
    setCollapsedBlocks(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  // Title bar of one sub-section; click anywhere on it to fold/unfold the section's body.
  const BlockHeader = ({ id, title, icon: Icon }: { id: string, title: string, icon: any }) => {
    const collapsed = collapsedBlocks.has(id)
    return (
      <button
        type="button"
        onClick={() => toggleBlock(id)}
        aria-expanded={!collapsed}
        className="flex w-full items-center gap-2 pb-2 border-b border-muted sticky top-14 bg-background z-20 text-left cursor-pointer select-none"
      >
        <Icon className="w-4 h-4 text-gold" />
        <h4 className="text-xs font-black uppercase tracking-widest">{title}</h4>
        {collapsed ? <ChevronDown className="w-4 h-4 ml-auto text-muted-foreground" /> : <ChevronUp className="w-4 h-4 ml-auto text-muted-foreground" />}
      </button>
    )
  }

  const SectionHeader = ({ title, id, icon: Icon }: { title: string, id: string, icon: any }) => (
    <div 
      className="flex items-center justify-between py-4 border-b-2 border-gold cursor-pointer select-none group"
      onClick={() => toggleSection(id)}
    >
      <div className="flex items-center gap-2">
        <Icon className="w-5 h-5 text-gold" />
        <h2 className="text-xl font-black tracking-tight uppercase">{title}</h2>
      </div>
      {collapsedSections.has(id) ? <ChevronDown className="w-5 h-5" /> : <ChevronUp className="w-5 h-5" />}
    </div>
  )

  // The handful of metrics called out as monthly goals worth surfacing up
  // front (rather than left in the Monthly Target Status column's hover
  // tooltip) — one glance shows progress and what's left, no hovering needed.
  const MONTHLY_GOAL_METRICS: Record<'content_metrics' | 'leadgen_metrics', string[]> = {
    content_metrics: ['C01', 'C03', 'C09', 'C45'],
    leadgen_metrics: ['L10', 'L31'],
  }

  const MonthlyGoalCards = ({
    metrics,
    category,
    clientMonthlyTargets,
    clientMtdTotals,
    client,
    metricIds,
  }: {
    metrics: any[]
    category: 'content_metrics' | 'leadgen_metrics'
    clientMonthlyTargets: any[]
    clientMtdTotals: Record<string, number>
    client?: any
    metricIds?: string[]
  }) => {
    const rows = (metricIds ?? MONTHLY_GOAL_METRICS[category])
      .map(id => metrics.find(m => m.id === id))
      .filter((m): m is any => !!m)
      .map(m => {
        const target = findTarget(clientMonthlyTargets, m.id, displayWeek.slice(0, 7), client)
        const targetNum = target !== null ? Number(target) : null
        const mtdVal = clientMtdTotals[m.id] ?? null
        // `targetNum` can legitimately be 0 (a cleared target input saves as
        // 0, not null/undefined — see SettingsTargetsPage's saveAllTargets),
        // so every branch below must test `!== null`, never plain truthiness,
        // or a 0 target reads as "no target" and throws off pct/remaining.
        const remaining = targetNum !== null && mtdVal !== null ? Math.max(targetNum - mtdVal, 0) : null
        const pct = targetNum !== null && mtdVal !== null
          ? (targetNum > 0 ? Math.min(Math.round((mtdVal / targetNum) * 100), 100) : 100)
          : null
        return { m, mtdVal, targetNum, remaining, pct }
      })
      .filter(r => r.targetNum !== null)

    if (rows.length === 0) return null

    return (
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
        {rows.map(({ m, mtdVal, targetNum, remaining, pct }) => (
          <div key={m.id} className="rounded-lg border p-3 bg-muted/20">
            <p className="text-[10px] font-black uppercase tracking-wide text-muted-foreground mb-1.5">{m.name}</p>
            <div className="flex items-baseline gap-1 mb-1.5">
              <span className="text-lg font-black">{fmt(mtdVal)}</span>
              <span className="text-xs text-muted-foreground">/ {fmt(targetNum)} this month</span>
            </div>
            <div className="h-1.5 rounded-full bg-muted overflow-hidden mb-1.5">
              <div
                className={cn(
                  "h-full rounded-full",
                  mtdVal === null ? "bg-muted-foreground/30"
                    : (pct ?? 0) >= 100 ? "bg-green-500"
                    : (pct ?? 0) >= 50 ? "bg-amber-500"
                    : "bg-red-500"
                )}
                style={{ width: `${mtdVal === null ? 0 : (pct ?? 0)}%` }}
              />
            </div>
            <p className="text-[11px] font-semibold">
              {mtdVal === null
                ? <span className="text-muted-foreground">No data yet this month</span>
                : remaining !== null && remaining > 0
                  ? <span className="text-orange-600">{fmt(remaining)} more needed this month</span>
                  : <span className="text-green-600">Target hit this month ✓</span>}
            </p>
          </div>
        ))}
      </div>
    )
  }

  const MetricTable = ({
    metrics,
    currentData,
    prevData,
    category,
    clientTargets,
    clientMonthlyTargets,
    clientMtdTotals,
    clientHighScores,
    tableId,
    client,
  }: {
    tableId: string,
    metrics: any[],
    currentData: any,
    prevData: any,
    category: 'content_metrics' | 'leadgen_metrics',
    clientTargets: any[],
    clientMonthlyTargets: any[],
    clientMtdTotals: Record<string, number>,
    clientHighScores: HighScore[],
    client?: any,
  }) => {
    // `metrics` may already include this client's custom metrics merged in by
    // the caller; buildWeekMetrics needs those passed explicitly too so it
    // actually resolves their raw values instead of only iterating the shared
    // ALL_METRICS catalog.
    const extraMetrics = metrics.filter(m => !ALL_METRICS.some(std => std.id === m.id))
    const currentBuilt = buildWeekMetrics(currentData, extraMetrics)
    const prevBuilt = buildWeekMetrics(prevData, extraMetrics)
    const [expandedTextareas, setExpandedTextareas] = React.useState<Set<string>>(new Set())
    const stickyHeader = frozenTables.has(tableId)
    return (
    <div>
      <div className="flex items-center gap-3 px-1 py-1.5 text-[10px] font-semibold text-muted-foreground border-b mb-1">
        <span className="uppercase tracking-wide">Ach% key:</span>
        <span className="flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-sm bg-green-100 border border-green-400"></span><span className="text-green-700">≥100% On target</span></span>
        <span className="flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-sm bg-yellow-100 border border-yellow-400"></span><span className="text-yellow-700">75–99% Close</span></span>
        <span className="flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-sm bg-orange-100 border border-orange-400"></span><span className="text-orange-600">50–74% Below</span></span>
        <span className="flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-sm bg-red-100 border border-red-400"></span><span className="text-red-600">&lt;50% Off track</span></span>
        <span className="flex items-center gap-1 ml-2"><span className="text-yellow-500">★</span><span>New high</span></span>
        <span className="flex items-center gap-1"><span style={{ color: '#B8860B' }} className="font-bold">■</span><span style={{ color: '#B8860B' }}>Best ever</span></span>
        <button
          onClick={() => toggleFrozen(tableId)}
          className={`ml-auto flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold border transition-colors ${stickyHeader ? 'bg-primary text-primary-foreground border-primary' : 'bg-background text-muted-foreground border-border hover:border-primary hover:text-primary'}`}
        >
          {stickyHeader ? '📌 Unfreeze' : '📌 Freeze'}
        </button>
      </div>
      <Table wrapperClassName={stickyHeader ? "max-h-[70vh] relative" : undefined}>
        <TableHeader className={stickyHeader ? 'sticky top-0 z-20 bg-muted shadow-[0_1px_0_0_hsl(var(--border))] [&_tr]:bg-muted [&_tr]:hover:bg-muted [&_th]:bg-muted' : 'bg-muted/30'}>
          <TableRow>
            <TableHead className="text-[10px] font-black uppercase">Metric Name</TableHead>
            <TableHead className="text-[10px] font-black uppercase text-center">Current Week</TableHead>
            <TableHead className="text-[10px] font-black uppercase text-center">Previous Week</TableHead>
            <TableHead className="text-[10px] font-black uppercase text-center">Weekly Target Status</TableHead>
            <TableHead className="text-[10px] font-black uppercase text-center text-blue-600">Monthly Target Status</TableHead>
            <TableHead className="text-[10px] font-black uppercase text-center text-amber-600">Best Ever Week</TableHead>
            <TableHead className="text-[10px] font-black uppercase text-center text-amber-600">Best Ever Month</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {metrics.map(m => {
            const current = currentBuilt?.[m.id as keyof typeof currentBuilt] ?? null
            const prev = prevBuilt?.[m.id as keyof typeof prevBuilt] ?? null
            const target = findTarget(clientTargets, m.id, displayWeek, client)
            const monthlyTarget = findTarget(clientMonthlyTargets, m.id, displayWeek.slice(0, 7), client)
            const hs = clientHighScores.find(h => h.metric_id === m.id)
            const bestEver = hs?.lifetime_high ?? null
            const bestEverMonth = hs?.lifetime_high_month ?? null
            const currentNum = current !== null && !isNaN(Number(current)) ? Number(current) : null
            // The high_scores row already includes the displayed week once saved, so
            // "greater than the record" can never be true — a new high is this
            // week BEING the record week.
            const isNewHigh = currentNum !== null && currentNum > 0 && bestEver !== null
              && hs?.achieved_week === displayWeek
              && Math.abs(currentNum - Number(bestEver)) < 0.001
              && !LOWER_IS_BETTER_METRIC_IDS.has(m.id)

            let achNum: number | null = null
            if (target && currentNum !== null) {
              achNum = Math.round((currentNum / Number(target)) * 100)
            }
            const ach = target !== null ? formatMetricValue(target, m.id) : '-'

            const achColor = (n: number | null) => n === null ? ''
              : n >= 100 ? 'text-green-600'
              : n >= 75  ? 'text-yellow-600'
              : n >= 50  ? 'text-orange-500'
              : 'text-red-600'
            const achBg = (n: number | null) => n === null ? ''
              : n >= 100 ? 'bg-green-50'
              : n >= 75  ? 'bg-yellow-50'
              : n >= 50  ? 'bg-orange-50'
              : 'bg-red-50'

            const mtdVal = clientMtdTotals[m.id] ?? null
            let moAchNum: number | null = null
            if (monthlyTarget && mtdVal !== null) {
              moAchNum = Math.round((mtdVal / Number(monthlyTarget)) * 100)
            }
            const moAch = monthlyTarget !== null ? formatMetricValue(monthlyTarget, m.id) : '-'

            return (
              <TableRow key={m.id} className="h-8">
                <TableCell className="py-1 text-xs font-medium">{m.name}</TableCell>
                {m.type === 'textarea' ? (
                  <TableCell colSpan={6} className="py-1 text-left">
                    {current ? (
                      <button
                        className="text-left w-full"
                        onClick={() => {
                          const next = new Set(expandedTextareas)
                          if (next.has(m.id)) next.delete(m.id)
                          else next.add(m.id)
                          setExpandedTextareas(next)
                        }}
                      >
                        <span className="text-[11px] italic text-foreground/70 leading-relaxed">
                          {expandedTextareas.has(m.id)
                            ? String(current)
                            : `"${String(current).slice(0, 80)}${String(current).length > 80 ? '…"' : '"'}`}
                        </span>
                        <span className="ml-1 text-[9px] font-bold uppercase text-muted-foreground">
                          {expandedTextareas.has(m.id) ? '▲ less' : String(current).length > 80 ? '▼ more' : ''}
                        </span>
                      </button>
                    ) : (
                      <span className="text-xs text-muted-foreground">-</span>
                    )}
                  </TableCell>
                ) : (
                  <>
                    <TableCell className="py-1 text-center text-xs font-bold">
                      <span className="inline-flex items-center gap-1 justify-center">
                        {isNewHigh && <span title="New high score!" className="text-yellow-500 text-sm leading-none">★</span>}
                        {m.type === 'percentage' ? formatPct(current as number) : formatDashboardValue(current, m.id)}
                      </span>
                    </TableCell>
                    <TableCell className="py-1 text-center text-xs text-muted-foreground">
                      {m.type === 'percentage' ? formatPct(prev as number) : formatDashboardValue(prev, m.id)}
                    </TableCell>
                    <TableCell
                      className={cn("py-1 text-center text-xs font-black rounded", achColor(achNum), achBg(achNum))}
                      title={target !== null ? `Target: ${formatMetricValue(target, m.id)} | ${fmtDelta(current as any, target as any).text}` : undefined}
                    >
                      {ach}
                    </TableCell>
                    <TableCell
                      className={cn("py-1 text-center text-xs font-black rounded", achColor(moAchNum), achBg(moAchNum))}
                      title={mtdVal !== null && monthlyTarget ? `MTD: ${mtdVal} / ${monthlyTarget}` : undefined}
                    >
                      {moAch}
                    </TableCell>
                    <TableCell
                      className="py-1 text-center text-xs font-bold cursor-help"
                      style={{ color: bestEver !== null ? '#B8860B' : undefined }}
                      title={hs?.achieved_week ? `Achieved: w/c ${new Date(hs.achieved_week).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}` : undefined}
                    >
                      {bestEver !== null ? (m.type === 'percentage' ? formatPct(bestEver as number) : formatDashboardValue(bestEver, m.id)) : '-'}
                    </TableCell>
                    <TableCell
                      className="py-1 text-center text-xs font-bold text-amber-600 cursor-help"
                      title={hs?.achieved_month ? `Achieved: ${new Date(hs.achieved_month + '-01').toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })}` : undefined}
                    >
                      {bestEverMonth !== null ? (m.type === 'percentage' ? formatPct(bestEverMonth as number) : formatDashboardValue(bestEverMonth, m.id)) : '-'}
                    </TableCell>
                  </>
                )}
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </div>
    )
  }

  const WeeklyBreakdown = ({ client, weeks }: { client: any, weeks: any[] }) => {
    const customMetrics = customMetricsByClient[client.id] ?? []
    const clientMetrics = orderMetricsByGroup([...ALL_METRICS, ...customMetrics])
    // Calculate Monthly Totals
    const monthlyTotals: Record<string, number> = {}
    const monthlyCounts: Record<string, number> = {}
    weeks.forEach(week => {
      clientMetrics.forEach(m => {
        // readMetric() doesn't null out boolean-typed fields, and Number(true)/
        // Number(false) pass the isNaN guard below — without this exclusion a
        // checkbox metric gets silently summed into "Monthly Total" as if it
        // were a count (matches the guard aggregateClientRows already uses).
        if (m.type === 'boolean' || m.type === 'textarea') return
        const val = readMetric(week, m.category === 'content' ? 'content_metrics' : 'leadgen_metrics', m.id)
        if (val !== null && !isNaN(Number(val))) {
          monthlyTotals[m.id] = CUMULATIVE_METRIC_IDS.has(m.id) ? Number(val) : (monthlyTotals[m.id] ?? 0) + Number(val)
          monthlyCounts[m.id] = (monthlyCounts[m.id] ?? 0) + 1
        }
      })
    })

    // Recalculate rates for monthly totals — every known rate metric (L05,
    // L12, L14, L17, L18, L21, L26), not just L12/L14, needs its monthly value
    // recomputed from summed raw numerator/denominator fields rather than left
    // as a naive sum of each week's already-computed rate (which the loop
    // above produces for every field it doesn't know is a percentage).
    Object.keys(RATE_DEPENDENCIES).forEach(metricId => {
      const category = clientMetrics.find(m => m.id === metricId)?.category === 'content' ? 'content' : 'leadgen'
      const rate = computeVolumeWeightedRate(weeks, metricId, category)
      if (rate === null) delete monthlyTotals[metricId]
      else monthlyTotals[metricId] = rate
    })
    if (monthlyTotals['C09'] > 0 && monthlyTotals['C10'] !== undefined) monthlyTotals['C26'] = monthlyTotals['C10'] / monthlyTotals['C09']
    else delete monthlyTotals['C26']
    // Any percentage-type metric (standard or custom) not already recomputed
    // via volume-weighting above is a per-week rate — average it across
    // weeks instead of leaving it as the raw sum the loop above produces. A
    // hardcoded id allowlist here (previously just C36/C37) missed the
    // pre-existing C34/C35 (Newsletter Open/Click Rate) entirely and would
    // silently sum any custom percentage metric too.
    clientMetrics.forEach(m => {
      if (m.type === 'percentage' && !RATE_DEPENDENCIES[m.id] && monthlyCounts[m.id] > 0) {
        monthlyTotals[m.id] /= monthlyCounts[m.id]
      }
    })

    return (
      <div className="mt-6 border-t border-border overflow-x-auto w-full">
        <Table className="min-w-[600px] w-full border-collapse table-fixed">
          <TableHeader>
            <TableRow className="bg-muted/50">
              <TableHead className="text-[10px] font-black uppercase w-[200px]">Metric</TableHead>
              {weeks.map(w => (
                <TableHead key={w.week_start} className="text-[10px] font-black uppercase text-center">
                  {w.week_label?.split(' (')[0] || w.week_start}
                </TableHead>
              ))}
              <TableHead className="text-[10px] font-black uppercase text-center bg-gold/20 font-black">Monthly Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {clientMetrics.filter(m => m.type !== 'textarea').map(m => {
              // Delivery & Reporting metrics (EOM Report Sent, etc.) are only collected once,
              // on the last week of the month — the form hides them for every other week, so
              // they'd otherwise show as a false "❌" for weeks they were never meant to cover.
              const isMonthlyOnly = m.group === 'Delivery & Reporting'

              return (
                <TableRow key={m.id} className="h-8 hover:bg-muted/5">
                  <TableCell className="py-1 text-[11px] font-medium border-r">{m.name}</TableCell>
                  {weeks.map((week, idx) => {
                    const built = buildWeekMetrics(week, customMetrics)
                    const rawVal = built?.[m.id as keyof typeof built] ?? null
                    const val = isMonthlyOnly && !isLastWeekOfMonth(week.week_start) ? null : rawVal

                    const prevBuilt = idx > 0 ? buildWeekMetrics(weeks[idx-1], customMetrics) : null
                    const prevVal = prevBuilt?.[m.id as keyof typeof prevBuilt] ?? null

                    let color = 'inherit'
                    if (m.type === 'percentage' && val !== null && prevVal !== null) {
                      color = Number(val) > Number(prevVal) ? '#22C55E' : Number(val) < Number(prevVal) ? '#EF4444' : 'inherit'
                    }

                    return (
                      <TableCell
                        key={week.week_start}
                        className={cn(
                          "py-1 text-center text-[11px] font-bold",
                          (val === 0 || val === '0') && "text-muted-foreground/30"
                        )}
                        style={{ color }}
                      >
                        {m.type === 'percentage' ? formatPct(val as number) : formatDashboardValue(val, m.id)}
                      </TableCell>
                    )
                  })}
                  <TableCell className="py-1 text-center text-[11px] font-black bg-gold/5">
                    {/* Any known rate metric now has its correct volume-weighted value
                        recomputed above — display it, don't hide it like the old
                        hardcoded L12/L14/L17/L18-only list used to for L05/L21/L26. */}
                    {isMonthlyOnly ? '-' : formatDashboardValue(monthlyTotals[m.id], m.id)}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
    )
  }

  const MonthComparisonView = () => {
    const [displayYear, displayMonth] = displayWeek.slice(0, 7).split('-').map(Number)
    const previousMonthDate = new Date(Date.UTC(displayYear, displayMonth - 2, 1))
    const prevMonthStr = previousMonthDate.toISOString().slice(0, 7)
    const previousMonthEnd = new Date(Date.UTC(
      previousMonthDate.getUTCFullYear(),
      previousMonthDate.getUTCMonth() + 1,
      0,
    )).toISOString().slice(0, 10)

    const aggregateClientRows = (rows: any[]) => {
      const totals: Record<string, Record<string, number>> = {}
      const counts: Record<string, Record<string, number>> = {}

      rows.forEach(row => {
        const clientId = row.client_id
        if (!clientId) return
        const customMetrics = customMetricsByClient[clientId] ?? []

        const built = buildWeekMetrics(row, customMetrics)
        if (!built) return
        if (!totals[clientId]) totals[clientId] = {}
        if (!counts[clientId]) counts[clientId] = {}

        ;[...ALL_METRICS, ...customMetrics].forEach(metric => {
          if (metric.type === 'textarea' || metric.type === 'boolean') return
          // Rate/percentage auto-metrics (L12, L14, L17, C26, ...) are recomputed from
          // summed numerators/denominators below, not summed directly. C09 is the one
          // auto metric that's a plain weekly cumulative total, so it's safe (and needed,
          // since C26's recompute below divides by it) to sum week-over-week. Custom
          // metrics are never 'auto', so they always fall through to a plain sum.
          if (metric.type === 'auto' && metric.id !== 'C09') return
          const value = metric.id === 'L22'
            ? (built.L22 ?? mv(row, 'leadgen_metrics', 'L23'))
            : built[metric.id]
          if (value !== null && value !== undefined && !isNaN(Number(value))) {
            totals[clientId][metric.id] = CUMULATIVE_METRIC_IDS.has(metric.id) ? Number(value) : (totals[clientId][metric.id] ?? 0) + Number(value)
            counts[clientId][metric.id] = (counts[clientId][metric.id] ?? 0) + 1
          }
        })
      })

      Object.entries(totals).forEach(([clientId, total]) => {
        total.L05 = calcRateCapped(total.L03, total.L02) || 0
        total.L12 = calcRateCapped(total.L11, total.L10) || 0
        total.L14 = calcRateCapped(total.L13, total.L11) || 0
        total.L17 = calcRateCapped(total.L15, total.L13) || 0
        total.L18 = calcRateCapped(total.L16, total.L13) || 0
        total.L21 = calcRateCapped(total.L20, total.L19) || 0
        total.L26 = calcRateCapped(total.L25, total.L24) || 0
        total.L34 = calcRateCapped(total.L33, total.L32) || 0
        total.L36 = calcRateCapped(total.L35, total.L33) || 0
        total.C26 = total.C09 > 0 && total.C10 !== undefined ? total.C10 / total.C09 : 0
        // Any percentage-type metric (standard or custom) not already
        // recomputed via calcRateCapped above is a per-week rate — average
        // it across weeks instead of leaving it as the raw sum the loop
        // above produces. A hardcoded id allowlist here (previously just
        // C36/C37) missed the pre-existing C34/C35 (Newsletter Open/Click
        // Rate) entirely and would silently sum any custom percentage metric.
        const clientMetrics = [...ALL_METRICS, ...(customMetricsByClient[clientId] ?? [])]
        clientMetrics.forEach(metric => {
          // A slider (the 0-10 Happiness Index) is a per-week score: a month of 8, 7, 9, 8
          // is 8, not 32.
          const averaged = metric.type === 'slider' || (metric.type === 'percentage' && !RATE_DEPENDENCIES[metric.id])
          if (averaged && counts[clientId][metric.id] > 0) {
            total[metric.id] /= counts[clientId][metric.id]
          }
        })
      })

      return totals
    }
    
    const [prevMonthTotals, setPrevMonthTotals] = useState<Record<string, Record<string, number>>>({})
    const [loadingPrev, setLoadingPrev] = useState(true)

    useEffect(() => {
      const fetchPrevMonth = async () => {
        setLoadingPrev(true)
        const { data } = await supabase
          .from('weekly_data')
          .select('client_id, week_start, content_metrics, leadgen_metrics, content_submitted_at, leadgen_submitted_at')
          .gte('week_start', `${prevMonthStr}-01`)
          .lte('week_start', previousMonthEnd)
          // ascending, so a running total (followers/subscribers) ends as the latest week's reading
          .order('week_start', { ascending: true })

        setPrevMonthTotals(aggregateClientRows(data || []))
        setLoadingPrev(false)
      }
      fetchPrevMonth()
    }, [prevMonthStr, previousMonthEnd])

    const currentMonthTotals = aggregateClientRows(monthWeeklyData)

    return (
      <div className="space-y-4 w-full box-border">
        {clients.map(client => {
          const cTotals = currentMonthTotals[client.id] || {}
          const pTotals = prevMonthTotals[client.id] || {}
          const isExpanded = expandedClients.has(client.id)
          const clientScores = highScores.filter(score => score.client_id === client.id)
          const clientMonthlyTargets = monthlyTargets.filter(t => t.client_id === client.id)
          const clientWeeksThisMonth = monthWeeklyData.filter(w => w.client_id === client.id)
          const contentSubmitted = clientWeeksThisMonth.some(w => !!w.content_submitted_at)
          const leadgenSubmitted = clientWeeksThisMonth.some(w => !!w.leadgen_submitted_at)

          const renderMonthlySummaryValue = (metricId: string, value: unknown, percentage = false, gold = false) => {
            const numericValue = value !== null && value !== undefined && !isNaN(Number(value)) ? Number(value) : null
            const score = clientScores.find(item => item.metric_id === metricId)
            const isHighScore = numericValue !== null
              && numericValue > 0
              && score?.lifetime_high_month !== null
              && score?.lifetime_high_month !== undefined
              && Math.abs(numericValue - Number(score.lifetime_high_month)) < 0.001

            const targetNum = findTarget(clientMonthlyTargets, metricId, displayWeek.slice(0, 7))
            const achPct = targetNum !== null && numericValue !== null ? Math.round((numericValue / targetNum) * 100) : null
            const achColor = achPct === null ? ''
              : achPct >= 100 ? 'text-green-600'
              : achPct >= 75 ? 'text-yellow-600'
              : achPct >= 50 ? 'text-orange-500'
              : 'text-red-600'

            return (
              <>
                <p className={cn("text-sm font-black", numericValue === null && "text-muted-foreground")}>
                  <span className={cn("inline-flex items-center justify-center gap-1", targetNum !== null ? achColor : (gold && "text-gold"))}>
                    {percentage
                      ? (numericValue !== null ? formatPct(numericValue) : '-')
                      : formatDashboardValue(value as number | null, metricId)}
                    {isHighScore && <Star className="h-3.5 w-3.5 shrink-0 fill-yellow-400 text-yellow-500" aria-label="Best month ever" />}
                  </span>
                </p>
                {targetNum !== null && (
                  <p className="text-[9px] font-semibold text-muted-foreground leading-tight -mt-0.5">
                    /{formatDashboardValue(targetNum, metricId)}
                  </p>
                )}
              </>
            )
          }

          return (
            <Card key={client.id} className={cn("border shadow-sm overflow-clip transition-all", isExpanded ? "ring-2 ring-gold/20" : "")}>
              {/* Collapsed Row */}
              <div
                className={clientRowClass(client.id, isExpanded)}
                onClick={() => toggleClient(client.id)}
              >
                <div className="flex items-center gap-4 basis-full min-w-0">
                  <div className="w-10 h-10 shrink-0 rounded bg-gold/10 flex items-center justify-center font-black text-gold">
                    {client.name.substring(0, 2).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="font-black text-base break-words">{client.name}</h3>
                    <p className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider truncate">{client.company}</p>
                    {(() => {
                      const startingFollowers = getStartingFollowers(client)
                      return startingFollowers !== null ? (
                        <p className="text-[10px] font-semibold text-muted-foreground mt-0.5">
                          Starting Followers: <span className="font-bold text-foreground/80">{startingFollowers.toLocaleString('en-IN')}</span>
                        </p>
                      ) : null
                    })()}
                    {renderClientAhaSummary(client.id, clientMonthlyTargets, cTotals)}
                  </div>
                  {renderFreezeButton(client.id)}
                </div>
                <div className="flex items-center gap-6 shrink-0 w-full justify-end">
                  {isServiceEnabled(client.id, 'content') && <div className="text-center w-16 shrink-0">
                    <p className="text-[9px] font-black uppercase text-muted-foreground mb-1">LI Drafting</p>
                    {renderMonthlySummaryValue('C03', cTotals.C03)}
                  </div>}
                  {isServiceEnabled(client.id, 'content') && <div className="text-center w-12 shrink-0">
                    <p className="text-[9px] font-black uppercase text-muted-foreground mb-1">Posts</p>
                    {renderMonthlySummaryValue('C09', cTotals.C09)}
                  </div>}
                  {isServiceEnabled(client.id, 'content') && <div className="text-center w-14 shrink-0">
                    <p className="text-[9px] font-black uppercase text-muted-foreground mb-1">Impr.</p>
                    {renderMonthlySummaryValue('C10', cTotals.C10)}
                  </div>}
                  {isServiceEnabled(client.id, 'content') && <div className="text-center w-14 shrink-0">
                    <p className="text-[9px] font-black uppercase text-muted-foreground mb-1">Avg/Post</p>
                    {renderMonthlySummaryValue('C26', cTotals.C26)}
                  </div>}
                  {isServiceEnabled(client.id, 'leadgen') && <div className="text-center w-14 shrink-0">
                    <p className="text-[9px] font-black uppercase text-muted-foreground mb-1">Conn Req</p>
                    {renderMonthlySummaryValue('L10', cTotals.L10)}
                  </div>}
                  {isServiceEnabled(client.id, 'leadgen') && <div className="text-center w-14 shrink-0">
                    <p className="text-[9px] font-black uppercase text-muted-foreground mb-1">Acc Rate</p>
                    {renderMonthlySummaryValue('L12', cTotals.L12, true)}
                  </div>}
                  {isServiceEnabled(client.id, 'leadgen') && <div className="text-center w-14 shrink-0">
                    <p className="text-[9px] font-black uppercase text-muted-foreground mb-1">Reply Rate</p>
                    {renderMonthlySummaryValue('L14', cTotals.L14, true)}
                  </div>}
                  {isServiceEnabled(client.id, 'leadgen') && <div className="text-center w-14 shrink-0">
                    <p className="text-[9px] font-black uppercase text-muted-foreground mb-1">Hot Leads</p>
                    {renderMonthlySummaryValue('L22', cTotals.L22)}
                  </div>}
                  {isServiceEnabled(client.id, 'leadgen') && <div className="text-center w-12 shrink-0">
                    <p className="text-[9px] font-black uppercase text-muted-foreground mb-1">Booked</p>
                    {renderMonthlySummaryValue('L24', cTotals.L24, false, true)}
                  </div>}
                  <div className="text-center w-14 shrink-0">
                    <p className="text-[9px] font-black uppercase text-muted-foreground mb-1">Status</p>
                    <div className="flex justify-center gap-1 mt-1">
                      {isServiceEnabled(client.id, 'content') && <div className={cn("w-2 h-2 rounded-full", contentSubmitted ? "bg-status-on" : "bg-muted")} title="Content Data This Month" />}
                      {isServiceEnabled(client.id, 'leadgen') && <div className={cn("w-2 h-2 rounded-full", leadgenSubmitted ? "bg-status-on" : "bg-muted")} title="Lead Gen Data This Month" />}
                    </div>
                  </div>
                  <div className="shrink-0">
                    {isExpanded ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                  </div>
                </div>
              </div>

              {/* Expanded: full metric-by-metric Previous vs Current month comparison */}
              {isExpanded && (
                <div className="border-t bg-muted/10">
                  <div className="px-4 pt-3 pb-1">
                    <h4 className="text-xs font-black uppercase tracking-widest flex items-center gap-2">
                      <Activity className="w-4 h-4 text-gold" /> Full Monthly Comparison
                    </h4>
                  </div>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-[10px] font-black uppercase">Metric</TableHead>
                        <TableHead className="text-[10px] font-black uppercase text-center">Previous Month</TableHead>
                        <TableHead className="text-[10px] font-black uppercase text-center bg-gold/5">Current Month</TableHead>
                        <TableHead className="text-[10px] font-black uppercase text-center">Change</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {orderMetricsByGroup([...ALL_METRICS, ...(customMetricsByClient[client.id] ?? [])]).filter(m => m.type !== 'textarea' && m.type !== 'boolean').map(m => (
                        <TableRow key={m.id} className="h-8">
                          <TableCell className="py-1 text-[11px] font-medium">{m.name}</TableCell>
                          <TableCell className="py-1 text-center text-[11px] text-muted-foreground">
                            {m.type === 'percentage' ? formatPct(pTotals[m.id]) : gFmt(pTotals[m.id])}
                          </TableCell>
                          <TableCell className="py-1 text-center text-[11px] font-black bg-gold/5">
                            {m.type === 'percentage' ? formatPct(cTotals[m.id]) : gFmt(cTotals[m.id])}
                          </TableCell>
                          <TableCell className="py-1 text-center text-[11px] font-bold">
                            {m.type === 'percentage' ? (
                              <span style={{ color: fmtPctDelta(cTotals[m.id], 100, pTotals[m.id], 100).color }}>
                                {fmtPctDelta(cTotals[m.id], 100, pTotals[m.id], 100).text}
                              </span>
                            ) : (
                              <Delta current={cTotals[m.id]} previous={pTotals[m.id]} />
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </Card>
          )
        })}
      </div>
    )
  }

  // Aggregate rows for monthly view: sum all numeric metric values across
  // weeks — except a percentage-type metric (e.g. TJ's Delivery Rate, MM's
  // Google Ads CTR/Bounce Rate), which is a per-week rate and must be
  // averaged across the contributing weeks instead, or a month's MTD value
  // reads as an impossible 300%+. `metrics` is optional so existing callers
  // that don't pass one keep their previous (sum-only) behavior.
  const aggregateChannelRows = (rows: any[], channel: string, metrics: any[] = []) => {
    const out: Record<string, number> = {}
    const counts: Record<string, number> = {}
    // Percentages and per-week-average numbers (cost per lead, session
    // length) average across weeks instead of summing.
    const percentageIds = new Set([
      ...metrics.filter(m => m.type === 'percentage').map(m => m.id),
      ...AVERAGED_NUMBER_IDS,
    ])
    // A boolean field's Number(true)/Number(false) both pass the isNaN guard
    // below and would get silently summed as if it were a count — the same
    // guard already applied to boolean client metrics elsewhere.
    const booleanIds = new Set(metrics.filter(m => m.type === 'boolean').map(m => m.id))
    // Ascending by week so a running total (followers, subscribers) ends up
    // as the LATEST week's reading rather than a sum of every week's.
    const orderedRows = [...rows].sort((a, b) => String(a.week_start).localeCompare(String(b.week_start)))
    for (const row of orderedRows) {
      const ch = row[channel]
      if (!ch) continue
      for (const [k, v] of Object.entries(ch)) {
        if (booleanIds.has(k)) continue
        const n = typeof v === 'object' && v !== null && 'value' in (v as any)
          ? Number((v as any).value)
          : Number(v)
        if (!isNaN(n)) {
          out[k] = CUMULATIVE_METRIC_IDS.has(k) ? n : (out[k] ?? 0) + n
          counts[k] = (counts[k] ?? 0) + 1
        }
      }
    }
    percentageIds.forEach(id => {
      if (counts[id] > 0) out[id] /= counts[id]
    })
    return out
  }

  const aggregateSalesSection = (rows: any[], section: string) => {
    const out: Record<string, number> = {}
    for (const row of rows) {
      const sec = row[section]
      if (!sec) continue
      for (const [k, v] of Object.entries(sec)) {
        const n = typeof v === 'object' && v !== null && 'value' in (v as any)
          ? Number((v as any).value)
          : Number(v)
        if (!isNaN(n)) out[k] = (out[k] ?? 0) + n
      }
      // Weeks saved before SO40/SO49 were persisted have the raw inputs but no
      // stored total — derive them per week so the month's totals (and the rate
      // denominators recomputed below) don't undercount.
      if (section === 'meeting_tracker') {
        const num = (id: string) => { const v = Number((sec as any)[id]); return isNaN(v) ? 0 : v }
        const has = (id: string) => (sec as any)[id] !== undefined && (sec as any)[id] !== null && (sec as any)[id] !== ''
        if (!has('SO40') && COMPANY_TOTAL_SOURCE_IDS.some(has)) {
          out.SO40 = (out.SO40 ?? 0) + COMPANY_TOTAL_SOURCE_IDS.reduce((sum, id) => sum + num(id), 0)
        }
        if (!has('SO49') && (has('SO46') || has('SO48'))) out.SO49 = (out.SO49 ?? 0) + num('SO46') * num('SO48')
      }
      // Same for the Enwil / Tejas trackers: derive the total and revenue for a week that has
      // the raw inputs but no stored derived value.
      const tracker = MEETING_TRACKERS.find(t => t.key === section)
      if (tracker) {
        const num = (id: string) => { const v = Number((sec as any)[id]); return isNaN(v) ? 0 : v }
        const has = (id: string) => (sec as any)[id] !== undefined && (sec as any)[id] !== null && (sec as any)[id] !== ''
        if (!has(tracker.totalId) && tracker.sources.some(s => has(s.id))) {
          out[tracker.totalId] = (out[tracker.totalId] ?? 0) + tracker.sources.reduce((sum, s) => sum + num(s.id), 0)
        }
        if (!has(tracker.revenueId) && (has(tracker.conversionsId) || has(tracker.avgDealId))) {
          out[tracker.revenueId] = (out[tracker.revenueId] ?? 0) + num(tracker.conversionsId) * num(tracker.avgDealId)
        }
      }
    }
    // Weekly rate fields (acceptance/reply/completion/conversion %) were being
    // summed above like counts — recompute them from the summed raw fields.
    return applySalesRates(out)
  }

  // These sections render under a "(Month to Date)" title in Monthly View —
  // scope them to weeks up to and including the selected week, the same way
  // clientMtdRows does for client metrics below. Without this, they silently
  // included every week through the true end of the month regardless of
  // which week was selected, disagreeing with the client-metrics MTD total
  // shown elsewhere on the same screen.
  const mtdTjRows = monthTjRows.filter(r => r.week_start <= displayWeek)
  const mtdSalesRows = monthSalesRows.filter(r => r.week_start <= displayWeek)

  // TJ's own targets are stored in the same `targets` table as per-client
  // ones, just with client_id NULL — the unfiltered fetch above already
  // includes them, so no separate query is needed here.
  const tjTargets = targets.filter(t => t.client_id === null)
  const tjMonthlyTargets = monthlyTargets.filter(t => t.client_id === null)

  const monthTjAgg = {
    instagram: aggregateChannelRows(mtdTjRows, 'instagram', effectiveTjMetrics.instagram),
    youtube: aggregateChannelRows(mtdTjRows, 'youtube', effectiveTjMetrics.youtube),
    tiktok: aggregateChannelRows(mtdTjRows, 'tiktok', TJ_TIKTOK_METRICS),
    newsletter: aggregateChannelRows(mtdTjRows, 'email_newsletter', effectiveTjMetrics.newsletter),
    video_pipeline: aggregateChannelRows(mtdTjRows, 'video_pipeline', effectiveTjMetrics.video),
    aha_moments: aggregateChannelRows(mtdTjRows, 'aha_moments', TJ_AHA_METRICS),
  }

  const monthSalesAgg = {
    tj_outreach: aggregateSalesSection(mtdSalesRows, 'tj_outreach'),
    jahnvi_outreach: aggregateSalesSection(mtdSalesRows, 'jahnvi_outreach'),
    shirin_outreach: aggregateSalesSection(mtdSalesRows, 'shirin_outreach'),
    cold_email: aggregateSalesSection(mtdSalesRows, 'cold_email'),
    enwil_meetings: aggregateSalesSection(mtdSalesRows, 'enwil_meetings'),
    tejas_meetings: aggregateSalesSection(mtdSalesRows, 'tejas_meetings'),
    meeting_tracker: aggregateSalesSection(mtdSalesRows, 'meeting_tracker'),
    aha_moments: aggregateSalesSection(mtdSalesRows, 'aha_moments'),
  }

  // The split-vs-legacy impressions decision (withLinkedInImpressionTotals,
  // below) has to be made PER WEEK, not once for the whole month's already-
  // summed fields — a month mixing one legacy-only week (raw MML02 only) with
  // one split-tracked week (MML10/MML11) would otherwise silently discard the
  // legacy week's impressions entirely, since "the month has some split data"
  // would make the aggregate-level decision ignore the summed MML02 in favor
  // of the (incomplete) summed MML10+MML11.
  const aggregateMmLinkedInRows = (rows: any[]) => {
    const out: Record<string, number> = {}
    let posts = 0
    // Ascending by week so a running total (MML06 Total Followers) ends as the latest reading.
    const orderedRows = [...rows].sort((a, b) => String(a.week_start).localeCompare(String(b.week_start)))
    for (const row of orderedRows) {
      const ch = row['linkedin']
      if (!ch) continue
      for (const [k, v] of Object.entries(ch)) {
        if (k === 'MML02' || k === 'MML10' || k === 'MML11' || k === 'MML12') continue
        const n = typeof v === 'object' && v !== null && 'value' in (v as any) ? Number((v as any).value) : Number(v)
        if (!isNaN(n)) out[k] = CUMULATIVE_METRIC_IDS.has(k) ? n : (out[k] ?? 0) + n
      }
      const inNetwork = tjVal(ch, 'MML10')
      const outOfNetwork = tjVal(ch, 'MML11')
      const directTotal = tjVal(ch, 'MML02')
      const hasSplit = (inNetwork ?? 0) > 0 || (outOfNetwork ?? 0) > 0 || ((inNetwork !== null || outOfNetwork !== null) && directTotal === null)
      const weekTotal = hasSplit ? (inNetwork ?? 0) + (outOfNetwork ?? 0) : (directTotal ?? 0)
      out.MML02 = (out.MML02 ?? 0) + weekTotal
      if (inNetwork !== null) out.MML10 = (out.MML10 ?? 0) + inNetwork
      if (outOfNetwork !== null) out.MML11 = (out.MML11 ?? 0) + outOfNetwork
    }
    posts = out.MML01 ?? 0
    out.MML12 = posts > 0 ? Math.round((out.MML02 / posts) * 100) / 100 : 0
    return out
  }

  const mtdMmRows = monthMmRows.filter(r => r.week_start <= displayWeek)

  const monthMmAgg = {
    linkedin: aggregateMmLinkedInRows(mtdMmRows),
    instagram: aggregateChannelRows(mtdMmRows, 'instagram', MM_INSTAGRAM_METRICS),
    website: aggregateChannelRows(mtdMmRows, 'website', [...MM_WEBSITE_METRICS, ...MM_SEO_METRICS]),
    quora: aggregateChannelRows(mtdMmRows, 'quora', MM_OTHER_METRICS),
    reddit: aggregateChannelRows(mtdMmRows, 'reddit', MM_OTHER_METRICS),
    ads: aggregateChannelRows(mtdMmRows, 'ads', MM_ADS_METRICS),
    video_pipeline: aggregateChannelRows(mtdMmRows, 'video_pipeline', MM_VIDEO_METRICS),
    aha_moments: aggregateChannelRows(mtdMmRows, 'aha_moments', MM_AHA_METRICS),
  }

  // Free-text notes shown under a metric's name (e.g. the city names for
  // "City Pages on Page 1"). Only metrics with a noteLabel are surfaced.
  // Weekly view: that week's note. Monthly view: the latest non-empty note
  // among the month-to-date weeks.
  const mmMetricNotes = (channel: string, metrics: any[]): Record<string, string> => {
    const out: Record<string, string> = {}
    const ids = metrics.filter(m => m.noteLabel).map(m => m.id)
    if (ids.length === 0) return out
    const noteOf = (rec: any, id: string) => {
      const v = rec?.[id]
      return v && typeof v === 'object' && typeof v.note === 'string' ? v.note.trim() : ''
    }
    const rows = isMonthlyView
      ? [...mtdMmRows].sort((a, b) => String(b.week_start).localeCompare(String(a.week_start)))
      : (mmData ? [mmData] : [])
    for (const id of ids) {
      for (const row of rows) {
        const n = noteOf((row as any)?.[channel], id)
        if (n) { out[id] = n; break }
      }
    }
    return out
  }

  const withLinkedInImpressionTotals = (data: any) => {
    if (!data) return data
    const inNetwork = tjVal(data, 'MML10')
    const outOfNetwork = tjVal(data, 'MML11')
    const directTotal = tjVal(data, 'MML02')
    const hasSplit = (inNetwork ?? 0) > 0 || (outOfNetwork ?? 0) > 0 || ((inNetwork !== null || outOfNetwork !== null) && directTotal === null)
    const total = hasSplit ? (inNetwork ?? 0) + (outOfNetwork ?? 0) : directTotal
    const posts = tjVal(data, 'MML01')
    const average = posts && posts > 0 && total !== null ? Math.round((total / posts) * 100) / 100 : null
    return { ...data, MML02: total, MML12: average }
  }

  // Same "this month so far vs monthly target" progress card used for
  // client Content/Lead Gen metrics, generalized to any metric with
  // hasTarget rather than a hardcoded id list (TJ's channels don't share a
  // fixed curated set the way clients' C01/C03/C09/L10 do).
  const TJGoalCards = ({ metrics, tjMonthlyTargets, tjMtdTotals, skipColdEmailDefault }: { metrics: any[], tjMonthlyTargets: any[], tjMtdTotals: Record<string, number>, skipColdEmailDefault?: boolean }) => {
    const rows = metrics
      .filter(m => m.hasTarget)
      .map(m => {
        const target = findTarget(tjMonthlyTargets, m.id, displayWeek.slice(0, 7), undefined, { skipColdEmailDefault })
        const targetNum = target !== null ? Number(target) : null
        const mtdVal = tjMtdTotals[m.id] ?? null
        const remaining = targetNum !== null && mtdVal !== null ? Math.max(targetNum - mtdVal, 0) : null
        const pct = targetNum !== null && mtdVal !== null
          ? (targetNum > 0 ? Math.min(Math.round((mtdVal / targetNum) * 100), 100) : 100)
          : null
        return { m, mtdVal, targetNum, remaining, pct }
      })
      .filter(r => r.targetNum !== null)

    if (rows.length === 0) return null

    return (
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
        {rows.map(({ m, mtdVal, targetNum, remaining, pct }) => {
          const unit = m.unit ?? (m.type === 'percentage' ? '%' : undefined)
          return (
            <div key={m.id} className="rounded-lg border p-3 bg-muted/20">
              <p className="text-[10px] font-black uppercase tracking-wide text-muted-foreground mb-1.5">{m.name}</p>
              <div className="flex items-baseline gap-1 mb-1.5">
                <span className="text-lg font-black">{gFmt(mtdVal, { unit })}</span>
                <span className="text-xs text-muted-foreground">/ {gFmt(targetNum, { unit })} this month</span>
              </div>
              <div className="h-1.5 rounded-full bg-muted overflow-hidden mb-1.5">
                <div
                  className={cn(
                    "h-full rounded-full",
                    mtdVal === null ? "bg-muted-foreground/30"
                      : (pct ?? 0) >= 100 ? "bg-green-500"
                      : (pct ?? 0) >= 50 ? "bg-amber-500"
                      : "bg-red-500"
                  )}
                  style={{ width: `${mtdVal === null ? 0 : (pct ?? 0)}%` }}
                />
              </div>
              <p className="text-[11px] font-semibold">
                {mtdVal === null
                  ? <span className="text-muted-foreground">No data yet this month</span>
                  : remaining !== null && remaining > 0
                    ? <span className="text-orange-600">{gFmt(remaining, { unit })} more needed this month</span>
                    : <span className="text-green-600">Target hit this month ✓</span>}
              </p>
            </div>
          )
        })}
      </div>
    )
  }

  // Same columns/ACH%-coloring/Freeze behavior as the per-client MetricTable,
  // adapted for TJ's differently-shaped data (tj_weekly_data channels, not
  // weekly_data content/leadgen; tjVal not buildWeekMetrics; tjLifetimeHighs
  // for both Best Ever Week and Best Ever Month instead of a high_scores row).
  const CompanyMetricTable = ({
    metrics,
    currentData,
    prevData,
    tjTargets,
    tjMonthlyTargets,
    tjMtdTotals,
    highs,
    targetSource,
    tableId,
    notes,
    skipColdEmailDefault,
  }: {
    tableId: string
    notes?: Record<string, string>
    skipColdEmailDefault?: boolean
    metrics: any[]
    currentData: any
    prevData: any
    tjTargets: any[]
    tjMonthlyTargets: any[]
    tjMtdTotals: Record<string, number>
    highs: Record<string, { value: number; week: string; monthValue: number | null; month: string | null }>
    // MM Company Content keeps its weekly target inline in each field's
    // {value, target} object instead of the targets table — when given, the
    // weekly target is read from here rather than via findTarget().
    targetSource?: any
  }) => {
    const stickyHeader = frozenTables.has(tableId)
    return (
      <div>
        <div className="flex items-center gap-3 px-1 py-1.5 text-[10px] font-semibold text-muted-foreground border-b mb-1">
          <span className="uppercase tracking-wide">Ach% key:</span>
          <span className="flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-sm bg-green-100 border border-green-400"></span><span className="text-green-700">≥100% On target</span></span>
          <span className="flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-sm bg-yellow-100 border border-yellow-400"></span><span className="text-yellow-700">75–99% Close</span></span>
          <span className="flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-sm bg-orange-100 border border-orange-400"></span><span className="text-orange-600">50–74% Below</span></span>
          <span className="flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-sm bg-red-100 border border-red-400"></span><span className="text-red-600">&lt;50% Off track</span></span>
          <span className="flex items-center gap-1 ml-2"><span className="text-yellow-500">★</span><span>New high</span></span>
          <span className="flex items-center gap-1"><span style={{ color: '#B8860B' }} className="font-bold">■</span><span style={{ color: '#B8860B' }}>Best ever</span></span>
          <button
            onClick={() => toggleFrozen(tableId)}
            className={`ml-auto flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold border transition-colors ${stickyHeader ? 'bg-primary text-primary-foreground border-primary' : 'bg-background text-muted-foreground border-border hover:border-primary hover:text-primary'}`}
          >
            {stickyHeader ? '📌 Unfreeze' : '📌 Freeze'}
          </button>
        </div>
        <Table wrapperClassName={stickyHeader ? "max-h-[70vh] relative" : undefined}>
          <TableHeader className={stickyHeader ? 'sticky top-0 z-20 bg-muted shadow-[0_1px_0_0_hsl(var(--border))] [&_tr]:bg-muted [&_tr]:hover:bg-muted [&_th]:bg-muted' : 'bg-muted/30'}>
            <TableRow>
              <TableHead className="text-[10px] font-black uppercase">Metric Name</TableHead>
              <TableHead className="text-[10px] font-black uppercase text-center">Current Week</TableHead>
              <TableHead className="text-[10px] font-black uppercase text-center">Previous Week</TableHead>
              <TableHead className="text-[10px] font-black uppercase text-center">Weekly Target Status</TableHead>
              <TableHead className="text-[10px] font-black uppercase text-center text-blue-600">Monthly Target Status</TableHead>
              <TableHead className="text-[10px] font-black uppercase text-center text-amber-600">Best Ever Week</TableHead>
              <TableHead className="text-[10px] font-black uppercase text-center text-amber-600">Best Ever Month</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {metrics.map(m => {
              const unit = m.unit ?? (m.type === 'percentage' ? '%' : undefined)
              const current = tjVal(currentData, m.id)
              const prev = tjVal(prevData, m.id)
              const sharedTarget = findTarget(tjTargets, m.id, displayWeek, undefined, { skipColdEmailDefault })
              const inlineRaw = targetSource?.[m.id]?.target ?? (m.id === 'TJT01' ? targetSource?.TJT02?.value : undefined)
              const inlineTarget = targetSource !== undefined && inlineRaw !== undefined && inlineRaw !== null && inlineRaw !== ''
                ? Number(inlineRaw)
                : NaN
              // In Monthly View `current` is a month-to-date total, so comparing it to a
              // WEEKLY target (e.g. ~4x too high) is wrong — leave the weekly column blank.
              const target = isMonthlyView ? null : (
                !isNaN(inlineTarget) && inlineTarget > 0 ? inlineTarget : sharedTarget
              )
              const monthlyTarget = findTarget(tjMonthlyTargets, m.id, displayWeek.slice(0, 7), undefined, { skipColdEmailDefault })
              const hs = highs[m.id]
              const bestEver = hs?.value ?? null
              const bestEverMonth = hs?.monthValue ?? null
              // highs already include the displayed week, so "> record" is never true;
              // a new high is this week being the record week. In Monthly View
              // `current` is a month-to-date total, which is not comparable to a
              // single-week record, so no star there.
              const isNewHigh = !isMonthlyView && current !== null && current > 0 && bestEver !== null
                && hs?.week === displayWeek
                && !LOWER_IS_BETTER_METRIC_IDS.has(m.id)

              let achNum: number | null = null
              if (target && current !== null) achNum = Math.round((current / Number(target)) * 100)
              const ach = target !== null ? gFmt(target, { unit }) : '-'

              const achColor = (n: number | null) => n === null ? ''
                : n >= 100 ? 'text-green-600'
                : n >= 75  ? 'text-yellow-600'
                : n >= 50  ? 'text-orange-500'
                : 'text-red-600'
              const achBg = (n: number | null) => n === null ? ''
                : n >= 100 ? 'bg-green-50'
                : n >= 75  ? 'bg-yellow-50'
                : n >= 50  ? 'bg-orange-50'
                : 'bg-red-50'

              const mtdVal = tjMtdTotals[m.id] ?? null
              let moAchNum: number | null = null
              if (monthlyTarget && mtdVal !== null) moAchNum = Math.round((mtdVal / Number(monthlyTarget)) * 100)
              const moAch = monthlyTarget !== null ? gFmt(monthlyTarget, { unit }) : '-'

              if (m.type === 'boolean') {
                // tjVal coerces a stored true/false to 1/0; a pass/fail field
                // has no target, delta or best-ever, so the other columns stay blank.
                const passFail = (v: number | null) => v === 1 ? 'Pass' : v === 0 ? 'Fail' : '-'
                return (
                  <TableRow key={m.id} className="h-8">
                    <TableCell className="py-1 text-xs font-medium">{m.name}</TableCell>
                    <TableCell className={cn("py-1 text-center text-xs font-bold", current === 1 ? "text-green-600" : current === 0 ? "text-red-600" : "")}>{passFail(current)}</TableCell>
                    <TableCell className="py-1 text-center text-xs text-muted-foreground">{passFail(prev)}</TableCell>
                    <TableCell className="py-1 text-center text-xs text-muted-foreground">-</TableCell>
                    <TableCell className="py-1 text-center text-xs text-muted-foreground">-</TableCell>
                    <TableCell className="py-1 text-center text-xs text-muted-foreground">-</TableCell>
                    <TableCell className="py-1 text-center text-xs text-muted-foreground">-</TableCell>
                  </TableRow>
                )
              }
              return (
                <TableRow key={m.id} className="h-8">
                  <TableCell className="py-1 text-xs font-medium">
                    {m.name}
                    {m.noteLabel && notes?.[m.id] && (
                      <div className="mt-0.5 text-[10px] font-normal text-muted-foreground whitespace-pre-wrap">
                        <span className="font-semibold">{m.noteLabel}:</span> {notes[m.id]}
                      </div>
                    )}
                  </TableCell>
                  {m.type === 'textarea' ? (
                    <TableCell colSpan={6} className="py-1 text-left">
                      <span className="text-xs text-muted-foreground">{current ? String(current) : '-'}</span>
                    </TableCell>
                  ) : (
                    <>
                      <TableCell className="py-1 text-center text-xs font-bold">
                        <span className="inline-flex items-center gap-1 justify-center">
                          {isNewHigh && <span title="New high score!" className="text-yellow-500 text-sm leading-none">★</span>}
                          {gFmt(current, { unit })}
                        </span>
                      </TableCell>
                      <TableCell className="py-1 text-center text-xs text-muted-foreground">
                        {gFmt(prev, { unit })}
                      </TableCell>
                      <TableCell
                        className={cn("py-1 text-center text-xs font-black rounded", achColor(achNum), achBg(achNum))}
                        title={target !== null ? `Target: ${gFmt(target, { unit })}` : undefined}
                      >
                        {ach}
                      </TableCell>
                      <TableCell
                        className={cn("py-1 text-center text-xs font-black rounded", achColor(moAchNum), achBg(moAchNum))}
                        title={mtdVal !== null && monthlyTarget ? `MTD: ${gFmt(mtdVal, { unit })} / ${gFmt(monthlyTarget, { unit })}` : undefined}
                      >
                        {moAch}
                      </TableCell>
                      <TableCell
                        className="py-1 text-center text-xs font-bold cursor-help"
                        style={{ color: bestEver !== null ? '#B8860B' : undefined }}
                        title={hs?.week ? `Achieved: w/c ${formatWeekDate(hs.week)}` : undefined}
                      >
                        {bestEver !== null ? gFmt(bestEver, { unit }) : '-'}
                      </TableCell>
                      <TableCell
                        className="py-1 text-center text-xs font-bold text-amber-600 cursor-help"
                        title={hs?.month ? `Achieved: ${new Date(hs.month + '-01').toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })}` : undefined}
                      >
                        {bestEverMonth !== null ? gFmt(bestEverMonth, { unit }) : '-'}
                      </TableCell>
                    </>
                  )}
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
    )
  }

  const loadAllDashboardData = async (weekStart: string) => {
    const requestId = ++dashboardRequestRef.current
    setLoading(true)
    try {
      const prevDate = new Date(weekStart)
      prevDate.setDate(prevDate.getDate() - 7)
      const prevWeekStart = prevDate.toISOString().split('T')[0]

      // The last calendar day of weekStart's month — NOT always the 31st
      // (April/June/September/November have 30, February has 28/29).
      // A literal "-31" here made every monthly-view fetch for a 30-day
      // month throw "date/time field value out of range" from Postgres.
      // Built in UTC (not a local-midnight Date + toISOString(), which is
      // off by one day for any UTC+ viewer — e.g. IST — whenever the true
      // last day of the month is itself a Monday week_start, silently
      // dropping that week from every monthly-view total).
      const [monthYear, monthNum] = weekStart.slice(0, 7).split('-').map(Number)
      const monthEnd = new Date(Date.UTC(monthYear, monthNum, 0)).toISOString().split('T')[0]

      const dashboardResults = await Promise.all([
        supabase.from('clients').select('*, content_manager:profiles!content_manager_id(full_name), leadgen_manager:profiles!leadgen_manager_id(full_name)').eq('status', 'active').order('name'),
        supabase.from('client_alerts').select('*, clients(name, company)').eq('is_resolved', false).order('created_at', { ascending: false }),
        supabase.from('weekly_data').select('*').eq('week_start', weekStart),
        supabase.from('weekly_data').select('*').eq('week_start', prevWeekStart),
        supabase.from('tj_weekly_data').select('*').eq('week_start', weekStart).maybeSingle(),
        supabase.from('tj_weekly_data').select('*').eq('week_start', prevWeekStart).maybeSingle(),
        supabase.from('sales_weekly_data').select('*').eq('week_start', weekStart).maybeSingle(),
        supabase.from('sales_weekly_data').select('*').eq('week_start', prevWeekStart).maybeSingle(),
        supabase.from('mm_weekly_data').select('*').eq('week_start', weekStart).maybeSingle(),
        supabase.from('mm_weekly_data').select('*').eq('week_start', prevWeekStart).maybeSingle(),
        supabase.from('profiles').select('*'),
        supabase.from('actionables').select('*').in('status', ['todo', 'open', 'in_progress', 'carried_forward']),
        // Fetch every past-and-current period, not just an exact match on the displayed
        // week/month — targets aren't re-entered every period, so callers fall back to the
        // most recently set target for a metric via findTarget() when the current one is missing.
        pagedSelect((a, b) => supabase.from('targets').select('*').lte('period', weekStart).eq('target_type', 'weekly').order('id').range(a, b)),
        pagedSelect((a, b) => supabase.from('targets').select('*').lte('period', weekStart.slice(0, 7)).eq('target_type', 'monthly').order('id').range(a, b)),
        fetchAllHighScores().then(data => ({ data, error: null })),
        supabase.from('weekly_data').select('week_start, week_label, content_metrics, leadgen_metrics, client_id, content_submitted_at, leadgen_submitted_at')
          .gte('week_start', weekStart.slice(0, 7) + '-01')
          .lte('week_start', monthEnd)
          .order('week_start', { ascending: true }),
        supabase.from('myntmore_processes').select('*').eq('status', 'active').order('priority', { ascending: true }).order('created_at', { ascending: true }),
        supabase.from('process_weekly_updates').select('*, profiles(full_name)').eq('week_start', weekStart),
        supabase.from('tj_weekly_data').select('*').gte('week_start', weekStart.slice(0, 7) + '-01').lte('week_start', monthEnd),
        supabase.from('sales_weekly_data').select('*').gte('week_start', weekStart.slice(0, 7) + '-01').lte('week_start', monthEnd),
        supabase.from('mm_weekly_data').select('*').gte('week_start', weekStart.slice(0, 7) + '-01').lte('week_start', monthEnd),
        supabase.from('client_settings').select('client_id, active_content_metrics, active_leadgen_metrics, content_enabled, leadgen_enabled'),
        supabase.from('custom_metrics').select('*').eq('archived', false).order('sort_order', { ascending: true }),
      ])
      const dashboardError = dashboardResults.find(result => result.error)?.error
      if (dashboardError) throw dashboardError

      const [
        { data: clientsData },
        { data: alertsData },
        { data: weeklyDataRes },
        { data: prevWeeklyDataRes },
        { data: tjDataRes },
        { data: tjPrevRes },
        { data: salesDataRes },
        { data: salesPrevRes },
        { data: mmDataRes },
        { data: prevMmDataRes },
        { data: profilesData },
        { data: actionablesData },
        { data: targetsData },
        { data: monthlyTargetsData },
        { data: highScoresData },
        { data: monthWeeksRes },
        { data: pData },
        { data: pUpdates },
        { data: monthTjRes },
        { data: monthSalesRes },
        { data: monthMmRes },
        { data: clientSettingsRes },
        { data: customMetricsRes },
      ] = dashboardResults

      if (requestId !== dashboardRequestRef.current) return

      const activeClientsList = sortByClientType(sortAlphabetically(clientsData || [], client => client.name))
      const activeClientIds = new Set(activeClientsList.map((c: any) => c.id))
      setClients(activeClientsList)
      setAlerts((alertsData || []).filter((a: any) => !a.client_id || activeClientIds.has(a.client_id)))
      setWeeklyData(weeklyDataRes || [])
      setPrevWeeklyData(prevWeeklyDataRes || [])
      setMonthWeeklyData(monthWeeksRes || [])
      setTjData(tjDataRes)
      setTjPrev(tjPrevRes)
      setSalesData(salesDataRes)
      setSalesPrev(salesPrevRes)
      setMmData(mmDataRes)
      setPrevMmData(prevMmDataRes)
      setProfiles(sortAlphabetically(profilesData || [], profile => profile.full_name))
      setActionables((actionablesData || []).filter((a: any) => !a.client_id || activeClientIds.has(a.client_id)))
      setTargets(targetsData || [])
      setMonthlyTargets(monthlyTargetsData || [])
      setHighScores(highScoresData || [])
      setProcessesData(pData || [])
      setProcessesUpdates(pUpdates || [])
      setMonthTjRows(monthTjRes || [])
      setMonthSalesRows(monthSalesRes || [])
      setMonthMmRows(monthMmRes || [])
      setClientSettings(Object.fromEntries(
        (clientSettingsRes || [])
          .filter(row => row.client_id)
          .map(row => [row.client_id as string, row])
      ))
      const customMetricsMap: Record<string, Metric[]> = {}
      ;(customMetricsRes || []).forEach((row: any) => {
        if (!customMetricsMap[row.client_id]) customMetricsMap[row.client_id] = []
        customMetricsMap[row.client_id].push(customMetricToMetric(row))
      })
      setCustomMetricsByClient(customMetricsMap)

      // Backfill high scores for all clients - scans full history and self-heals stale/missing records
      Promise.allSettled(
        (clientsData || []).map((c: any) => backfillHighScores(c.id))
      ).then(async () => {
        // Re-fetch high scores after backfill so UI reflects corrected values
        const refreshed = await fetchAllHighScores()
        if (refreshed && requestId === dashboardRequestRef.current) setHighScores(refreshed)
      }).catch(error => {
        console.error('High-score refresh failed:', error)
      })

      // Check and fetch notifications
      await checkNotifications()

    } catch (error: any) {
      toast.error(error.message)
    } finally {
      if (requestId === dashboardRequestRef.current) setLoading(false)
    }
  }

  useEffect(() => {
    if (session) fetchTJLifetimeHighs().then(setTjLifetimeHighs)
  }, [session?.user?.id])

  useEffect(() => {
    if (session) fetchMMLifetimeHighs().then(setMmLifetimeHighs)
  }, [session?.user?.id])

  useEffect(() => {
    if (session) fetchSalesLifetimeHighs().then(setSalesLifetimeHighs)
  }, [session?.user?.id])

  useEffect(() => {
    if (session && displayWeek) {
      loadAllDashboardData(displayWeek)
    }
  }, [session?.user?.id, displayWeek])

  // --- Deliverable gap alerts - must be declared BEFORE early returns (Rules of Hooks) ---
  const deliverableAlerts = useMemo(() => {
    if (!clients.length || !displayWeek) return []

    // `targets` now holds every period up to and including the one being viewed (not just an
    // exact match — most periods have no row of their own). Sort ascending by period so that,
    // for each client/metric, the last write is the most recent target at or before this week.
    const targetMap: Record<string, Record<string, number>> = {}
    const sortedTargets = [...targets].sort((a, b) => (a.period ?? '').localeCompare(b.period ?? ''))
    for (const t of sortedTargets) {
      if (!t.client_id || t.target_value === null) continue
      if (!targetMap[t.client_id]) targetMap[t.client_id] = {}
      targetMap[t.client_id][t.metric_id] = t.target_value
    }

    const results: Array<{
      clientId: string
      clientName: string
      notSubmitted: boolean
      lacking: Array<{ metricId: string; metricName: string; actual: number | null; target: number; pct: number | null }>
      worstPct: number | null
    }> = []

    for (const client of clients) {
      const clientTargets = targetMap[client.id]
      if (!clientTargets || Object.keys(clientTargets).length === 0) continue
      const clientAllMetrics = [...ALL_METRICS, ...(customMetricsByClient[client.id] ?? [])]
      const relevantTargetIds = Object.keys(clientTargets).filter(metricId => {
        const metric = clientAllMetrics.find(candidate => candidate.id === metricId)
        return metric && activeMetricsFor(client.id, metric.category).some(active => active.id === metricId)
      })
      if (relevantTargetIds.length === 0) continue

      const weekRow = weeklyData.find(w => w.client_id === client.id) ?? null

      if (!weekRow) {
        results.push({ clientId: client.id, clientName: client.name, notSubmitted: true, lacking: [], worstPct: null })
        continue
      }

      const built = (buildWeekMetrics(weekRow, customMetricsByClient[client.id] ?? []) ?? {}) as Record<string, number | null>
      const lacking: typeof results[0]['lacking'] = []

      for (const metricId of relevantTargetIds) {
        const targetValue = clientTargets[metricId]
        const metric = clientAllMetrics.find(m => m.id === metricId)
        if (!metric) continue
        if (!activeMetricsFor(client.id, metric.category).some(active => active.id === metricId)) continue
        if (metric.type === 'textarea' || metric.type === 'boolean' || metric.type === 'slider') continue

        let actual: number | null = null
        if (metricId in built) {
          actual = built[metricId]
        } else {
          const col = metric.category === 'content' ? 'content_metrics' : 'leadgen_metrics'
          actual = mv(weekRow, col, metricId)
        }

        if (actual === null || actual < targetValue) {
          const pct = actual !== null && targetValue > 0 ? Math.round((actual / targetValue) * 100) : null
          lacking.push({ metricId, metricName: metric.name, actual, target: targetValue, pct })
        }
      }

      if (lacking.length > 0) {
        lacking.sort((a, b) => (a.pct ?? -1) - (b.pct ?? -1))
        results.push({ clientId: client.id, clientName: client.name, notSubmitted: false, lacking, worstPct: lacking[0].pct })
      }
    }

    return results.sort((a, b) => {
      if (a.notSubmitted !== b.notSubmitted) return a.notSubmitted ? -1 : 1
      return (a.worstPct ?? -1) - (b.worstPct ?? -1)
    })
  }, [clients, weeklyData, targets, displayWeek, clientSettings, customMetricsByClient])

  const handleResolveAlert = async (alertId: string) => {
    try {
      const { error } = await supabase
        .from('client_alerts')
        .update({ is_resolved: true, resolved_by: session?.user.id, resolved_at: new Date().toISOString() })
        .eq('id', alertId)
      if (error) throw error
      setAlerts(prev => prev.filter(a => a.id !== alertId))
      toast.success("Alert resolved")
    } catch (error: any) {
      toast.error(error.message)
    }
  }

  // Section 5: Team Submission Status logic
  const teamSubmissionStatus = profiles.map(p => {
    const assignedClients = clients.filter(c =>
      (c.content_manager_id === p.id && isServiceEnabled(c.id, 'content')) ||
      (c.leadgen_manager_id === p.id && isServiceEnabled(c.id, 'leadgen'))
    )
    
    // Check if data is submitted for each assigned client
    const submittedClients = assignedClients.filter(c => {
        const data = weeklyData.find(w => w.client_id === c.id)
        const contentNeeded = c.content_manager_id === p.id && isServiceEnabled(c.id, 'content')
        const leadgenNeeded = c.leadgen_manager_id === p.id && isServiceEnabled(c.id, 'leadgen')
        
        const contentDone = !contentNeeded || !!data?.content_submitted_at
        const leadgenDone = !leadgenNeeded || !!data?.leadgen_submitted_at
        
        return contentDone && leadgenDone
    })

    const status = assignedClients.length === 0 ? 'none' :
                 submittedClients.length === assignedClients.length ? 'all' :
                 submittedClients.length === 0 ? 'none' : 'partial'
                 
    return {
        name: p.full_name?.split(' ')[0] || 'Team',
        clients: assignedClients.map(c => c.name).join(', '),
        submittedCount: submittedClients.length,
        totalCount: assignedClients.length,
        status
    }
  }).filter(p => p.totalCount > 0)

  // Section 6: Actionables logic
  const actionablesByClient = clients.map(c => {
    const clientActions = actionables.filter(a => a.client_id === c.id)
    return {
        id: c.id,
        name: c.name,
        count: clientActions.length,
        carriedForward: clientActions.filter(a => a.week_start && a.week_start < displayWeek).length
    }
  }).filter(c => c.count > 0)

  const submittedClientCount = clients.filter(client => {
    const row = weeklyData.find(week => week.client_id === client.id)
    const contentReady = !isServiceEnabled(client.id, 'content') || !!row?.content_submitted_at
    const leadgenReady = !isServiceEnabled(client.id, 'leadgen') || !!row?.leadgen_submitted_at
    return contentReady && leadgenReady
  }).length
  const completionPct = clients.length ? Math.round((submittedClientCount / clients.length) * 100) : 0
  const overdueActionables = actionables.filter(item => item.due_date && item.due_date < getTodayIST()).length

  // One title bar + monthly goal cards + the standard 7-column table — the
  // shared layout every company-wide (non-client) section now uses, matching
  // the per-client Content/Lead Gen metric tables.
  const renderCompanyBlock = ({ key, title, icon: Icon, metrics, current, prev, mtd, highs, targetSource, notes, sectionTargets, sectionMonthlyTargets, skipColdEmailDefault }: {
    key: string; title: string; icon: any; metrics: any[]; current: any; prev: any
    mtd: Record<string, number>; highs: Record<string, any>; targetSource?: any
    notes?: Record<string, string>; sectionTargets?: any[]; sectionMonthlyTargets?: any[]; skipColdEmailDefault?: boolean
  }) => (
    <div key={key} className="space-y-4">
      <BlockHeader id={key} title={title} icon={Icon} />
      {!collapsedBlocks.has(key) && (
        <>
          <TJGoalCards
            metrics={metrics.filter(m => m.type !== 'textarea')}
            tjMonthlyTargets={sectionMonthlyTargets ?? tjMonthlyTargets}
            tjMtdTotals={mtd}
            skipColdEmailDefault={skipColdEmailDefault}
          />
          <CompanyMetricTable
            metrics={metrics.filter(m => m.type !== 'textarea')}
            currentData={current}
            prevData={prev}
            tjTargets={sectionTargets ?? tjTargets}
            tjMonthlyTargets={sectionMonthlyTargets ?? tjMonthlyTargets}
            tjMtdTotals={mtd}
            highs={highs}
            targetSource={targetSource}
            tableId={key}
            notes={notes}
            skipColdEmailDefault={skipColdEmailDefault}
          />
        </>
      )}
    </div>
  )

  return (
    <div className="flex flex-1 flex-col">
          <main className="flex-1">
            <div className="mx-auto max-w-[1200px] w-full box-border p-6 space-y-8 pb-20">
              
              {/* Header */}
              <div className="flex justify-between items-end border-b pb-6">
                <div>
                  <h1 className="text-4xl font-black tracking-tight">MYNTMORE COMMAND CENTER</h1>
                  <p className="text-muted-foreground font-medium uppercase tracking-widest text-xs mt-1">Operational Performance Dashboard - {getWeekLabel(displayWeek)}</p>
                </div>
                <div className="flex items-center gap-3">
                  {notifications.length > 0 && (
                    <Sheet>
                      <SheetTrigger asChild>
                        <Button variant="outline" size="sm" className="relative font-bold border-gold/30 h-9 bg-gold/5 hover:bg-gold/10">
                          <Bell className="w-4 h-4 mr-2 text-gold animate-pulse" />
                          Milestones
                          <Badge className="absolute -top-2 -right-2 bg-red-500 text-white border-white h-5 min-w-5 flex items-center justify-center p-0 text-[10px] font-black">
                            {notifications.length}
                          </Badge>
                        </Button>
                      </SheetTrigger>
                      <SheetContent className="w-[400px]">
                        <SheetHeader className="border-b pb-4 mb-6">
                          <SheetTitle className="flex items-center gap-2 uppercase tracking-widest text-sm font-black">
                            <Gift className="w-5 h-5 text-gold" /> Upcoming Milestones
                          </SheetTitle>
                        </SheetHeader>
                        <div className="space-y-4">
                          {notifications.map(notif => {
                            const getBorderColor = (severity: string) => {
                              if (severity === 'high') return '#EF4444'   // red - within 3 days
                              if (severity === 'medium') return '#EAB308' // amber - within 7 days
                              return '#FFC947'                             // gold - within 21 days
                            }
                            return (
                            <div key={notif.id} className="p-4 rounded-xl border bg-card hover:border-gold/30 transition-all group relative">
                              <div className="flex gap-4">
                                <div className="w-10 h-10 rounded-full bg-gold/10 flex items-center justify-center shrink-0">
                                  {notif.type === 'birthday' ? <Cake className="w-5 h-5 text-gold" /> : <Target className="w-5 h-5 text-gold" />}
                                </div>
                                <div className="space-y-1 pr-8">
                                  <div style={{ fontSize: '13px', fontWeight: '600', color: getBorderColor(notif.severity) }}>
                                    {notif.daysUntil === 0 ? 'TODAY' : `In ${notif.daysUntil} days`}
                                  </div>
                                  <div style={{ fontSize: '13px', color: '#333' }}>{notif.message}</div>
                                </div>
                              </div>
                              <Button 
                                variant="ghost" 
                                size="icon" 
                                className="absolute top-2 right-2 h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
                                onClick={() => handleDismissNotification(notif)}
                              >
                                <Check className="w-3 h-3" />
                              </Button>
                            </div>
                          )})}
                          {notifications.length === 0 && (
                            <div className="text-center py-20 opacity-40">
                              <Bell className="w-12 h-12 mx-auto mb-4" />
                              <p className="font-bold uppercase tracking-widest text-xs">No upcoming milestones</p>
                            </div>
                          )}
                        </div>
                      </SheetContent>
                    </Sheet>
                  )}

                  <div className="flex gap-2">
                      <Button 
                        variant={isMonthlyView ? "default" : "outline"} 
                        size="sm" 
                        onClick={() => setIsMonthlyView(!isMonthlyView)}
                        className="font-bold border-gold/30 h-9"
                      >
                        {isMonthlyView ? "Weekly View" : "Monthly View"}
                      </Button>
                      <Button asChild size="sm" className="bg-gold text-black hover:bg-gold/90 font-black h-9">
                          <Link to="/data-entry">Quick Data Entry</Link>
                      </Button>
                  </div>
                </div>
              </div>

              <section aria-labelledby="week-overview-title" className="space-y-3">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-gold">At a glance</p>
                    <h2 id="week-overview-title" className="text-xl font-black">This week needs your attention</h2>
                  </div>
                  <Button asChild variant="outline" size="sm"><Link to="/data-entry">Complete missing data <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <Card className="border-l-4 border-l-emerald-500">
                    <CardContent className="p-4"><p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">Submissions complete</p><div className="mt-2 flex items-end justify-between"><p className="text-3xl font-black">{submittedClientCount}<span className="text-sm text-muted-foreground">/{clients.length}</span></p><Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">{completionPct}%</Badge></div></CardContent>
                  </Card>
                  <Card className="border-l-4 border-l-amber-400">
                    <CardContent className="p-4"><p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">Below target / missing</p><p className="mt-2 text-3xl font-black">{deliverableAlerts.length}</p><p className="text-xs text-muted-foreground">client workspaces need review</p></CardContent>
                  </Card>
                  <Card className="border-l-4 border-l-red-500">
                    <CardContent className="p-4"><p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">Overdue actionables</p><p className="mt-2 text-3xl font-black">{overdueActionables}</p><Link to="/actionables" className="text-xs font-semibold text-red-600 hover:underline">Review tasks →</Link></CardContent>
                  </Card>
                  <Card className="border-l-4 border-l-blue-500">
                    <CardContent className="p-4"><p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">Open actionables</p><p className="mt-2 text-3xl font-black">{actionables.length}</p><p className="text-xs text-muted-foreground">across {actionablesByClient.length} clients</p></CardContent>
                  </Card>
                </div>
              </section>

              {/* Section 2 - Active Alerts Panel */}
              {alerts.length > 0 && (
                <Card className="border-2 border-red-100 shadow-sm overflow-hidden bg-red-50/20">
                    <CardHeader
                      className="bg-red-50 py-2 border-b border-red-100 flex-row items-center justify-between cursor-pointer select-none"
                      onClick={() => {
                        const next = new Set(collapsedSections)
                        next.has('alerts') ? next.delete('alerts') : next.add('alerts')
                        setCollapsedSections(next)
                      }}
                    >
                        <CardTitle className="text-[10px] font-black text-red-900 flex items-center gap-2 uppercase tracking-widest">
                            <AlertCircle className="w-3 h-3" /> ACTIVE ALERTS ({alerts.length})
                        </CardTitle>
                        {collapsedSections.has('alerts')
                          ? <ChevronDown className="w-4 h-4 text-red-700" />
                          : <ChevronUp className="w-4 h-4 text-red-700" />
                        }
                    </CardHeader>
                    {!collapsedSections.has('alerts') && (
                      <CardContent className="p-0 divide-y divide-red-50">
                          {alerts.map(alert => (
                              <div key={alert.id} className="flex items-center justify-between p-3 hover:bg-red-50/50 transition-colors">
                                  <div className="flex items-center gap-3">
                                      <div className={cn(
                                          "w-2 h-2 rounded-full shrink-0",
                                          alert.severity === 'high' ? "bg-red-500 animate-pulse" : "bg-amber-500"
                                      )} />
                                      <p className="text-xs font-bold text-red-950">
                                          <span className="opacity-60 mr-2">{alert.clients?.name} -</span>
                                          {alert.alert_message}
                                      </p>
                                  </div>
                                  <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); handleResolveAlert(alert.id) }} className="h-7 text-[10px] text-red-900 font-bold hover:bg-red-100 px-2">Resolve ✓</Button>
                              </div>
                          ))}
                      </CardContent>
                    )}
                </Card>
              )}

              {/* Section 3 - Deliverables Check */}
              {deliverableAlerts.length > 0 && (
                <Card className="border-2 border-amber-100 shadow-sm overflow-hidden bg-amber-50/20">
                  <CardHeader className="bg-amber-50 py-2 border-b border-amber-100 flex-row items-center justify-between">
                    <CardTitle className="text-[10px] font-black text-amber-900 flex items-center gap-2 uppercase tracking-widest">
                      <AlertTriangle className="w-3 h-3" /> DELIVERABLES CHECK ({deliverableAlerts.length} client{deliverableAlerts.length > 1 ? 's' : ''} need attention)
                    </CardTitle>
                    <span className="text-[9px] font-bold text-amber-700 uppercase tracking-wider">vs weekly targets · {displayWeek}</span>
                  </CardHeader>
                  <CardContent className="p-0 divide-y divide-amber-50">
                    {deliverableAlerts.map(item => (
                      <DeliverableAlertRow
                        key={item.clientId}
                        item={item}
                        displayWeek={displayWeek}
                      />
                    ))}
                  </CardContent>
                </Card>
              )}

              {/* SECTION: SALES & OUTREACH */}
              <div className="space-y-4">
                <SectionHeader title={`Sales & Outreach${isMonthlyView ? ' (Month to Date)' : ''}`} id="sales" icon={TrendingUp} />
                {!collapsedSections.has('sales') && (
                  <>
                    {(isMonthlyView ? monthSalesRows.length > 0 : !!salesData) ? (
                      <div className="grid grid-cols-1 gap-8">
                        {SALES_SECTIONS.filter(section => isSalesSectionEnabled(section.id)).map(section => renderCompanyBlock({
                          key: section.title,
                          title: section.title,
                          icon: section.key === 'meeting_tracker' || section.key === 'enwil_meetings' || section.key === 'tejas_meetings' ? Handshake : section.key === 'cold_email' ? Mail : section.key === 'aha_moments' ? Sparkles : Send,
                          metrics: section.metrics,
                          current: isMonthlyView ? monthSalesAgg[section.key] : (salesData as any)?.[section.key],
                          prev: isMonthlyView ? null : (salesPrev as any)?.[section.key],
                          mtd: monthSalesAgg[section.key],
                          highs: section.id === 'cold_emailing'
                            ? {
                                ...salesLifetimeHighs,
                                ...(salesLifetimeHighs['cold_email:SO56'] ? { SO56: salesLifetimeHighs['cold_email:SO56'] } : { SO56: undefined as any }),
                                ...(salesLifetimeHighs['cold_email:SO57'] ? { SO57: salesLifetimeHighs['cold_email:SO57'] } : { SO57: undefined as any }),
                              }
                            : salesLifetimeHighs,
                          // Meeting Tracker's SO56/SO57 ("Booked via Website | AI" / "Booked via WA")
                          // share metric_ids SO56/SO57 with Cold Emailing ("Meetings Booked" / "Targets Achieved - 32000"),
                          // so keep Cold Emailing's targets and defaults isolated from Meeting Tracker.
                          sectionTargets: section.key === 'meeting_tracker' ? tjTargets.filter(t => t.metric_id !== 'SO56' && t.metric_id !== 'SO57') : undefined,
                          sectionMonthlyTargets: section.key === 'meeting_tracker' ? tjMonthlyTargets.filter(t => t.metric_id !== 'SO56' && t.metric_id !== 'SO57') : undefined,
                          skipColdEmailDefault: section.key === 'meeting_tracker',
                        }))}
                      </div>
                    ) : (
                      <Card className="border border-dashed py-10 flex flex-col items-center justify-center bg-muted/5">
                        <p className="text-sm font-bold text-muted-foreground uppercase tracking-widest">No sales data submitted for this week</p>
                        <Button asChild variant="link" className="text-gold font-bold mt-2">
                          <Link to="/sales">Go to Sales Entry →</Link>
                        </Button>
                      </Card>
                    )}
                  </>
                )}
              </div>

              {/* SECTION: CLIENT PERFORMANCE */}
              <div className="space-y-4">
                <SectionHeader title="Client Performance" id="clients" icon={Activity} />
                {!collapsedSections.has('clients') && (
                  isMonthlyView ? <MonthComparisonView /> : (
                  <div className="space-y-4">
                    {clients.map((client, clientIndex) => {
                      const clientType = getClientType(client)
                      const startsGroup = clientIndex === 0 || getClientType(clients[clientIndex - 1]) !== clientType
                      const currentData = weeklyData.find(w => w.client_id === client.id)
                      const prevData = prevWeeklyData.find(w => w.client_id === client.id)
                      const isExpanded = expandedClients.has(client.id)
                      const clientTargets = targets.filter(t => t.client_id === client.id)
                      const clientMonthlyTargets = monthlyTargets.filter(t => t.client_id === client.id)
                      // MTD = sum of all weeks in the month up to and including displayWeek
                      const clientMtdRows = monthWeeklyData.filter(w => w.client_id === client.id && w.week_start <= displayWeek)
                      const clientMtdTotals: Record<string, number> = {}
                      const clientMtdCounts: Record<string, number> = {}
                      for (const row of clientMtdRows) {
                        const cm = (row.content_metrics as Record<string, any>) ?? {}
                        const lm = (row.leadgen_metrics as Record<string, any>) ?? {}
                        ;[...ALL_METRICS, ...(customMetricsByClient[client.id] ?? [])].forEach(m => {
                          if (m.type === 'textarea' || m.type === 'boolean' || m.type === 'slider' || m.type === 'auto') return
                          // A saved-but-unsubmitted (draft) week reads as blank everywhere else on this page —
                          // it must not count toward the month-to-date totals either.
                          if (!(m.category === 'content' ? row.content_submitted_at : row.leadgen_submitted_at)) return
                          const col = m.category === 'content' ? cm : lm
                          const v = readNum(col, m.id)
                          if (v !== null) {
                            // A running total (followers, subscribers) is the LATEST
                            // week's reading, not a sum — rows are ascending by week.
                            clientMtdTotals[m.id] = CUMULATIVE_METRIC_IDS.has(m.id) ? v : (clientMtdTotals[m.id] ?? 0) + v
                            clientMtdCounts[m.id] = (clientMtdCounts[m.id] ?? 0) + 1
                          }
                        })
                      }
                      // Any percentage-type metric (standard or custom) is a per-week
                      // rate — average it across weeks, not sum it. 'auto' types (the
                      // volume-weighted rate metrics) were already excluded above, so
                      // no RATE_DEPENDENCIES guard is needed here. A hardcoded id
                      // allowlist here (previously just C36/C37) missed the
                      // pre-existing C34/C35 and any custom percentage metric.
                      ;[...ALL_METRICS, ...(customMetricsByClient[client.id] ?? [])].forEach(m => {
                        if (m.type === 'percentage' && clientMtdCounts[m.id] > 0) {
                          clientMtdTotals[m.id] /= clientMtdCounts[m.id]
                        }
                      })
                      // Auto-computed metrics were skipped above (they aren't raw JSON fields),
                      // so their monthly totals — needed for the Monthly Target Status column —
                      // are recomputed here from the raw fields that were summed. Guarded on the
                      // presence of at least one contributing week so a client with no data this
                      // month still falls back to '-' instead of a misleading 0.
                      if (clientMtdCounts['C06'] || clientMtdCounts['C07'] || clientMtdCounts['C08']) {
                        clientMtdTotals['C09'] = (clientMtdTotals['C06'] ?? 0) + (clientMtdTotals['C07'] ?? 0) + (clientMtdTotals['C08'] ?? 0)
                      }
                      if (clientMtdTotals['C09'] > 0 && clientMtdCounts['C10']) {
                        clientMtdTotals['C26'] = clientMtdTotals['C10'] / clientMtdTotals['C09']
                      }
                      if (clientMtdCounts['L10'] || clientMtdCounts['L11']) {
                        clientMtdTotals['L12'] = calcRateCapped(clientMtdTotals['L11'], clientMtdTotals['L10']) || 0
                      }
                      if (clientMtdCounts['L11'] || clientMtdCounts['L13']) {
                        clientMtdTotals['L14'] = calcRateCapped(clientMtdTotals['L13'], clientMtdTotals['L11']) || 0
                      }
                      if (clientMtdCounts['L19'] || clientMtdCounts['L20']) {
                        clientMtdTotals['L21'] = calcRateCapped(clientMtdTotals['L20'], clientMtdTotals['L19']) || 0
                      }
                      if (clientMtdCounts['L32'] || clientMtdCounts['L33']) {
                        clientMtdTotals['L34'] = calcRateCapped(clientMtdTotals['L33'], clientMtdTotals['L32']) || 0
                      }
                      if (clientMtdCounts['L33'] || clientMtdCounts['L35']) {
                        clientMtdTotals['L36'] = calcRateCapped(clientMtdTotals['L35'], clientMtdTotals['L33']) || 0
                      }

                      return (
                        <React.Fragment key={client.id}>
                        {startsGroup && (
                          <div className={cn("flex items-center gap-3 pt-2", clientIndex > 0 && "mt-6")}>
                            <h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground">{CLIENT_TYPE_LABELS[clientType]}</h3>
                            <span className="text-[10px] font-bold text-muted-foreground/70">{clients.filter(c => getClientType(c) === clientType).length}</span>
                            <div className="h-px flex-1 bg-border" />
                          </div>
                        )}
                        <Card className={cn("border shadow-sm overflow-clip transition-all", isExpanded ? "ring-2 ring-gold/20" : "")}>
                          {/* Collapsed Row */}
                          <div 
                            className={clientRowClass(client.id, isExpanded)}
                            onClick={() => toggleClient(client.id)}
                          >
                            <div className="flex items-center gap-4 basis-full min-w-0">
                              <div className="w-10 h-10 shrink-0 rounded bg-gold/10 flex items-center justify-center font-black text-gold">
                                {client.name.substring(0, 2).toUpperCase()}
                              </div>
                              <div className="flex-1 min-w-0">
                                <h3 className="font-black text-base break-words">{client.name}</h3>
                                <p className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider truncate">{client.company}</p>
                                {(() => {
                                  const startingFollowers = getStartingFollowers(client)
                                  return startingFollowers !== null ? (
                                    <p className="text-[10px] font-semibold text-muted-foreground mt-0.5">
                                      Starting Followers: <span className="font-bold text-foreground/80">{startingFollowers.toLocaleString('en-IN')}</span>
                                    </p>
                                  ) : null
                                })()}
                                {renderClientAhaSummary(client.id, clientMonthlyTargets, clientMtdTotals)}
                              </div>
                              {renderFreezeButton(client.id)}
                            </div>
                            <div className="flex items-center gap-4 shrink-0 w-full">
                              <Button 
                                variant="ghost" 
                                size="sm" 
                                className="text-[10px] font-black uppercase tracking-wider h-7 px-2 border border-gold/20 hover:bg-gold/10 shrink-0 whitespace-nowrap"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  toggleWeeklyBreakdown(client.id)
                                  if (!isExpanded) toggleClient(client.id)
                                }}
                              >
                                {weeklyBreakdownClients.has(client.id) ? '▲ Close Breakdown' : '▼ Weekly Breakdown'}
                              </Button>
                              <div className="flex items-center gap-6 shrink-0 ml-auto">
                                {(() => {
                                  const built = (buildWeekMetrics(currentData) ?? {}) as Record<string, any>
                                  const acceptanceRate = built.L12
                                  const replyRate = built.L14
                                  const clientScores = highScores.filter(score => score.client_id === client.id)
                                  const renderSummaryValue = (metricId: string, value: unknown, percentage = false, gold = false) => {
                                    const numericValue = value !== null && value !== undefined && !isNaN(Number(value)) ? Number(value) : null
                                    const score = clientScores.find(item => item.metric_id === metricId)
                                    const isHighScore = numericValue !== null
                                      && numericValue > 0
                                      && score?.lifetime_high !== null
                                      && score?.lifetime_high !== undefined
                                      && Math.abs(numericValue - Number(score.lifetime_high)) < 0.001

                                    const targetNum = findTarget(clientTargets, metricId, displayWeek)
                                    const achPct = targetNum !== null && numericValue !== null ? Math.round((numericValue / targetNum) * 100) : null
                                    const achColor = achPct === null ? ''
                                      : achPct >= 100 ? 'text-green-600'
                                      : achPct >= 75 ? 'text-yellow-600'
                                      : achPct >= 50 ? 'text-orange-500'
                                      : 'text-red-600'

                                    return (
                                      <>
                                        <p className={cn("text-sm font-black", numericValue === null && "text-muted-foreground")}>
                                          <span className={cn("inline-flex items-center justify-center gap-1", targetNum !== null ? achColor : (gold && "text-gold"))}>
                                            {percentage
                                              ? (numericValue !== null ? formatPct(numericValue) : '-')
                                              : formatDashboardValue(value as number | null, metricId)}
                                            {isHighScore && <Star className="h-3.5 w-3.5 shrink-0 fill-yellow-400 text-yellow-500" aria-label="High score" />}
                                          </span>
                                        </p>
                                        {targetNum !== null && (
                                          <p className="text-[9px] font-semibold text-muted-foreground leading-tight -mt-0.5">
                                            /{formatDashboardValue(targetNum, metricId)}
                                          </p>
                                        )}
                                      </>
                                    )
                                  }
                                  return (
                                    <>
                                      {isServiceEnabled(client.id, 'content') && <div className="text-center w-16 shrink-0">
                                        <p className="text-[9px] font-black uppercase text-muted-foreground mb-1">LI Drafting</p>
                                        {renderSummaryValue('C03', built?.C03)}
                                      </div>}
                                      {isServiceEnabled(client.id, 'content') && <div className="text-center w-12 shrink-0">
                                        <p className="text-[9px] font-black uppercase text-muted-foreground mb-1">Posts</p>
                                        {renderSummaryValue('C09', built?.C09)}
                                      </div>}
                                      {isServiceEnabled(client.id, 'content') && <div className="text-center w-14 shrink-0">
                                        <p className="text-[9px] font-black uppercase text-muted-foreground mb-1">Impr.</p>
                                        {renderSummaryValue('C10', built?.C10)}
                                      </div>}
                                      {isServiceEnabled(client.id, 'content') && <div className="text-center w-14 shrink-0">
                                        <p className="text-[9px] font-black uppercase text-muted-foreground mb-1">Avg/Post</p>
                                        {renderSummaryValue('C26', built?.C26)}
                                      </div>}
                                      {isServiceEnabled(client.id, 'leadgen') && <div className="text-center w-14 shrink-0">
                                        <p className="text-[9px] font-black uppercase text-muted-foreground mb-1">Conn Req</p>
                                        {renderSummaryValue('L10', built?.L10)}
                                      </div>}
                                      {isServiceEnabled(client.id, 'leadgen') && <div className="text-center w-14 shrink-0">
                                        <p className="text-[9px] font-black uppercase text-muted-foreground mb-1">Acc Rate</p>
                                        {renderSummaryValue('L12', acceptanceRate, true)}
                                      </div>}
                                      {isServiceEnabled(client.id, 'leadgen') && <div className="text-center w-14 shrink-0">
                                        <p className="text-[9px] font-black uppercase text-muted-foreground mb-1">Reply Rate</p>
                                        {renderSummaryValue('L14', replyRate, true)}
                                      </div>}
                                      {isServiceEnabled(client.id, 'leadgen') && <div className="text-center w-14 shrink-0">
                                        <p className="text-[9px] font-black uppercase text-muted-foreground mb-1">Hot Leads</p>
                                        {renderSummaryValue('L22', built?.L22 ?? mv(currentData, 'leadgen_metrics', 'L23'))}
                                      </div>}
                                      {isServiceEnabled(client.id, 'leadgen') && <div className="text-center w-12 shrink-0">
                                        <p className="text-[9px] font-black uppercase text-muted-foreground mb-1">Booked</p>
                                        {renderSummaryValue('L24', built?.L24, false, true)}
                                      </div>}
                                    </>
                                  )
                                })()}
                                 <div className="text-center w-14 shrink-0">
                                  <p className="text-[9px] font-black uppercase text-muted-foreground mb-1">Status</p>
                                  <div className="flex justify-center gap-1 mt-1">
                                      {isServiceEnabled(client.id, 'content') && <div className={cn("w-2 h-2 rounded-full", !!currentData?.content_submitted_at ? "bg-status-on" : "bg-muted")} title="Content Data" />}
                                      {isServiceEnabled(client.id, 'leadgen') && <div className={cn("w-2 h-2 rounded-full", !!currentData?.leadgen_submitted_at ? "bg-status-on" : "bg-muted")} title="Lead Gen Data" />}
                                  </div>
                                </div>
                                <div className="shrink-0">
                                  {isExpanded ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Expanded Details */}
                          {isExpanded && (
                            <div className="border-t bg-muted/10 p-6 animate-in slide-in-from-top-2 duration-200">
                                  <>
                                    {weeklyBreakdownClients.has(client.id) && (
                                  <div className="mb-8 border-b pb-8">
                                    <h4 className="text-xs font-black uppercase tracking-widest mb-4 flex items-center gap-2">
                                      <Activity className="w-4 h-4 text-gold" /> Weekly Breakdown (Month)
                                    </h4>
                                    <WeeklyBreakdown client={client} weeks={monthWeeklyData.filter(w => w.client_id === client.id)} />
                                  </div>
                                )}
                                <div className="grid grid-cols-1 gap-8">
                                  {/* Content Metrics */}
                                  {isServiceEnabled(client.id, 'content') && <div className="space-y-4">
                                    <BlockHeader id={`${client.id}:content`} title="Content Metrics" icon={FileText} />
                                    {!collapsedBlocks.has(`${client.id}:content`) && <>
                                    <MonthlyGoalCards
                                      metrics={activeMetricsFor(client.id, 'content')}
                                      category="content_metrics"
                                      clientMonthlyTargets={clientMonthlyTargets}
                                      clientMtdTotals={clientMtdTotals}
                                      client={client}
                                    />
                                    <MetricTable
                                      tableId={`${client.id}:content`}
                                      metrics={activeMetricsFor(client.id, 'content').filter(m => m.group !== 'Qualitative')}
                                      currentData={currentData}
                                      prevData={prevData}
                                      category="content_metrics"
                                      clientTargets={clientTargets}
                                      clientMonthlyTargets={clientMonthlyTargets}
                                      clientMtdTotals={clientMtdTotals}
                                      clientHighScores={highScores.filter(h => h.client_id === client.id)}
                                      client={client}
                                    />
                                    </>}
                                  </div>}

                                  {/* Lead Gen Metrics */}
                                  {isServiceEnabled(client.id, 'leadgen') && <div className="space-y-4">
                                    <BlockHeader id={`${client.id}:leadgen`} title="Lead Gen Metrics" icon={Users} />
                                    {!collapsedBlocks.has(`${client.id}:leadgen`) && <>
                                    <MonthlyGoalCards
                                      metrics={activeMetricsFor(client.id, 'leadgen')}
                                      category="leadgen_metrics"
                                      clientMonthlyTargets={clientMonthlyTargets}
                                      clientMtdTotals={clientMtdTotals}
                                      client={client}
                                    />
                                    <MetricTable
                                      tableId={`${client.id}:leadgen`}
                                      metrics={activeMetricsFor(client.id, 'leadgen').filter(m => m.group !== 'Qualitative' && m.group !== 'Cold Emailing')}
                                      currentData={currentData}
                                      prevData={prevData}
                                      category="leadgen_metrics"
                                      clientTargets={clientTargets}
                                      clientMonthlyTargets={clientMonthlyTargets}
                                      clientMtdTotals={clientMtdTotals}
                                      clientHighScores={highScores.filter(h => h.client_id === client.id)}
                                      client={client}
                                    />
                                    </>}
                                  </div>}

                                  {/* Client Cold Emailing */}
                                  {(() => {
                                    const allColdEmailMetrics = LEADGEN_METRICS.filter(m => m.group === 'Cold Emailing')
                                    const activeLeadgenList = activeMetricsFor(client.id, 'leadgen').filter(m => m.group === 'Cold Emailing')
                                    const coldEmailMetrics = activeLeadgenList.length > 0 ? activeLeadgenList : allColdEmailMetrics
                                    const coldIds = new Set(coldEmailMetrics.map(m => m.id))
                                    const clientHighList = highScores.filter(h => h.client_id === client.id)
                                    const hasColdEmailData = coldEmailMetrics.some(m =>
                                      readNum(asDashboardRecord(currentData?.leadgen_metrics), m.id) !== null ||
                                      readNum(asDashboardRecord(prevData?.leadgen_metrics), m.id) !== null ||
                                      clientMtdTotals[m.id] !== undefined
                                    ) ||
                                      clientTargets.some(t => coldIds.has(t.metric_id)) ||
                                      clientMonthlyTargets.some(t => coldIds.has(t.metric_id)) ||
                                      clientHighList.some(h => coldIds.has(h.metric_id))
                                    if (!isServiceEnabled(client.id, 'leadgen') && !hasColdEmailData) return null
                                    return (
                                      <div className="space-y-4">
                                        <BlockHeader id={`${client.id}:cold_email`} title="Cold Emailing" icon={Mail} />
                                        {!collapsedBlocks.has(`${client.id}:cold_email`) && (
                                          <>
                                            <MonthlyGoalCards
                                              metrics={coldEmailMetrics}
                                              category="leadgen_metrics"
                                              clientMonthlyTargets={clientMonthlyTargets}
                                              clientMtdTotals={clientMtdTotals}
                                              client={client}
                                              metricIds={['L32']}
                                            />
                                            <MetricTable
                                              tableId={`${client.id}:cold_email`}
                                              metrics={coldEmailMetrics}
                                              currentData={currentData}
                                              prevData={prevData}
                                              category="leadgen_metrics"
                                              clientTargets={clientTargets}
                                              clientMonthlyTargets={clientMonthlyTargets}
                                              clientMtdTotals={clientMtdTotals}
                                              clientHighScores={clientHighList}
                                              client={client}
                                            />
                                          </>
                                        )}
                                      </div>
                                    )
                                  })()}
                                </div>
                                
                                {isServiceEnabled(client.id, 'leadgen') && (
                                  <DashboardCampaignsSection clientId={client.id} displayWeek={displayWeek} onEditCampaign={setEditingCampaign} />
                                )}

                                {/* Qualitative Cards */}
                                <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-4">
                                    {[
                                    { label: "What's Working (Content)", icon: <CheckCircle2 className="w-3 h-3 text-status-on" />, value: sv(currentData, 'content_metrics', 'C24') },
                                    { label: "What's Not Working (Content)", icon: <AlertTriangle className="w-3 h-3 text-status-risk" />, value: sv(currentData, 'content_metrics', 'C25') },
                                    { label: "What's Working (Lead Gen)", icon: <CheckCircle2 className="w-3 h-3 text-status-on" />, value: sv(currentData, 'leadgen_metrics', 'L28') },
                                    { label: "What's Not Working / Blockers", icon: <AlertTriangle className="w-3 h-3 text-status-risk" />, value: sv(currentData, 'leadgen_metrics', 'L29') },
                                  ].filter(item => item.label.includes('Content')
                                    ? isServiceEnabled(client.id, 'content')
                                    : isServiceEnabled(client.id, 'leadgen')
                                  ).map(({ label, icon, value }) => {
                                    const noteId = `${client.id}-${label}`
                                    const isOpen = expandedClients.has(noteId)
                                    return (
                                      <div key={label} className="p-4 bg-background border rounded-lg shadow-sm">
                                        <button
                                          className="text-[10px] font-black uppercase text-muted-foreground mb-1 flex items-center gap-1.5 w-full text-left hover:text-foreground transition-colors"
                                          onClick={() => {
                                            const next = new Set(expandedClients)
                                            if (isOpen) next.delete(noteId)
                                            else next.add(noteId)
                                            setExpandedClients(next)
                                          }}
                                        >
                                          {icon} {label}
                                          {isOpen ? <ChevronUp className="w-3 h-3 ml-auto" /> : <ChevronDown className="w-3 h-3 ml-auto" />}
                                        </button>
                                        {isOpen && (
                                          <p className="text-sm font-medium leading-relaxed italic text-foreground/80 mt-2">
                                            {value || 'No input provided.'}
                                          </p>
                                        )}
                                      </div>
                                    )
                                  })}
                                  {isServiceEnabled(client.id, 'leadgen') && <div className="p-4 bg-background border rounded-lg shadow-sm">
                                    <p className="text-[10px] font-black uppercase text-muted-foreground mb-3 flex items-center gap-1.5">
                                      <Target className="w-3 h-3 text-gold" /> Happiness Index & Notes
                                    </p>
                                    <div className="flex items-center gap-4">
                                      <div className={cn(
                                        "w-12 h-12 rounded-full flex items-center justify-center font-black text-lg",
                                        !mv(currentData, 'leadgen_metrics', 'L30') ? "bg-muted text-muted-foreground" :
                                        (mv(currentData, 'leadgen_metrics', 'L30') || 0) >= 7 ? "bg-status-on/10 text-status-on" :
                                        (mv(currentData, 'leadgen_metrics', 'L30') || 0) >= 4 ? "bg-status-risk/10 text-status-risk" :
                                        "bg-status-off/10 text-status-off"
                                      )}>
                                        {mv(currentData, 'leadgen_metrics', 'L30') ?? '-'}/10
                                      </div>
                                      <p className="text-[11px] font-bold text-muted-foreground leading-tight">
                                        Overall client sentiment for this week.
                                      </p>
                                    </div>
                                  </div>}
                                  </div>

                                  {/* Weekly Summary Footer */}
                                  {(() => {
                                    const weekBuilt = buildWeekMetrics(currentData) as Record<string, any> | null
                                    const totalPosts = weekBuilt?.C09 ?? null
                                    const totalImpressions = weekBuilt?.C10 ?? null
                                    const averageImpressions = weekBuilt?.C26 ?? null
                                    const inNetworkShare = weekBuilt?.C36 ?? null
                                    const outNetworkShare = weekBuilt?.C37 ?? null
                                    const totalConnReq = weekBuilt?.L10 ?? null
                                    return (
                                      <div className="mt-8 flex items-center justify-between gap-4 rounded-lg border bg-muted/20 px-5 py-3">
                                        <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
                                          {isServiceEnabled(client.id, 'content') && <div>
                                            <p className="text-[9px] font-black uppercase text-muted-foreground mb-0.5">Total Posts This Week</p>
                                            <p className="text-lg font-black">{formatDashboardValue(totalPosts, 'C09')}</p>
                                          </div>}
                                          {isServiceEnabled(client.id, 'content') && <div>
                                            <p className="text-[9px] font-black uppercase text-muted-foreground mb-0.5">Total Impressions</p>
                                            <p className="text-lg font-black">{formatDashboardValue(totalImpressions, 'C10')}</p>
                                          </div>}
                                          {isServiceEnabled(client.id, 'content') && <div>
                                            <p className="text-[9px] font-black uppercase text-muted-foreground mb-0.5">Average Per Post</p>
                                            <p className="text-lg font-black">{formatDashboardValue(averageImpressions, 'C26')}</p>
                                          </div>}
                                          {isServiceEnabled(client.id, 'content') && inNetworkShare !== null && <div>
                                            <p className="text-[9px] font-black uppercase text-muted-foreground mb-0.5">In-Network</p>
                                            <p className="text-lg font-black">{formatPct(inNetworkShare)} <span className="text-xs font-semibold text-muted-foreground">({totalImpressions !== null ? Math.round(totalImpressions * inNetworkShare / 100).toLocaleString('en-IN') : '-'} impressions)</span></p>
                                          </div>}
                                          {isServiceEnabled(client.id, 'content') && outNetworkShare !== null && <div>
                                            <p className="text-[9px] font-black uppercase text-muted-foreground mb-0.5">Out-of-Network</p>
                                            <p className="text-lg font-black">{formatPct(outNetworkShare)} <span className="text-xs font-semibold text-muted-foreground">({totalImpressions !== null ? Math.round(totalImpressions * outNetworkShare / 100).toLocaleString('en-IN') : '-'} impressions)</span></p>
                                          </div>}
                                          {isServiceEnabled(client.id, 'leadgen') && <div>
                                            <p className="text-[9px] font-black uppercase text-muted-foreground mb-0.5">Total Connection Requests Sent This Week</p>
                                            <p className="text-lg font-black">{formatDashboardValue(totalConnReq, 'L10')}</p>
                                          </div>}
                                        </div>
                                      </div>
                                    )
                                  })()}
                                  </>
                            </div>
                          )}
                        </Card>
                        </React.Fragment>
                      )
                    })}
                  </div>
                  )
                )}
              </div>

              {/* SECTION: TJ PERSONAL BRAND */}
              <div className="space-y-4">
                <SectionHeader title={`TJ Personal Brand${isMonthlyView ? ' (Month to Date)' : ''}`} id="tj" icon={Star} />
                {!collapsedSections.has('tj') && (
                  <>
                    {(isMonthlyView ? monthTjRows.length > 0 : !!tjData) ? (
                      <div className="grid grid-cols-1 gap-8">
                        {[
                          { title: 'Instagram', icon: Instagram, metrics: effectiveTjMetrics.instagram, current: isMonthlyView ? monthTjAgg.instagram : tjData?.instagram, prev: isMonthlyView ? null : tjPrev?.instagram, mtd: monthTjAgg.instagram },
                          { title: 'YouTube', icon: Youtube, metrics: effectiveTjMetrics.youtube, current: isMonthlyView ? monthTjAgg.youtube : tjData?.youtube, prev: isMonthlyView ? null : tjPrev?.youtube, mtd: monthTjAgg.youtube },
                          { title: 'TikTok', icon: Music2, metrics: TJ_TIKTOK_METRICS, current: isMonthlyView ? monthTjAgg.tiktok : tjData?.tiktok, prev: isMonthlyView ? null : tjPrev?.tiktok, mtd: monthTjAgg.tiktok, targetSource: tjData?.tiktok },
                          { title: 'Newsletter', icon: Mail, metrics: effectiveTjMetrics.newsletter, current: isMonthlyView ? monthTjAgg.newsletter : tjData?.email_newsletter, prev: isMonthlyView ? null : tjPrev?.email_newsletter, mtd: monthTjAgg.newsletter },
                          { title: 'Video Pipeline', icon: Mic, metrics: effectiveTjMetrics.video, current: isMonthlyView ? monthTjAgg.video_pipeline : tjData?.video_pipeline, prev: isMonthlyView ? null : tjPrev?.video_pipeline, mtd: monthTjAgg.video_pipeline },
                          { title: 'Aha Moments', icon: Sparkles, metrics: TJ_AHA_METRICS, current: isMonthlyView ? monthTjAgg.aha_moments : (tjData as any)?.aha_moments, prev: isMonthlyView ? null : (tjPrev as any)?.aha_moments, mtd: monthTjAgg.aha_moments },
                        ].map(channel => renderCompanyBlock({
                          key: `tj:${channel.title}`,
                          title: channel.title,
                          icon: channel.icon,
                          metrics: channel.metrics,
                          current: channel.current,
                          prev: channel.prev,
                          mtd: channel.mtd,
                          highs: tjLifetimeHighs,
                          targetSource: channel.targetSource,
                        }))}
                      </div>
                    ) : (
                      <Card className="border border-dashed py-10 flex flex-col items-center justify-center bg-muted/5">
                        <p className="text-sm font-bold text-muted-foreground uppercase tracking-widest">No data submitted for this week</p>
                        <Button asChild variant="link" className="text-gold font-bold mt-2">
                          <Link to="/tj-personal-brand">Go to TJ Brand Entry →</Link>
                        </Button>
                      </Card>
                    )}
                  </>
                )}
              </div>

              {/* SECTION: MM COMPANY CONTENT */}
              <div className="space-y-4">
                <SectionHeader title={`MM Company Content${isMonthlyView ? ' (Month to Date)' : ''}`} id="mm" icon={Globe} />
                {!collapsedSections.has('mm') && (
                  <>
                    {(isMonthlyView ? monthMmRows.length > 0 : !!mmData) ? (
                      <div className="grid grid-cols-1 gap-8">
                        {[
                          { title: 'MM LinkedIn', icon: Linkedin, metrics: MM_LINKEDIN_METRICS, raw: asDashboardRecord(mmData?.linkedin), rawPrev: asDashboardRecord(prevMmData?.linkedin), mtd: monthMmAgg.linkedin, derive: true },
                          { title: 'MM Instagram', icon: Instagram, metrics: MM_INSTAGRAM_METRICS, raw: asDashboardRecord(mmData?.instagram), rawPrev: asDashboardRecord(prevMmData?.instagram), mtd: monthMmAgg.instagram },
                          { title: 'Website Analytics', icon: Globe, metrics: MM_WEBSITE_METRICS, raw: asDashboardRecord(mmData?.website), rawPrev: asDashboardRecord(prevMmData?.website), mtd: monthMmAgg.website },
                          { title: 'SEO', icon: Search, metrics: MM_SEO_METRICS, raw: asDashboardRecord(mmData?.website), rawPrev: asDashboardRecord(prevMmData?.website), mtd: monthMmAgg.website },
                          { title: 'Other Channels', icon: MessageSquare, metrics: MM_OTHER_METRICS, raw: { ...asDashboardRecord(mmData?.quora), ...asDashboardRecord(mmData?.reddit) }, rawPrev: { ...asDashboardRecord(prevMmData?.quora), ...asDashboardRecord(prevMmData?.reddit) }, mtd: { ...monthMmAgg.quora, ...monthMmAgg.reddit } },
                          { title: 'Ads Performance', icon: TrendingUp, metrics: MM_ADS_METRICS, raw: asDashboardRecord((mmData as any)?.ads), rawPrev: asDashboardRecord((prevMmData as any)?.ads), mtd: monthMmAgg.ads },
                          { title: 'Video Pipeline', icon: Mic, metrics: MM_VIDEO_METRICS, raw: asDashboardRecord((mmData as any)?.video_pipeline), rawPrev: asDashboardRecord((prevMmData as any)?.video_pipeline), mtd: monthMmAgg.video_pipeline },
                          { title: 'Aha Moments', icon: Sparkles, metrics: MM_AHA_METRICS, raw: asDashboardRecord((mmData as any)?.aha_moments), rawPrev: asDashboardRecord((prevMmData as any)?.aha_moments), mtd: monthMmAgg.aha_moments },
                        ].map(ch => renderCompanyBlock({
                          key: ch.title,
                          title: ch.title,
                          icon: ch.icon,
                          metrics: ch.metrics,
                          // LinkedIn's total impressions/average are derived at read time
                          // (legacy weeks stored a split), so show the derived values.
                          current: isMonthlyView ? ch.mtd : (ch.derive ? withLinkedInImpressionTotals(ch.raw) : ch.raw),
                          prev: isMonthlyView ? null : (ch.derive ? withLinkedInImpressionTotals(ch.rawPrev) : ch.rawPrev),
                          mtd: ch.mtd,
                          highs: mmLifetimeHighs,
                          // MM targets now use the shared targets table (weekly + monthly),
                          // just like TJ and Sales. Keep legacy inline values as a fallback
                          // only when no configured target exists.
                          targetSource: undefined,
                          notes: ch.title === 'SEO' ? mmMetricNotes('website', ch.metrics) : undefined,
                        }))}
                      </div>
                    ) : (
                      <Card className="border border-dashed py-12 flex flex-col items-center justify-center bg-muted/5">
                        <p className="text-sm font-bold text-muted-foreground uppercase tracking-widest">No company content data submitted for this week</p>
                        <Button asChild variant="link" className="text-gold font-bold mt-2">
                          <Link to="/mm-content">Go to MM Content Entry →</Link>
                        </Button>
                      </Card>
                    )}
                  </>
                )}
              </div>

              {/* SECTION: GROWTH INITIATIVES */}
              <div className="space-y-4">
                <SectionHeader title="Growth Initiatives" id="growth-initiatives" icon={Rocket} />
                {!collapsedSections.has('growth-initiatives') && (
                  <GrowthInitiativesBoard compact externalProfiles={profiles} />
                )}
              </div>

              {/* SECTION: MYNTMORE PROCESSES */}
              <div className="space-y-4">
                <SectionHeader title="Myntmore Processes" id="processes" icon={LayoutDashboard} />
                {!collapsedSections.has('processes') && (
                  <Card className="overflow-hidden border shadow-sm">
                    {processesData.length === 0 ? (
                      <p className="p-6 text-sm italic text-muted-foreground">No active processes found.</p>
                    ) : (
                      <div className="divide-y">
                        {processesData
                          .slice()
                          .sort((a, b) => ({ high: 0, medium: 1, low: 2 }[a.priority || 'medium'] ?? 1) - ({ high: 0, medium: 1, low: 2 }[b.priority || 'medium'] ?? 1) || a.title.localeCompare(b.title))
                          .map(p => {
                          const update = processesUpdates.find(u => u.process_id === p.id)
                          const expanded = expandedProcesses.has(p.id)
                          const owner = profiles.find(person => person.id === p.owner_id)?.full_name || 'Unassigned'
                          const priorityClass = p.priority === 'high'
                            ? 'border-red-200 bg-red-50 text-red-700'
                            : p.priority === 'low'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : 'border-amber-200 bg-amber-50 text-amber-700'
                          return (
                            <div key={p.id} className="transition-colors hover:bg-muted/10">
                              <button
                                type="button"
                                onClick={() => setExpandedProcesses(current => {
                                  const next = new Set(current)
                                  if (next.has(p.id)) next.delete(p.id)
                                  else next.add(p.id)
                                  return next
                                })}
                                aria-expanded={expanded}
                                className="flex w-full items-center justify-between gap-4 p-4 text-left"
                              >
                                <div className="flex min-w-0 items-center gap-3">
                                  <div className={`h-2.5 w-2.5 shrink-0 rounded-full ${update ? 'bg-emerald-500' : 'bg-amber-400'}`} />
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="truncate text-sm font-black">{p.title}</span>
                                      <Badge variant="outline" className={`text-[9px] font-black uppercase ${priorityClass}`}>{p.priority || 'medium'}</Badge>
                                      {p.category && <Badge variant="secondary" className="text-[9px] font-bold">{p.category}</Badge>}
                                    </div>
                                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-medium text-muted-foreground">
                                      <span className="flex items-center gap-1"><Users className="h-3 w-3" /> {owner}</span>
                                      <span className={update ? 'text-emerald-600' : 'text-amber-600'}>{update ? 'Updated for selected week' : 'Awaiting weekly update'}</span>
                                    </div>
                                  </div>
                                </div>
                                <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${expanded ? 'rotate-180' : ''}`} />
                              </button>

                              {expanded && (
                                <div className="grid gap-4 border-t bg-muted/20 px-4 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
                                  <div>
                                    <div className="mb-1 text-[10px] font-black uppercase tracking-widest text-muted-foreground">Process definition</div>
                                    <p className="text-sm leading-relaxed text-foreground">{p.description || 'No process description has been added yet.'}</p>
                                  </div>
                                  <div className="rounded-lg border bg-background p-3">
                                    <div className="mb-1 flex items-center justify-between gap-3">
                                      <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Weekly progress</span>
                                      <span className="text-[10px] text-muted-foreground">{getWeekLabel(displayWeek)}</span>
                                    </div>
                                    <p className={`whitespace-pre-wrap text-sm leading-relaxed ${update ? 'text-foreground' : 'italic text-muted-foreground'}`}>
                                      {update?.update_text || 'No update has been entered for this week.'}
                                    </p>
                                  </div>
                                </div>
                              )}
                            </div>
                          )
                        })}
                        <div className="flex justify-end bg-muted/10 p-3">
                          <Button asChild variant="outline" size="sm" className="h-8 text-xs font-bold">
                            <Link to="/processes">Open Processes Workspace <ArrowRight className="ml-1.5 h-3.5 w-3.5" /></Link>
                          </Button>
                        </div>
                      </div>
                    )}
                  </Card>
                )}
              </div>

              {/* SECTION: TEAM SUBMISSION STATUS */}
              <div className="space-y-4">
                <SectionHeader title="Team Submission Status" id="team" icon={Users} />
                {!collapsedSections.has('team') && (
                  <Card className="border shadow-sm divide-y">
                      {teamSubmissionStatus.map(p => (
                          <div key={p.name} className="flex items-center justify-between p-4 hover:bg-muted/10 transition-colors">
                              <div className="space-y-1">
                                  <p className="text-sm font-black">{p.name}</p>
                                  <p className="text-[10px] text-muted-foreground font-medium truncate max-w-md">{p.clients}</p>
                              </div>
                              <div className="flex items-center gap-3">
                                  <span className="text-[10px] font-bold text-muted-foreground">{p.submittedCount}/{p.totalCount} submitted</span>
                                  {p.status === 'all' ? (
                                      <Badge className="bg-status-on/10 text-status-on border-none font-bold gap-1">
                                          <CheckCircle2 className="w-3 h-3" /> ✓ All submitted
                                      </Badge>
                                  ) : p.status === 'partial' ? (
                                      <Badge className="bg-status-risk/10 text-status-risk border-none font-bold gap-1">
                                          <AlertTriangle className="w-3 h-3" /> ⚠️ Partial
                                      </Badge>
                                  ) : (
                                      <Badge className="bg-status-off/10 text-status-off border-none font-bold gap-1">
                                          <AlertCircle className="w-3 h-3" /> ✗ None
                                      </Badge>
                                  )}
                              </div>
                          </div>
                      ))}
                  </Card>
                )}
              </div>

              {/* SECTION: OPEN ACTIONABLES */}
              <div className="space-y-4">
                <SectionHeader title="Open Actionables" id="actionables" icon={CheckCircle2} />
                {!collapsedSections.has('actionables') && (
                  <Card className="border shadow-sm p-6 bg-card relative">
                      <div className="space-y-4">
                          {actionablesByClient.map(c => (
                              <div key={c.id} className="flex justify-between items-center group border-b pb-3 last:border-0 last:pb-0">
                                  <span className="font-bold text-sm group-hover:text-gold transition-colors">{c.name}</span>
                                  <div className="flex items-center gap-3">
                                      {c.carriedForward > 0 && <span className="text-[10px] text-red-500 font-bold italic">({c.carriedForward} carried forward)</span>}
                                      <span className="w-6 h-6 rounded-full bg-gold/10 text-gold flex items-center justify-center text-xs font-black">{c.count}</span>
                                  </div>
                              </div>
                          ))}
                          {actionablesByClient.length === 0 && (
                              <div className="py-10 text-center italic text-muted-foreground">All clear! No open actionables.</div>
                          )}
                      </div>
                      <Button asChild variant="ghost" size="sm" className="absolute top-2 right-2 text-[10px] font-black h-7">
                          <Link to="/actionables">View All →</Link>
                      </Button>
                  </Card>
                )}
              </div>
            </div>
          </main>
          {editingCampaign && (
            <EditCampaignModal
              campaign={editingCampaign}
              onSave={() => {
                loadAllDashboardData(displayWeek)
              }}
              onClose={() => setEditingCampaign(null)}
            />
          )}
    </div>
  )
}

function DashboardCampaignsSection({ clientId, displayWeek, onEditCampaign }: { clientId: string, displayWeek: string, onEditCampaign: (c: any) => void }) {
  const [activeCampaigns, setActiveCampaigns] = useState<any[]>([])
  const [pausedCampaigns, setPausedCampaigns] = useState<any[]>([])
  const [completedCampaigns, setCompletedCampaigns] = useState<any[]>([])
  const [campaignTab, setCampaignTab] = useState<'active' | 'paused' | 'completed'>('active')
  const monthWeeks = getWeeksInSameMonth(displayWeek)

  const enrich = async (data: any[]) => {
    const weekStarts = monthWeeks.map((w: any) => w.weekStart)
    const { data: cdata } = await supabase
      .from('campaign_weekly_data')
      .select('*')
      .eq('client_id', clientId)
      .in('campaign_id', data.map(c => c.id))
    const visibleWeekSet = new Set(weekStarts)
    return data.map(c => {
      const byWeek: Record<string, any> = {}
      const allWeeks = cdata?.filter(r => r.campaign_id === c.id) ?? []
      allWeeks.filter(r => visibleWeekSet.has(r.week_start)).forEach(r => { byWeek[r.week_start] = r })
      return { ...c, byWeek, allWeeks }
    })
  }

  const load = async () => {
    const { data: allData } = await supabase
      .from('campaigns')
      .select('*')
      .eq('client_id', clientId)
      .order('created_at', { ascending: true })

    if (!allData) return

    const active = allData.filter(c => c.status === 'active')
    const paused = allData.filter(c => c.status === 'paused')
    const completed = allData.filter(c => c.status === 'completed')

    const [enrichedActive, enrichedPaused, enrichedCompleted] = await Promise.all([
      active.length ? enrich(active) : Promise.resolve([]),
      paused.length ? enrich(paused) : Promise.resolve([]),
      completed.length ? enrich(completed) : Promise.resolve([]),
    ])

    setActiveCampaigns(enrichedActive)
    setPausedCampaigns(enrichedPaused)
    setCompletedCampaigns(enrichedCompleted)
  }

  useEffect(() => { load() }, [clientId, displayWeek])

  if (activeCampaigns.length === 0 && pausedCampaigns.length === 0 && completedCampaigns.length === 0) return null

  const displayed = campaignTab === 'active' ? activeCampaigns : campaignTab === 'paused' ? pausedCampaigns : completedCampaigns

  return (
    <div className="mt-8 border-t pt-8">
      <div className="flex items-center justify-between pb-4">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-gold" />
          <h4 className="text-xs font-black uppercase tracking-widest">Campaigns</h4>
        </div>
        <div className="flex gap-1">
          <button
            onClick={() => setCampaignTab('active')}
            className={`px-3 py-1 rounded text-xs font-bold border transition-colors ${
              campaignTab === 'active'
                ? 'bg-gold text-black border-gold'
                : 'bg-background border-border text-muted-foreground hover:border-gold hover:text-foreground'
            }`}
          >
            Active {activeCampaigns.length > 0 && `(${activeCampaigns.length})`}
          </button>
          <button
            onClick={() => setCampaignTab('completed')}
            className={`px-3 py-1 rounded text-xs font-bold border transition-colors ${
              campaignTab === 'completed'
                ? 'bg-gold text-black border-gold'
                : 'bg-background border-border text-muted-foreground hover:border-gold hover:text-foreground'
            }`}
          >
            Completed {completedCampaigns.length > 0 && `(${completedCampaigns.length})`}
          </button>
          <button
            onClick={() => setCampaignTab('paused')}
            className={`px-3 py-1 rounded text-xs font-bold border transition-colors ${
              campaignTab === 'paused'
                ? 'bg-gold text-black border-gold'
                : 'bg-background border-border text-muted-foreground hover:border-gold hover:text-foreground'
            }`}
          >
            Paused {pausedCampaigns.length > 0 && `(${pausedCampaigns.length})`}
          </button>
        </div>
      </div>
      {displayed.length === 0 ? (
        <p className="text-xs text-muted-foreground py-4">No {campaignTab} campaigns.</p>
      ) : (
        <div className="space-y-4">
          {displayed.map(c => (
            <CampaignMonthTable
              key={c.id}
              campaign={c}
              monthWeeks={monthWeeks}
              onEdit={onEditCampaign}
              onWeekSaved={load}
            />
          ))}
        </div>
      )}
    </div>
  )
}
