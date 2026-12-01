import type { PublicEventData } from '@/components/home/types'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** UUID рядка ingested_events з id картки (`ingested:<uuid>`) або чистого uuid. */
export function ingestedUuid(id: string | undefined | null): string | null {
  const value = (id ?? '').replace(/^ingested:/, '')
  return UUID.test(value) ? value : null
}

/** Сесія, яку показує картка: для згрупованої події — найближча дата (та, що на картці). */
export function displayedSession(event: PublicEventData): PublicEventData {
  const sessions = event.external?.sessions
  if (!sessions?.length) return event
  return sessions.find(session => session.event_datetime === event.event_datetime) ?? sessions[0]
}

/** Шлях до сторінки події з афіші або null, якщо id некоректний. */
export function ingestedEventPath(event: PublicEventData): string | null {
  const uuid = ingestedUuid(displayedSession(event).id)
  return uuid ? `/event/ingested/${uuid}` : null
}
