import type { PublicEventData } from '@/components/home/types'

const KYIV = 'Europe/Kyiv'
const kyivDateTime = new Intl.DateTimeFormat('en-CA', {
  timeZone: KYIV,
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
  hourCycle: 'h23',
})

/** Kyiv calendar parts of an instant. */
export function kyivParts(date: Date) {
  const parts = Object.fromEntries(kyivDateTime.formatToParts(date).map(part => [part.type, part.value]))
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day), hour: Number(parts.hour), minute: Number(parts.minute) }
}

function partsAsUtc(date: Date) {
  const parts = Object.fromEntries(kyivDateTime.formatToParts(date).map(part => [part.type, part.value]))
  return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second))
}

export function kyivLocalTimeToEpoch(year: number, month: number, day: number, hour: number, minute: number, second: number) {
  const wallTime = Date.UTC(year, month - 1, day, hour, minute, second)
  let instant = wallTime
  // Convert the requested Kyiv wall time to UTC by correcting for the zone offset.
  // 23:59:59 is never inside Kyiv's DST transition hour, including transition dates.
  for (let pass = 0; pass < 4; pass++) {
    const correction = wallTime - partsAsUtc(new Date(instant))
    if (!correction) break
    instant += correction
  }
  return instant
}

export function effectiveEventEndMs(startsAt: string, endsAt?: string | null): number {
  if (endsAt != null) return Date.parse(endsAt)
  const start = Date.parse(startsAt)
  if (!Number.isFinite(start)) return Number.NaN
  const parts = Object.fromEntries(kyivDateTime.formatToParts(new Date(start)).map(part => [part.type, part.value]))
  return kyivLocalTimeToEpoch(Number(parts.year), Number(parts.month), Number(parts.day), 23, 59, 59)
}

export function effectivePublicEventEndMs(event: PublicEventData): number {
  const sessions = event.external?.sessions
  if (sessions?.length) return Math.max(...sessions.map(session => effectiveEventEndMs(session.event_datetime, session.external?.endsAt)))
  return effectiveEventEndMs(event.event_datetime, event.external?.endsAt)
}
