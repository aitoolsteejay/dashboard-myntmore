import { useState } from 'react'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { useAuth } from '@/lib/auth'
import { Switch } from '@/components/ui/switch'
import { SALES_SECTION_TOGGLES, type SalesSectionId } from '@/data/sales_metrics'
import { useSalesSectionSettings } from '@/hooks/useSalesSectionSettings'

// Settings -> Sales Sections: switch individual Sales & Outreach sections on or off. A switched-off
// section is hidden from the Sales entry page and the Dashboard; its saved data is not touched.
export function SalesSectionsTab() {
  const { user } = useAuth()
  const { isEnabled, loading, available, refresh } = useSalesSectionSettings()
  const [saving, setSaving] = useState<SalesSectionId | null>(null)

  const toggle = async (id: SalesSectionId, enabled: boolean) => {
    setSaving(id)
    const { error } = await (supabase as any)
      .from('sales_section_settings')
      .upsert({ section_id: id, enabled, updated_by: user?.id ?? null, updated_at: new Date().toISOString() }, { onConflict: 'section_id' })
    setSaving(null)
    if (error) {
      toast.error(`Could not change this section: ${error.message}`)
      return
    }
    toast.success(enabled ? 'Section switched on' : 'Section switched off')
    await refresh()
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-black uppercase tracking-tight">Sales Sections</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Switch a section off to hide it from the Sales entry page and the Dashboard's Sales &amp; Outreach block.
          Nothing is deleted: switch it back on and its numbers are still there.
        </p>
      </div>

      {!available && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          The switches are not set up in the database yet. Run <code className="font-mono">supabase/add_sales_section_settings.sql</code> in
          the Supabase SQL editor, then reload this page. Until then every section stays on.
        </div>
      )}

      <div className="rounded-lg border bg-card divide-y">
        {SALES_SECTION_TOGGLES.map(section => {
          const on = isEnabled(section.id)
          return (
            <div key={section.id} className="flex items-center justify-between gap-4 px-4 py-3">
              <div className="min-w-0">
                <p className="font-bold text-sm">{section.label}</p>
                <p className="text-xs text-muted-foreground">{section.note}</p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className={`text-[10px] font-black uppercase tracking-wider ${on ? 'text-status-on' : 'text-muted-foreground'}`}>
                  {on ? 'On' : 'Off'}
                </span>
                <Switch
                  checked={on}
                  disabled={loading || !available || saving === section.id}
                  onCheckedChange={checked => void toggle(section.id, checked)}
                  aria-label={`${section.label} on or off`}
                />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
