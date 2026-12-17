import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { asExternalEvent, type IngestedRow } from '@/lib/ingestedEvents'
import { groupEventSessions } from '@/lib/eventSessions'
import { afishaWeekCount } from '@/lib/afishaCompany'
import { filterByWhen } from '@/lib/whenFilter'
import type { PublicEventData } from '@/components/home/types'

export type AfishaPulse = {
  city: string
  /** Найближчі події афіші (згруповані за датами), від найближчої. */
  events: PublicEventData[]
  /** Події, що мають показ цього тижня — як фільтр «Цей тиждень». */
  week: PublicEventData[]
  weekCount: number | null
  total: number | null
}

const EMPTY = (city: string): AfishaPulse => ({ city, events: [], week: [], weekCount: null, total: null })

/**
 * Жива афіша для посадкової сторінки. Помилка чи порожня афіша — порожні списки:
 * сторінка тоді показує ілюстративні приклади і ховає блоки, що мають сенс лише зі справжніми подіями.
 */
export function useAfishaPulse(city: string): AfishaPulse {
  const [state, setState] = useState<AfishaPulse>(() => EMPTY(''))
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const result = await supabase.rpc('poruch_ingest_feed', { p_city: city, p_category: 'all', p_search: '', p_offset: 0, p_limit: 100 })
        if (cancelled || result.error) return
        const rows = (Array.isArray(result.data) ? result.data as IngestedRow[] : []).map(asExternalEvent).filter((row): row is PublicEventData => row !== null)
        const now = Date.now()
        const grouped = groupEventSessions(rows, now).sort((left, right) => Date.parse(left.event_datetime) - Date.parse(right.event_datetime))
        setState({ city, events: grouped.slice(0, 40), week: filterByWhen(grouped, { key: 'week' }, now), weekCount: afishaWeekCount(grouped, now), total: grouped.length })
      } catch { /* без мережі чи в тестах — лишаються приклади */ }
    })()
    return () => { cancelled = true }
  }, [city])
  return state.city === city ? state : EMPTY(city)
}
