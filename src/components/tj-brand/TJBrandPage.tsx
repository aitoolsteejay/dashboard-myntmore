import React, { useState, useEffect, useMemo } from 'react'
import { supabase } from "@/integrations/supabase/client"
import { useAuth } from "@/lib/auth"
import { Card, CardContent } from "@/components/ui/card"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toast } from "sonner"
import {
  History,
  Check,
  Save,
  Loader2,
  Instagram,
  Youtube,
  Mic,
  Video,
  Music2,
  Trophy,
  Sparkles
} from "lucide-react"
import { CompanyMetric, TJ_TIKTOK_METRICS, TJ_AHA_METRICS } from "@/data/company_metrics"
import { useEffectiveTjMetrics } from "@/hooks/useEffectiveTjMetrics"
import { BackButton } from "@/components/ui/BackButton"
import { getWeekOptions, getWeekEnd, getWeekLabel } from "@/utils/weekUtils"
import { useWorkspace } from "@/lib/workspace"
import { formatWeekDate } from "@/utils/dateUtils"
import { useAutoSave } from "@/hooks/useAutoSave"
import { SaveIndicator } from "@/components/ui/SaveIndicator"
import { fetchTJLifetimeHighs, TJLifetimeHighs } from "@/utils/tjHighScores"

export function TJPersonalBrandPage({ embedded }: { embedded?: boolean } = {}) {
  const { user } = useAuth()
  const [activeTab, setActiveTab] = useState('instagram')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const weekOptions = useMemo(() => getWeekOptions(12), [])
  const { selectedWeek, setSelectedWeek } = useWorkspace()

  // Static catalog + any admin-defined custom metrics per channel (Settings ->
  // TJ Channels -> Custom Metrics). `newsletter` here is sourced from the
  // 'email_newsletter' DB channel/column — this page's internal form-section
  // key for that channel is 'newsletter_podcast' (a naming holdover), so it's
  // mapped explicitly at each of this hook's four render call sites below.
  const { instagram: instagramMetrics, youtube: youtubeMetrics, newsletter: newsletterMetrics, video: videoMetrics } = useEffectiveTjMetrics()

  // Lifetime high (all-time best week) per metric — see fetchTJLifetimeHighs for why
  // this is computed on the fly rather than read from a stored table.
  const [lifetimeHighs, setLifetimeHighs] = useState<TJLifetimeHighs>({})

  useEffect(() => {
    fetchTJLifetimeHighs().then(setLifetimeHighs)
  }, [])

  const { triggerSave, flushPendingSave, retrySave, saveStatus, lastSaved } = useAutoSave({
    table: 'tj_weekly_data',
    matchColumns: { week_start: selectedWeek },
    debounceMs: 1500,
    onSaveSuccess: () => { fetchTJLifetimeHighs().then(setLifetimeHighs) }
  })

  const [formData, setFormData] = useState<any>({
    instagram: {},
    youtube: {},
    tiktok: {},
    newsletter_podcast: {},
    video_pipeline: {},
    aha_moments: {}
  })
  const fetchRequestRef = React.useRef(0)

  const handleWeekChange = async (week: string) => {
    const saved = await flushPendingSave()
    if (!saved) {
      toast.error('Could not save the current week. Retry before switching weeks.')
      return
    }
    setSelectedWeek(week)
  }

  const [channelOwners, setChannelOwners] = useState<Record<string, string>>({})

  useEffect(() => {
    const fetchAssignments = async () => {
      // Fetch channel assignments (just the IDs)
      const { data: assignments } = await supabase
        .from('tj_channel_assignments')
        .select('channel, owner_id')

      // Fetch all profiles for lookup
      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, full_name')

      // Build map: channel -> owner_name
      const ownerMap: Record<string, string> = {}
      const profileMap = new Map((profiles ?? []).map(p => [p.id, p.full_name]))

      assignments?.forEach(a => {
        const ownerName = a.owner_id ? profileMap.get(a.owner_id) : null
        ownerMap[a.channel] = ownerName ?? 'Unassigned'
      })
      setChannelOwners(ownerMap)
    }
    fetchAssignments()
  }, [])

  useEffect(() => {
    fetchWeeklyData()
  }, [selectedWeek])

  const fetchWeeklyData = async () => {
    const requestId = ++fetchRequestRef.current
    const requestedWeek = selectedWeek
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from('tj_weekly_data')
        .select('*')
        .eq('week_start', requestedWeek)
        .maybeSingle()

      if (error) throw error
      // A slower response for the previous week must never replace the form
      // after the user has already selected a different week.
      if (requestId !== fetchRequestRef.current) return
      
      if (data) {
        const row = data as any
        setFormData({
          instagram: row.instagram || {},
          youtube: row.youtube || {},
          tiktok: row.tiktok || {},
          newsletter_podcast: row.email_newsletter || {},
          video_pipeline: row.video_pipeline || {},
          aha_moments: row.aha_moments || {}
        })
      } else {
        setFormData({
          instagram: {},
          youtube: {},
          tiktok: {},
          newsletter_podcast: {},
          video_pipeline: {},
          aha_moments: {}
        })
      }
    } catch (error: any) {
      if (requestId === fetchRequestRef.current) toast.error(error.message)
    } finally {
      if (requestId === fetchRequestRef.current) setLoading(false)
    }
  }

  const updateMetric = (section: string, id: string, fieldOrValue: any, possibleValue?: any) => {
    const field = possibleValue !== undefined ? fieldOrValue : 'value'
    const val = possibleValue !== undefined ? possibleValue : fieldOrValue
    if (!selectedWeek) {
      toast.error('Please select a week first.')
      return
    }
    setFormData((prev: any) => {
      let updatedSection = {
        ...prev[section],
        [id]: { ...(prev[section][id] || {}), [field]: val }
      }

      // TJI04 ("Total Posts") is rendered as a read-only sum of the carousels (TJI02) and reels
      // (TJI03) — stories (TJI01) are not posts and are NOT counted (see renderMetricCard's
      // 'auto-calc' branch below). It was never
      // actually written to formData/saved — every other reader (the
      // dashboard, CSV export) read it back as permanently blank. Persist it
      // alongside whichever of its inputs just changed.
      if (section === 'instagram') {
        const total = (parseFloat(updatedSection.TJI02?.value) || 0)
          + (parseFloat(updatedSection.TJI03?.value) || 0)
        updatedSection = { ...updatedSection, TJI04: { ...(updatedSection.TJI04 || {}), value: total } }
      }

      const updated = { ...prev, [section]: updatedSection }

      const weekInfo = weekOptions.find(w => w.weekStart === selectedWeek)

      // Save only the channel being edited. Sending every channel here allows a
      // stale browser tab (or another channel owner) to overwrite newer YouTube,
      // Instagram, newsletter, or pipeline data with its older local snapshot.
      const channelPayload = section === 'instagram'
        ? { instagram: updated.instagram }
        : section === 'youtube'
          ? { youtube: updated.youtube }
        : section === 'tiktok'
          ? { tiktok: updated.tiktok }
        : section === 'aha_moments'
          ? { aha_moments: updated.aha_moments }
          : section === 'newsletter_podcast'
            // Spread whatever keys are actually in formData instead of hand-listing
            // each TJP## id — the previous hardcoded list silently dropped any
            // newsletter/podcast metric added to company_metrics.ts after this was
            // written from ever being saved (it would render, if unfiltered below,
            // but always read back blank).
            ? { email_newsletter: { ...updated.newsletter_podcast } }
            : { video_pipeline: updated.video_pipeline }

      triggerSave({
        week_end: weekInfo?.weekEnd || getWeekEnd(selectedWeek),
        week_label: weekInfo?.label || getWeekLabel(selectedWeek),
        ...channelPayload,
        submitted_by: user?.id
      })

      return updated
    })
  }

  const renderMetricCard = (section: string, metric: CompanyMetric) => {
    const data = formData[section][metric.id] || { value: '' }
    const lifetimeHigh = lifetimeHighs[metric.id]

    // Auto-calc for Total Posts
    if (metric.id === 'TJI04' && section === 'instagram') {
        // Carousels + reels only — stories are not counted as posts.
        const total = (parseFloat(formData.instagram.TJI02?.value) || 0) +
                      (parseFloat(formData.instagram.TJI03?.value) || 0)
        return (
            <Card key={metric.id} className="border-2 border-gold/20 bg-gold-soft/5">
                <CardContent className="p-4 space-y-3">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground">{metric.name}</Label>
                    <div className="text-3xl font-black text-gold">{total}</div>
                </CardContent>
            </Card>
        )
    }

    if (metric.type === 'textarea') {
      return (
        <Card key={metric.id} className="border-2 border-border/50 md:col-span-2 lg:col-span-2">
          <CardContent className="p-4 space-y-3">
            <Label className="text-[10px] font-black uppercase text-muted-foreground">{metric.name}</Label>
            <Textarea
              value={data.value ?? ''}
              onChange={e => updateMetric(section, metric.id, 'value', e.target.value)}
              placeholder="Enter details..."
              className="min-h-[100px] resize-y"
            />
          </CardContent>
        </Card>
      )
    }

    const targetVal = data.target ?? (metric.id === 'TJT01' ? formData.tiktok?.TJT02?.value : undefined) ?? ''

    return (
      <Card key={metric.id} className="border-2 border-border/50">
        <CardContent className="p-4 space-y-3">
          <Label className="text-[10px] font-black uppercase text-muted-foreground">{metric.name}</Label>
          <div className="relative">
            <Input
              type="number"
              value={data.value ?? ''}
              onChange={e => updateMetric(section, metric.id, 'value', e.target.value)}
              className="h-12 text-2xl font-black pr-8"
            />
            {(metric.unit || metric.type === 'percentage') && <span className="absolute right-3 top-1/2 -translate-y-1/2 font-bold text-muted-foreground">{metric.unit || '%'}</span>}
          </div>
          {metric.hasTarget && (
            <div className="flex gap-2 pt-2 border-t border-border/30">
              <div className="flex-1 space-y-1">
                <Label className="text-[9px] uppercase font-bold opacity-50">Target</Label>
                <Input
                  type="number"
                  value={targetVal}
                  onChange={e => updateMetric(section, metric.id, 'target', e.target.value)}
                  className="h-8 text-xs font-bold"
                />
              </div>
            </div>
          )}
          {metric.hasNote && (
            <div className="space-y-1 pt-2 border-t border-border/30">
              <Label className="text-[9px] uppercase font-bold opacity-50">Note (optional)</Label>
              <Textarea
                value={data.note || ''}
                onChange={e => updateMetric(section, metric.id, 'note', e.target.value)}
                placeholder="Add context..."
                className="text-xs min-h-[60px]"
              />
            </div>
          )}
          {lifetimeHigh && (
            <div className="flex items-center gap-1 text-[11px] text-gold font-bold pt-1 border-t border-border/30">
              <Trophy className="w-3 h-3" />
              <span>{lifetimeHigh.value}</span>
              <span className="opacity-60 font-normal">· {formatWeekDate(lifetimeHigh.week)}</span>
            </div>
          )}
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        {!embedded && <BackButton to="/dashboard" label="Back to Dashboard" />}
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-tight text-muted-foreground bg-muted/30 px-3 py-1.5 rounded-full">
            <Instagram className="w-3 h-3 text-gold" />
            <span>TJ Personal Brand</span>
            <span className="text-foreground ml-2">Tejas Jhaveri</span>
        </div>
      </div>

      <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-card p-6 rounded-xl border shadow-sm">
        <div>
          <h1 className="text-3xl font-black tracking-tight">TJ PERSONAL BRAND</h1>
          <p className="text-muted-foreground font-medium">Tracking growth and content performance.</p>
        </div>
        <div className="flex flex-col gap-1 min-w-[240px]">
          <Label className="text-[10px] uppercase font-bold text-muted-foreground ml-1">Select Week</Label>
          <Select value={selectedWeek} onValueChange={handleWeekChange}>
            <SelectTrigger className="bg-background font-bold h-11">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {weekOptions.map(w => <SelectItem key={w.weekStart} value={w.weekStart}>{w.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </header>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TabsList className="bg-muted/50 p-1 h-auto grid grid-cols-6 max-w-4xl">
          <TabsTrigger value="instagram" className="py-2.5 font-bold data-[state=active]:bg-gold data-[state=active]:text-black gap-2">
            <Instagram className="w-4 h-4" /> Instagram
          </TabsTrigger>
          <TabsTrigger value="youtube" className="py-2.5 font-bold data-[state=active]:bg-gold data-[state=active]:text-black gap-2">
            <Youtube className="w-4 h-4" /> YouTube
          </TabsTrigger>
          <TabsTrigger value="tiktok" className="py-2.5 font-bold data-[state=active]:bg-gold data-[state=active]:text-black gap-2">
            <Music2 className="w-4 h-4" /> TikTok
          </TabsTrigger>
          <TabsTrigger value="podcast" className="py-2.5 font-bold data-[state=active]:bg-gold data-[state=active]:text-black gap-2">
            <Mic className="w-4 h-4" /> Newsletter
          </TabsTrigger>
          <TabsTrigger value="pipeline" className="py-2.5 font-bold data-[state=active]:bg-gold data-[state=active]:text-black gap-2">
            <Video className="w-4 h-4" /> Video Pipeline
          </TabsTrigger>
          <TabsTrigger value="aha" className="py-2.5 font-bold data-[state=active]:bg-gold data-[state=active]:text-black gap-2">
            <Sparkles className="w-4 h-4" /> Aha Moments
          </TabsTrigger>
        </TabsList>
        
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          marginBottom: '20px',
          padding: '8px 12px',
          background: '#F9F9F9',
          borderRadius: '6px',
          fontSize: '13px'
        }}>
          <span style={{ color: '#999' }}>Managed by:</span>
          <span style={{
            fontWeight: '600',
            color: '#000',
            background: '#FFC947',
            padding: '2px 10px',
            borderRadius: '20px',
            fontSize: '12px'
          }}>
            {channelOwners[activeTab === 'pipeline' ? 'video_pipeline' : activeTab === 'podcast' ? 'email_newsletter' : activeTab] ?? 'Unassigned'}
          </span>
          {user && (
            <a
              href="/settings"
              style={{ fontSize: '11px', color: '#999', marginLeft: 'auto', textDecoration: 'underline' }}
            >
              Change in Settings
            </a>
          )}
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-4">
            <Loader2 className="w-10 h-10 animate-spin text-gold" />
            <p className="text-muted-foreground font-medium">Fetching brand records...</p>
          </div>
        ) : (
          <div className="space-y-8">
            <TabsContent value="instagram" className="mt-0">
                <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4">
                    {instagramMetrics.map(m => renderMetricCard('instagram', m))}
                </div>
            </TabsContent>
            <TabsContent value="youtube" className="mt-0">
                <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4">
                    {youtubeMetrics.map(m => renderMetricCard('youtube', m))}
                </div>
            </TabsContent>
            <TabsContent value="tiktok" className="mt-0">
                <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4">
                    {TJ_TIKTOK_METRICS.map(m => renderMetricCard('tiktok', m))}
                </div>
            </TabsContent>
            <TabsContent value="podcast" className="mt-0 space-y-6">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-3 border-b pb-1">Email Newsletter</p>
                  <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4">
                    {/* Renders every metric in the effective list (standard catalog +
                        this channel's custom metrics, not a hardcoded id allowlist,
                        which used to silently exclude any newsletter metric added later). */}
                    {newsletterMetrics.map(m => renderMetricCard('newsletter_podcast', m))}
                  </div>
                </div>
            </TabsContent>
            <TabsContent value="pipeline" className="mt-0">
                <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4">
                    {videoMetrics.map(m => renderMetricCard('video_pipeline', m))}
                </div>
            </TabsContent>
            <TabsContent value="aha" className="mt-0">
                <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4">
                    {TJ_AHA_METRICS.map(m => renderMetricCard('aha_moments', m))}
                </div>
            </TabsContent>

<div className="flex justify-end gap-3 py-6 border-t">
              <div className="flex items-center">
                <SaveIndicator status={saveStatus} lastSaved={lastSaved} onRetry={retrySave} />
              </div>
            </div>
          </div>
        )}
      </Tabs>
    </div>
  )
}
