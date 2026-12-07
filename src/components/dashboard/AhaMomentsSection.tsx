import React, { useEffect, useMemo, useState } from 'react'
import { supabase } from '@/integrations/supabase/client'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import { Pencil, Check, X } from 'lucide-react'
import {
  AhaCategory,
  AhaScope,
  AHA_CATEGORY_LABELS,
  filterAhaMomentsForSection,
  getAhaMomentCategory,
  getAhaMomentMonth,
  getAhaMonthlyTarget,
  saveAhaMonthlyTarget,
} from '@/utils/ahaMoments'

const EMOJIS = ['🎉', '🚀', '⭐', '🏆', '💪', '🔥', '✅', '💡', '📈', '🎯']

function formatMonthLabel(month: string): string {
  if (!/^\d{4}-\d{2}$/.test(month)) return month
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

interface AhaMomentsSectionProps {
  scope: AhaScope
  clientId?: string
  title?: string
  month: string
  monthlyTargets?: any[]
  isAdmin?: boolean
  contentEnabled?: boolean
  leadgenEnabled?: boolean
  moments?: any[]
  onMomentCreated?: (row: any) => void
  onMomentDeleted?: (id: string) => void
  onTargetUpdated?: () => void
  className?: string
}

export function AhaMomentsSection({
  scope,
  clientId,
  title = 'Aha Moments',
  month,
  monthlyTargets: externalMonthlyTargets,
  isAdmin = false,
  contentEnabled = true,
  leadgenEnabled = true,
  moments: externalMoments,
  onMomentCreated,
  onMomentDeleted,
  onTargetUpdated,
  className,
}: AhaMomentsSectionProps) {
  const [localMoments, setLocalMoments] = useState<any[]>([])
  const [localMonthlyTargets, setLocalMonthlyTargets] = useState<any[]>([])
  const monthlyTargets = externalMonthlyTargets ?? localMonthlyTargets
  const [showForm, setShowForm] = useState(false)
  const [formTitle, setFormTitle] = useState('')
  const [description, setDescription] = useState('')
  const [emoji, setEmoji] = useState('🎉')
  const [saving, setSaving] = useState(false)
  const [periodFilter, setPeriodFilter] = useState<'month' | 'all'>('month')
  const [categoryFilter, setCategoryFilter] = useState<'all' | AhaCategory>('all')

  // Inline target editor state per category
  const [editingTargetCat, setEditingTargetCat] = useState<AhaCategory | null>(null)
  const [targetInput, setTargetInput] = useState('')
  const [savingTarget, setSavingTarget] = useState(false)
  const [localTargetOverrides, setLocalTargetOverrides] = useState<Partial<Record<AhaCategory, number>>>({})

  const enabledCategories = useMemo<AhaCategory[]>(() => {
    const list: AhaCategory[] = []
    if (contentEnabled) list.push('content')
    if (leadgenEnabled) list.push('leadgen')
    return list
  }, [contentEnabled, leadgenEnabled])

  const [category, setCategory] = useState<AhaCategory>(enabledCategories[0] ?? 'content')

  useEffect(() => {
    if (!enabledCategories.includes(category) && enabledCategories.length > 0) {
      setCategory(enabledCategories[0])
    }
  }, [enabledCategories, category])

  // Clear local optimistic target overrides when month or fresh targets arrive
  useEffect(() => {
    setLocalTargetOverrides({})
    setEditingTargetCat(null)
  }, [month, externalMonthlyTargets])

  // Fetch monthly targets independently when parent didn't pass them
  useEffect(() => {
    if (externalMonthlyTargets !== undefined || !month) return
    let query = supabase
      .from('targets')
      .select('*')
      .eq('target_type', 'monthly')
      .lte('period', month)
    if (scope === 'client' && clientId) {
      query = query.eq('client_id', clientId)
    } else {
      query = query.is('client_id', null)
    }
    query.then(({ data, error }) => {
      if (error) {
        console.error('Failed to load aha moment targets:', error)
        return
      }
      setLocalMonthlyTargets(data || [])
    })
  }, [externalMonthlyTargets, scope, clientId, month])

  // Fetch independently only if parent didn't pass bulk-loaded moments
  useEffect(() => {
    if (externalMoments !== undefined) return
    let query = supabase
      .from('aha_moments')
      .select('*')
      .order('created_at', { ascending: false })
    if (scope === 'client' && clientId) {
      query = query.eq('client_id', clientId)
    } else {
      query = query.eq('scope', scope).is('client_id', null)
    }
    query.then(({ data, error }) => {
      if (error) {
        console.error('Failed to load aha moments:', error)
        return
      }
      setLocalMoments(data || [])
    })
  }, [externalMoments, scope, clientId])

  const sectionMoments = useMemo(() => {
    const source = externalMoments !== undefined
      ? filterAhaMomentsForSection(externalMoments, scope, clientId)
      : localMoments
    return [...source].sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))
  }, [externalMoments, localMoments, scope, clientId])

  const monthMoments = useMemo(
    () => sectionMoments.filter(m => getAhaMomentMonth(m) === month),
    [sectionMoments, month]
  )

  const visibleMoments = useMemo(() => {
    const base = periodFilter === 'month' ? monthMoments : sectionMoments
    if (categoryFilter === 'all') return base
    return base.filter(m => getAhaMomentCategory(m) === categoryFilter)
  }, [periodFilter, categoryFilter, monthMoments, sectionMoments])

  if (enabledCategories.length === 0) return null

  const getTarget = (cat: AhaCategory): number =>
    localTargetOverrides[cat] ?? getAhaMonthlyTarget(monthlyTargets, scope, cat, month)

  const handleStartEditTarget = (cat: AhaCategory) => {
    setEditingTargetCat(cat)
    setTargetInput(String(getTarget(cat)))
  }

  const handleSaveTarget = async (cat: AhaCategory) => {
    const parsed = Number(targetInput)
    if (!Number.isFinite(parsed) || parsed < 0) {
      toast.error('Please enter a valid target (0 or higher).')
      return
    }
    setSavingTarget(true)
    try {
      await saveAhaMonthlyTarget({
        scope,
        clientId,
        category: cat,
        month,
        targetValue: Math.round(parsed),
      })
      setLocalTargetOverrides(prev => ({ ...prev, [cat]: Math.round(parsed) }))
      setEditingTargetCat(null)
      toast.success(`${AHA_CATEGORY_LABELS[cat]} Aha Moment target updated to ${Math.round(parsed)}/month`)
      onTargetUpdated?.()
    } catch (error: any) {
      toast.error(`Could not save target: ${error.message}`)
    } finally {
      setSavingTarget(false)
    }
  }

  const handlePost = async () => {
    if (!formTitle.trim()) return
    setSaving(true)
    const payload = {
      scope,
      client_id: scope === 'client' ? (clientId ?? null) : null,
      category,
      month,
      title: formTitle.trim(),
      description: description.trim() || null,
      emoji,
    }
    const { data, error } = await supabase
      .from('aha_moments')
      .insert(payload)
      .select()
      .single()
    setSaving(false)
    if (error) {
      if (
        error.code === '42703' ||
        error.code === 'PGRST204' ||
        /column|scope|category|month/i.test(error.message || '')
      ) {
        toast.error('Database migration required: run supabase/upgrade_aha_moments.sql in Supabase SQL Editor.')
      } else {
        toast.error(`Could not post aha moment: ${error.message}`)
      }
      return
    }
    if (data) {
      if (externalMoments !== undefined) {
        onMomentCreated?.(data)
      } else {
        setLocalMoments(prev => [data, ...prev])
      }
    }
    setFormTitle('')
    setDescription('')
    setEmoji('🎉')
    setShowForm(false)
    toast.success(`${AHA_CATEGORY_LABELS[category]} Aha moment posted!`)
  }

  const handleDelete = async (id: string) => {
    const { error } = await supabase.from('aha_moments').delete().eq('id', id)
    if (error) {
      toast.error(`Could not delete aha moment: ${error.message}`)
      return
    }
    if (externalMoments !== undefined) {
      onMomentDeleted?.(id)
    } else {
      setLocalMoments(prev => prev.filter(m => m.id !== id))
    }
  }

  const monthLabel = formatMonthLabel(month)

  return (
    <div className={cn('mt-6 border rounded-lg p-4 bg-amber-50/30 border-amber-200/60', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <h4 className="text-xs font-black uppercase tracking-widest flex items-center gap-1.5">
            🎉 {title}
          </h4>
          <Badge variant="outline" className="text-[10px] font-bold bg-white/80 border-amber-200">
            {monthLabel}
          </Badge>
        </div>
        <Button
          size="sm"
          variant="outline"
          className="h-7 text-xs gap-1.5 border-gold/40 hover:bg-gold/10"
          onClick={() => setShowForm(v => !v)}
        >
          {showForm ? '✕ Cancel' : '+ Post Moment'}
        </Button>
      </div>

      {/* Monthly Content vs Lead Gen Target Progress Cards */}
      <div className={cn('grid gap-3 mb-4', enabledCategories.length > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1')}>
        {enabledCategories.map(cat => {
          const count = monthMoments.filter(m => getAhaMomentCategory(m) === cat).length
          const target = getTarget(cat)
          const pct = target > 0 ? Math.min(Math.round((count / target) * 100), 100) : (count > 0 ? 100 : 0)
          const hit = target > 0 ? count >= target : count > 0
          const remaining = Math.max(target - count, 0)
          const isEditing = editingTargetCat === cat

          return (
            <div key={cat} className="rounded-lg border bg-white/90 p-3">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="text-[10px] font-black uppercase tracking-wide text-muted-foreground">
                  {AHA_CATEGORY_LABELS[cat]} Aha Moments
                </span>
                {isAdmin && !isEditing && (
                  <button
                    type="button"
                    onClick={() => handleStartEditTarget(cat)}
                    title="Edit monthly target"
                    className="inline-flex items-center gap-1 text-[10px] font-bold text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <Pencil className="w-2.5 h-2.5" />
                    Target: {target}/mo
                  </button>
                )}
                {!isAdmin && (
                  <span className="text-[10px] font-bold text-muted-foreground">
                    Target: {target}/mo
                  </span>
                )}
              </div>

              {isEditing ? (
                <div className="flex items-center gap-1.5 mb-2">
                  <input
                    type="number"
                    min={0}
                    value={targetInput}
                    onChange={e => setTargetInput(e.target.value)}
                    className="w-20 border rounded px-2 py-1 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-gold/40"
                    placeholder="2"
                  />
                  <span className="text-[11px] text-muted-foreground">/ month</span>
                  <button
                    type="button"
                    disabled={savingTarget}
                    onClick={() => handleSaveTarget(cat)}
                    className="ml-auto inline-flex items-center gap-0.5 rounded bg-gold px-2 py-1 text-[10px] font-black text-black hover:bg-gold/80"
                  >
                    <Check className="w-3 h-3" /> Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingTargetCat(null)}
                    className="inline-flex items-center rounded border px-1.5 py-1 text-[10px] text-muted-foreground hover:text-foreground"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <div className="flex items-baseline gap-1.5 mb-1.5">
                  <span className={cn('text-lg font-black', hit ? 'text-green-600' : count > 0 ? 'text-amber-600' : 'text-foreground')}>
                    {count}
                  </span>
                  <span className="text-xs text-muted-foreground">/ {target} this month</span>
                  {hit && (
                    <Badge className="ml-auto bg-green-100 text-green-700 hover:bg-green-100 border-none text-[10px] font-bold">
                      Target hit!
                    </Badge>
                  )}
                </div>
              )}

              <div className="h-1.5 rounded-full bg-muted overflow-hidden mb-1">
                <div
                  className={cn(
                    'h-full rounded-full transition-all',
                    hit ? 'bg-green-500' : count > 0 ? 'bg-amber-500' : 'bg-muted-foreground/30'
                  )}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <p className="text-[11px] font-semibold text-muted-foreground">
                {hit
                  ? `${count} posted in ${monthLabel}`
                  : `${remaining} more needed in ${monthLabel}`}
              </p>
            </div>
          )
        })}
      </div>

      {showForm && (
        <div className="mb-4 p-3 bg-white rounded-lg border space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground mr-1">Type:</span>
              {enabledCategories.map(cat => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={cn(
                    'px-2.5 py-1 rounded-md text-xs font-bold transition-all border',
                    category === cat
                      ? 'bg-gold text-black border-gold shadow-xs'
                      : 'bg-muted/30 text-muted-foreground border-border hover:text-foreground'
                  )}
                >
                  {AHA_CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>
            <span className="text-[10px] font-semibold text-muted-foreground">
              Month: {monthLabel}
            </span>
          </div>

          <div className="flex gap-1 flex-wrap">
            {EMOJIS.map(e => (
              <button
                key={e}
                type="button"
                onClick={() => setEmoji(e)}
                className={cn(
                  'text-lg p-1 rounded transition-all',
                  emoji === e ? 'bg-gold/20 ring-2 ring-gold/40' : 'hover:bg-muted'
                )}
              >
                {e}
              </button>
            ))}
          </div>

          <input
            placeholder={
              category === 'leadgen'
                ? 'Title - e.g. Booked call with Tier-1 ICP prospect!'
                : 'Title - e.g. Post crossed 20K impressions!'
            }
            value={formTitle}
            onChange={e => setFormTitle(e.target.value)}
            className="w-full border rounded-md px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-gold/40"
          />
          <textarea
            placeholder="Optional details…"
            value={description}
            onChange={e => setDescription(e.target.value)}
            rows={2}
            className="w-full border rounded-md px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-gold/40 resize-none"
          />
          <Button
            size="sm"
            className="bg-gold text-black hover:bg-gold/80 h-7 text-xs font-black"
            onClick={handlePost}
            disabled={saving || !formTitle.trim()}
          >
            {saving ? 'Posting…' : `Post ${AHA_CATEGORY_LABELS[category]} Moment`}
          </Button>
        </div>
      )}

      {/* Filter Pills */}
      {sectionMoments.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setPeriodFilter('month')}
              className={cn(
                'px-2 py-0.5 rounded text-[10px] font-bold transition-colors',
                periodFilter === 'month' ? 'bg-foreground text-background' : 'bg-white/70 text-muted-foreground hover:text-foreground border'
              )}
            >
              {monthLabel} ({monthMoments.length})
            </button>
            <button
              type="button"
              onClick={() => setPeriodFilter('all')}
              className={cn(
                'px-2 py-0.5 rounded text-[10px] font-bold transition-colors',
                periodFilter === 'all' ? 'bg-foreground text-background' : 'bg-white/70 text-muted-foreground hover:text-foreground border'
              )}
            >
              All ({sectionMoments.length})
            </button>
          </div>
          {enabledCategories.length > 1 && (
            <div className="flex items-center gap-1">
              {(['all', 'content', 'leadgen'] as const).map(cat => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={cn(
                    'px-2 py-0.5 rounded text-[10px] font-bold transition-colors',
                    categoryFilter === cat ? 'bg-gold text-black' : 'bg-white/70 text-muted-foreground hover:text-foreground border'
                  )}
                >
                  {cat === 'all' ? 'All Types' : AHA_CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {visibleMoments.length === 0 ? (
        <p className="text-xs text-muted-foreground italic">
          {sectionMoments.length === 0
            ? 'No aha moments posted yet.'
            : `No aha moments matching this filter for ${monthLabel}.`}
        </p>
      ) : (
        <div className="space-y-2">
          {visibleMoments.map(m => {
            const cat = getAhaMomentCategory(m)
            const momentMonth = getAhaMomentMonth(m)
            return (
              <div key={m.id} className="flex items-start gap-2 p-2.5 bg-white rounded-lg border">
                <span className="text-xl leading-none mt-0.5">{m.emoji || '🎉'}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-sm font-black leading-tight">{m.title}</p>
                    <span
                      className={cn(
                        'inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider',
                        cat === 'leadgen'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-blue-100 text-blue-800'
                      )}
                    >
                      {AHA_CATEGORY_LABELS[cat]}
                    </span>
                  </div>
                  {m.description && <p className="text-xs text-muted-foreground mt-0.5">{m.description}</p>}
                  <p className="text-[10px] text-muted-foreground mt-1">
                    {momentMonth ? `${formatMonthLabel(momentMonth)} · ` : ''}
                    {m.created_at
                      ? new Date(m.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDelete(m.id)}
                  title="Delete aha moment"
                  className="text-muted-foreground/40 hover:text-red-500 text-xs shrink-0 mt-0.5"
                >
                  ✕
                </button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
