import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/integrations/supabase/client'
import type { SalesSectionId } from '@/data/sales_metrics'

// Which Sales & Outreach sections an admin has switched off (table `sales_section_settings`, one row
// per section; no row = on). Until add_sales_section_settings.sql has been run the table does not exist:
// that reads as "everything on", and `available` is false so the settings screen can say so.
export function useSalesSectionSettings() {
  const [disabled, setDisabled] = useState<Set<SalesSectionId>>(new Set())
  const [loading, setLoading] = useState(true)
  const [available, setAvailable] = useState(true)

  const refresh = useCallback(async () => {
    const { data, error } = await (supabase as any).from('sales_section_settings').select('section_id, enabled')
    if (error) {
      setDisabled(new Set())
      setAvailable(false)
    } else {
      setDisabled(new Set((data ?? []).filter((r: any) => r.enabled === false).map((r: any) => r.section_id as SalesSectionId)))
      setAvailable(true)
    }
    setLoading(false)
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  const isEnabled = useCallback((id: SalesSectionId) => !disabled.has(id), [disabled])
  return { disabled, isEnabled, loading, available, refresh }
}
