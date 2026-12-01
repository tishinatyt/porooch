import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { asExternalEvent, type IngestedRow } from '@/lib/ingestedEvents'
import { displayedSession, ingestedUuid } from '@/lib/ingestedEventLink'
import type { PublicEventData } from '@/components/home/types'

/**
 * Подія з афіші для сторінки /event/ingested/:id.
 * Спочатку беремо картку, передану зі стрічки (там уже зібрані всі дати),
 * для прямих посилань — завантажуємо одну подію через RPC poruch_ingest_event.
 */
export function useIngestedEvent(id: string | undefined) {
  const location = useLocation()
  const uuid = ingestedUuid(id)
  const fromState = (location.state as { event?: PublicEventData } | null)?.event
  const stateMatches = Boolean(uuid && fromState?.external && ingestedUuid(displayedSession(fromState).id) === uuid)
  const [loaded, setLoaded] = useState<{ uuid: string; event: PublicEventData | null } | null>(null)

  useEffect(() => {
    if (!uuid || stateMatches) return
    let cancelled = false
    void (async () => {
      try {
        const { data, error } = await supabase.rpc('poruch_ingest_event', { p_id: uuid })
        if (cancelled) return
        const event = !error && data && typeof data === 'object' ? asExternalEvent(data as IngestedRow) : null
        setLoaded({ uuid, event })
      } catch { if (!cancelled) setLoaded({ uuid, event: null }) }
    })()
    return () => { cancelled = true }
  }, [uuid, stateMatches])

  if (!uuid) return { uuid: null, event: null, loading: false }
  if (stateMatches) return { uuid, event: fromState!, loading: false }
  if (loaded?.uuid === uuid) return { uuid, event: loaded.event, loading: false }
  return { uuid, event: null, loading: true }
}
