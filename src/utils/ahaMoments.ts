import { supabase } from '@/integrations/supabase/client'
import { findTarget } from './targets'

export type AhaScope = 'client' | 'tj' | 'mm' | 'sales'
export type AhaCategory = 'content' | 'leadgen'

export const DEFAULT_AHA_MONTHLY_TARGET = 2

export const AHA_CATEGORY_LABELS: Record<AhaCategory, string> = {
  content: 'Content',
  leadgen: 'Lead Gen',
}

export const AHA_METRIC_IDS: Record<AhaScope, Record<AhaCategory, string>> = {
  client: { content: 'AHA_CONTENT', leadgen: 'AHA_LEADGEN' },
  tj: { content: 'TJ_AHA_CONTENT', leadgen: 'TJ_AHA_LEADGEN' },
  mm: { content: 'MM_AHA_CONTENT', leadgen: 'MM_AHA_LEADGEN' },
  sales: { content: 'SALES_AHA_CONTENT', leadgen: 'SALES_AHA_LEADGEN' },
}

export const ALL_AHA_CLIENT_METRIC_IDS = [
  AHA_METRIC_IDS.client.content,
  AHA_METRIC_IDS.client.leadgen,
] as const

export const AHA_SCOPE_LABELS: Record<AhaScope, string> = {
  client: 'Client',
  tj: 'TJ Personal Brand',
  mm: 'MM Company',
  sales: 'Sales & Outreach',
}

export function getAhaMomentScope(row: { scope?: string | null }): AhaScope {
  if (row.scope === 'tj' || row.scope === 'mm' || row.scope === 'sales' || row.scope === 'client') {
    return row.scope
  }
  return 'client'
}

export function getAhaMomentCategory(row: { category?: string | null }): AhaCategory {
  return row.category === 'leadgen' ? 'leadgen' : 'content'
}

export function getAhaMomentMonth(row: { month?: string | null; created_at?: string | null }): string {
  if (row.month && /^\d{4}-\d{2}$/.test(row.month)) return row.month
  if (row.created_at) {
    const d = new Date(row.created_at)
    if (!isNaN(d.getTime())) {
      // Format in Asia/Kolkata so month boundaries agree with the rest of the dashboard.
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
      }).formatToParts(d)
      const y = parts.find(p => p.type === 'year')?.value
      const m = parts.find(p => p.type === 'month')?.value
      if (y && m) return `${y}-${m}`
    }
  }
  return ''
}

export function getAhaMonthlyTarget(
  monthlyTargets: any[],
  scope: AhaScope,
  category: AhaCategory,
  month: string
): number {
  const metricId = AHA_METRIC_IDS[scope][category]
  const found = findTarget(monthlyTargets, metricId, month)
  return found !== null ? found : DEFAULT_AHA_MONTHLY_TARGET
}

export function filterAhaMomentsForSection(
  rows: any[],
  scope: AhaScope,
  clientId?: string
): any[] {
  return rows.filter(row => {
    const rowScope = getAhaMomentScope(row)
    if (rowScope !== scope) return false
    if (scope === 'client') return row.client_id === clientId
    return true
  })
}

export async function saveAhaMonthlyTarget(params: {
  scope: AhaScope
  clientId?: string
  category: AhaCategory
  month: string
  targetValue: number
}): Promise<void> {
  const { scope, clientId, category, month, targetValue } = params
  const metricId = AHA_METRIC_IDS[scope][category]

  if (scope === 'client' && clientId) {
    const { error } = await supabase
      .from('targets')
      .upsert(
        {
          client_id: clientId,
          metric_id: metricId,
          target_type: 'monthly',
          period: month,
          target_value: targetValue,
        },
        { onConflict: 'client_id,metric_id,target_type,period' }
      )
    if (error) throw error
    return
  }

  const { error: delError } = await supabase
    .from('targets')
    .delete()
    .is('client_id', null)
    .eq('metric_id', metricId)
    .eq('target_type', 'monthly')
    .eq('period', month)
  if (delError) throw delError

  const { error: insError } = await supabase
    .from('targets')
    .insert({
      client_id: null,
      metric_id: metricId,
      target_type: 'monthly',
      period: month,
      target_value: targetValue,
    })
  if (insError) throw insError
}
