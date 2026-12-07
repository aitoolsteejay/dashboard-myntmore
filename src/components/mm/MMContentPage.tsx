import React, { useState, useEffect, useMemo } from 'react'
import { supabase } from "@/integrations/supabase/client"
import { useAuth } from "@/lib/auth"
import { Card, CardContent } from "@/components/ui/card"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "sonner"
import {
  History,
  Check,
  Save,
  Loader2,
  Linkedin,
  Instagram,
  Globe,
  PlusCircle,
  TrendingUp,
  Search,
  Trophy,
  Video,
  Sparkles
} from "lucide-react"
import {
  MM_LINKEDIN_METRICS,
  MM_INSTAGRAM_METRICS,
  MM_WEBSITE_METRICS,
  MM_SEO_METRICS,
  MM_OTHER_METRICS,
  MM_ADS_METRICS,
  MM_VIDEO_METRICS,
  MM_AHA_METRICS,
  CompanyMetric
} from "@/data/company_metrics"
import { BackButton } from "@/components/ui/BackButton"
import { getWeekOptions, getWeekEnd, getWeekLabel } from "@/utils/weekUtils"
import { useWorkspace } from "@/lib/workspace"
import { useAutoSave } from "@/hooks/useAutoSave"
import { SaveIndicator } from "@/components/ui/SaveIndicator"
import { formatWeekDate } from "@/utils/dateUtils"
import { fetchMMLifetimeHighs, type MMLifetimeHighs } from "@/utils/mmHighScores"

export function MMContentPage({ embedded }: { embedded?: boolean } = {}) {
  const { user } = useAuth()
  const [activeTab, setActiveTab] = useState('linkedin')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  
  const weekOptions = useMemo(() => getWeekOptions(12), [])
  const { selectedWeek, setSelectedWeek } = useWorkspace()
  // All-time best week per metric (computed on the fly from every saved week), shown
  // as a trophy on each card — same as the TJ Personal Brand page.
  const [lifetimeHighs, setLifetimeHighs] = useState<MMLifetimeHighs>({})
  const refreshLifetimeHighs = () => { fetchMMLifetimeHighs().then(setLifetimeHighs).catch(err => console.error('MM highs failed:', err)) }
  useEffect(() => { refreshLifetimeHighs() }, [])

  // Channel owners live in tj_channel_assignments under 'mm_<channel>' keys.
  const [channelOwners, setChannelOwners] = useState<Record<string, string>>({})
  useEffect(() => {
    const loadOwners = async () => {
      const [{ data: assignments }, { data: profiles }] = await Promise.all([
        supabase.from('tj_channel_assignments').select('channel, owner_id').like('channel', 'mm_%'),
        supabase.from('profiles').select('id, full_name'),
      ])
      const names = new Map((profiles ?? []).map(p => [p.id, p.full_name]))
      const map: Record<string, string> = {}
      assignments?.forEach(a => { map[a.channel] = (a.owner_id ? names.get(a.owner_id) : null) ?? 'Unassigned' })
      setChannelOwners(map)
    }
    loadOwners()
  }, [])

  const { triggerSave, flushPendingSave, retrySave, saveStatus, lastSaved } = useAutoSave({
    table: 'mm_weekly_data',
    matchColumns: { week_start: selectedWeek },
    debounceMs: 1500,
    onSaveSuccess: () => refreshLifetimeHighs(),
    onSaveError: message => toast.error(`MM Content save failed: ${message}`),
  })

  const [formData, setFormData] = useState<any>({
    linkedin: {},
    instagram: {},
    website: {},
    quora: {},
    reddit: {},
    ads: {},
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

  useEffect(() => {
    fetchWeeklyData()
  }, [selectedWeek])

  const fetchWeeklyData = async () => {
    const requestId = ++fetchRequestRef.current
    const requestedWeek = selectedWeek
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from('mm_weekly_data')
        .select('*')
        .eq('week_start', requestedWeek)
        .maybeSingle()

      if (error) throw error
      if (requestId !== fetchRequestRef.current) return

      if (data) {
        const row = data as any
        setFormData({
          linkedin: row.linkedin || {},
          instagram: row.instagram || {},
          website: row.website || {},
          quora: row.quora || {},
          reddit: row.reddit || {},
          ads: row.ads || {},
          video_pipeline: row.video_pipeline || {},
          aha_moments: row.aha_moments || {}
        })
      } else {
        setFormData({
          linkedin: {},
          instagram: {},
          website: {},
          quora: {},
          reddit: {},
          ads: {},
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

  const updateMetric = (section: string, id: string, field: 'value' | 'target' | 'note', value: any) => {
    if (!selectedWeek) {
      toast.error('Please select a week first.')
      return
    }
    setFormData((prev: any) => {
      const updatedSection = {
        ...prev[section],
        [id]: { ...(prev[section][id] || {}), [field]: value }
      }
      if (section === 'linkedin' && field === 'value' && (id === 'MML02' || id === 'MML01')) {
        // MML12 ("Avg Impressions Per Post") is otherwise only ever computed
        // live at render time and never actually saved — persist it too so a
        // future reader that trusts the stored field (instead of recomputing,
        // the way every current reader carefully does) doesn't see a stale blank.
        const total = Number(updatedSection.MML02?.value || 0)
        const posts = Number(updatedSection.MML01?.value || 0)
        const avg = posts > 0 ? Math.round((total / posts) * 100) / 100 : 0
        updatedSection.MML12 = { ...(updatedSection.MML12 || {}), value: avg }
      }
      const updated = { ...prev, [section]: updatedSection }

      const weekInfo = weekOptions.find(w => w.weekStart === selectedWeek)

      triggerSave({
        week_end: weekInfo?.weekEnd || getWeekEnd(selectedWeek),
        week_label: weekInfo?.label || getWeekLabel(selectedWeek),
        [section]: updatedSection,
        submitted_by: user?.id
      })

      return updated
    })
  }

  const renderMetricCard = (section: string, metric: CompanyMetric) => {
    const data = formData[section][metric.id] || { value: '', target: '' }
    const lifetimeHigh = metric.type !== 'boolean' ? lifetimeHighs[metric.id] : undefined
    const isLinkedInAuto = section === 'linkedin' && metric.id === 'MML12'
    const totalImpressions = Number(formData.linkedin.MML02?.value || 0)
    const posts = Number(formData.linkedin.MML01?.value || 0)
    const autoValue = posts > 0 ? Math.round((totalImpressions / posts) * 100) / 100 : 0

    return (
      <Card key={metric.id} className="border-2 border-border/50">
        <CardContent className="p-4 space-y-3">
          <Label className="text-[10px] font-black uppercase text-muted-foreground">{metric.name}</Label>
          {metric.type === 'boolean' ? (
            <div className="flex h-12 items-center justify-between rounded-md border border-border/50 px-3">
              <span className="text-sm font-bold">{data.value === true ? 'Pass' : data.value === false ? 'Fail' : 'Not set'}</span>
              <Switch
                checked={data.value === true}
                onCheckedChange={checked => updateMetric(section, metric.id, 'value', checked)}
                className="data-[state=checked]:bg-gold"
              />
            </div>
          ) : (
            <div className="relative">
              {isLinkedInAuto ? (
                <div className="flex h-12 items-center justify-end rounded-md border border-gold/20 bg-gold-soft px-3 text-2xl font-black">{autoValue.toLocaleString('en-IN')}</div>
              ) : (
              <Input
                type="number"
                value={data.value}
                onChange={e => updateMetric(section, metric.id, 'value', e.target.value)}
                className="h-12 text-2xl font-black pr-8"
              />
              )}
              {(metric.unit || metric.type === 'percentage') && <span className="absolute right-3 top-1/2 -translate-y-1/2 font-bold text-muted-foreground">{metric.unit || '%'}</span>}
            </div>
          )}
          {metric.hasTarget && (
            <div className="flex gap-2 pt-2 border-t border-border/30">
              <div className="flex-1 space-y-1">
                <Label className="text-[9px] uppercase font-bold opacity-50">Target</Label>
                <Input
                  type="number"
                  value={data.target}
                  onChange={e => updateMetric(section, metric.id, 'target', e.target.value)}
                  className="h-8 text-xs font-bold"
                />
              </div>
            </div>
          )}
          {metric.hasNote && (
            <div className="space-y-1 pt-2 border-t border-border/30">
              <Label className="text-[9px] uppercase font-bold opacity-50">{metric.noteLabel ?? 'Note (optional)'}</Label>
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
              <span>{Number(lifetimeHigh.value).toLocaleString('en-IN')}</span>
              {lifetimeHigh.week && <span className="opacity-60 font-normal">· {formatWeekDate(lifetimeHigh.week)}</span>}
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
            <Globe className="w-3 h-3 text-gold" />
            <span>MM Company Content</span>
            <span className="text-foreground ml-2">Brand & Digital Presence</span>
        </div>
      </div>

      <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-card p-6 rounded-xl border shadow-sm">
        <div>
          <h1 className="text-3xl font-black tracking-tight">MM COMPANY CONTENT</h1>
          <p className="text-muted-foreground font-medium">Tracking Myntmore's brand growth and traffic.</p>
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
        <TabsList className="bg-muted/50 p-1 h-auto grid grid-cols-7 max-w-5xl">
          <TabsTrigger value="linkedin" className="py-2.5 font-bold data-[state=active]:bg-gold data-[state=active]:text-black gap-2">
            <Linkedin className="w-4 h-4" /> LinkedIn
          </TabsTrigger>
          <TabsTrigger value="instagram" className="py-2.5 font-bold data-[state=active]:bg-gold data-[state=active]:text-black gap-2">
            <Instagram className="w-4 h-4" /> Instagram
          </TabsTrigger>
          <TabsTrigger value="website" className="py-2.5 font-bold data-[state=active]:bg-gold data-[state=active]:text-black gap-2">
            <Globe className="w-4 h-4" /> Website
          </TabsTrigger>
          <TabsTrigger value="other" className="py-2.5 font-bold data-[state=active]:bg-gold data-[state=active]:text-black gap-2">
            <PlusCircle className="w-4 h-4" /> Other Channels
          </TabsTrigger>
          <TabsTrigger value="ads" className="py-2.5 font-bold data-[state=active]:bg-gold data-[state=active]:text-black gap-2">
            <TrendingUp className="w-4 h-4" /> Ads
          </TabsTrigger>
          <TabsTrigger value="video" className="py-2.5 font-bold data-[state=active]:bg-gold data-[state=active]:text-black gap-2">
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
            {channelOwners[`mm_${activeTab}`] ?? 'Unassigned'}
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
            <p className="text-muted-foreground font-medium">Fetching company records...</p>
          </div>
        ) : (
          <div className="space-y-8">
            <TabsContent value="linkedin" className="mt-0">
                <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4">
                    {MM_LINKEDIN_METRICS.map(m => renderMetricCard('linkedin', m))}
                </div>
            </TabsContent>
            <TabsContent value="instagram" className="mt-0">
                <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4">
                    {MM_INSTAGRAM_METRICS.map(m => renderMetricCard('instagram', m))}
                </div>
            </TabsContent>
            <TabsContent value="website" className="mt-0 space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4">
                    {MM_WEBSITE_METRICS.map(m => renderMetricCard('website', m))}
                </div>
                <div className="space-y-3">
                    <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-muted-foreground">
                        <Search className="w-3.5 h-3.5" /> SEO
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4">
                        {MM_SEO_METRICS.map(m => renderMetricCard('website', m))}
                    </div>
                </div>
            </TabsContent>
            <TabsContent value="other" className="mt-0 space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {/* Looked up by id, not array position — MM_OTHER_METRICS reordering
                        or growing used to silently reassign a metric to the wrong
                        channel's formData bucket (e.g. Medium's data landing in
                        `formData.reddit`) since these used to be indexed [0]/[1]/[2]. */}
                    {renderMetricCard('quora', MM_OTHER_METRICS.find(m => m.id === 'MMO01')!)}
                    {renderMetricCard('reddit', MM_OTHER_METRICS.find(m => m.id === 'MMO05')!)}
                    {renderMetricCard('quora', MM_OTHER_METRICS.find(m => m.id === 'MMO06')!)}
                </div>
            </TabsContent>
            <TabsContent value="ads" className="mt-0 space-y-6">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-3 border-b pb-1">Google Ads</p>
                  <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4">
                    {MM_ADS_METRICS.filter(m => ['MMA01','MMA03','MMA04','MMA09','MMA11'].includes(m.id)).map(m => renderMetricCard('ads', m))}
                  </div>
                </div>
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-3 border-b pb-1">Meta Ads</p>
                  <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4">
                    {MM_ADS_METRICS.filter(m => ['MMA06','MMA10','MMA12'].includes(m.id)).map(m => renderMetricCard('ads', m))}
                  </div>
                </div>
            </TabsContent>

            <TabsContent value="video" className="mt-0">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {MM_VIDEO_METRICS.map(m => renderMetricCard('video_pipeline', m))}
                </div>
            </TabsContent>
            <TabsContent value="aha" className="mt-0">
                <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4">
                    {MM_AHA_METRICS.map(m => renderMetricCard('aha_moments', m))}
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
