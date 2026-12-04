import type { PublicEventData } from '@/components/home/types'
import { kyivLocalTimeToEpoch, kyivParts } from './eventEffectiveEnd'

/** Period chips above the home feeds; `date` is a single day picked in the calendar. */
export type WhenKey = 'all' | 'today' | 'tomorrow' | 'weekend' | 'week' | 'date'
export type WhenFilter = { key: WhenKey; date?: string }

export const WHEN_ALL: WhenFilter = { key: 'all' }

export const WHEN_OPTIONS: { key: Exclude<WhenKey, 'date'>; label: string; empty: string }[] = [
  { key: 'all', label: 'Будь-коли', empty: '' },
  { key: 'today', label: 'Сьогодні', empty: 'на сьогодні' },
  { key: 'tomorrow', label: 'Завтра', empty: 'на завтра' },
  { key: 'weekend', label: 'Вихідні', empty: 'на вихідні' },
  { key: 'week', label: 'Цей тиждень', empty: 'на цей тиждень' },
]

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const MONTHS = ['січ.', 'лют.', 'бер.', 'квіт.', 'трав.', 'черв.', 'лип.', 'серп.', 'вер.', 'жовт.', 'лист.', 'груд.']
const WEEKDAYS = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб']

type Day = { year: number; month: number; day: number }

function dayStart({ year, month, day }: Day) {
  return kyivLocalTimeToEpoch(year, month, day, 0, 0, 0)
}

/** Calendar arithmetic on Kyiv dates (Date.UTC only does the day rollover). */
function addDays({ year, month, day }: Day, days: number): Day {
  const shifted = new Date(Date.UTC(year, month - 1, day + days))
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate() }
}

function weekday({ year, month, day }: Day) {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay()
}

function parseDay(value: string | undefined): Day | null {
  const match = value?.match(DAY_RE)
  if (!match) return null
  const day = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) }
  const check = addDays(day, 0)
  return check.year === day.year && check.month === day.month && check.day === day.day ? day : null
}

export function todayInKyiv(now = Date.now()): string {
  const { year, month, day } = kyivParts(new Date(now))
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/**
 * Half-open [from, to) window in epoch ms, by Kyiv calendar.
 * «Вихідні» = Friday 18:00 → Monday 00:00 (already started? from today); «Цей тиждень» = today → Monday 00:00.
 */
export function whenRange(filter: WhenFilter, now = Date.now()): { from: number; to: number } | null {
  const today = kyivParts(new Date(now))
  const todayDay = { year: today.year, month: today.month, day: today.day }
  const dow = weekday(todayDay)
  const daysToMonday = dow === 0 ? 1 : 8 - dow
  switch (filter.key) {
    case 'today': return { from: dayStart(todayDay), to: dayStart(addDays(todayDay, 1)) }
    case 'tomorrow': return { from: dayStart(addDays(todayDay, 1)), to: dayStart(addDays(todayDay, 2)) }
    case 'week': return { from: dayStart(todayDay), to: dayStart(addDays(todayDay, daysToMonday)) }
    case 'weekend': {
      const monday = addDays(todayDay, daysToMonday)
      if (dow === 6 || dow === 0) return { from: dayStart(todayDay), to: dayStart(monday) }
      const friday = addDays(todayDay, (5 - dow + 7) % 7)
      return { from: kyivLocalTimeToEpoch(friday.year, friday.month, friday.day, 18, 0, 0), to: dayStart(monday) }
    }
    case 'date': {
      const day = parseDay(filter.date)
      return day ? { from: dayStart(day), to: dayStart(addDays(day, 1)) } : null
    }
    default: return null
  }
}

/** An event falls into the window when it starts inside it, or (with an explicit end) is still running in it. */
function inWindow(event: PublicEventData, from: number, to: number) {
  const start = Date.parse(event.event_datetime)
  if (!Number.isFinite(start)) return false
  if (start >= from && start < to) return true
  const end = event.external?.endsAt ? Date.parse(event.external.endsAt) : Number.NaN
  return Number.isFinite(end) && start < to && end > from
}

/**
 * Keeps events of the period. A grouped afisha event (several showings) stays when any showing fits,
 * and its card shows that showing's date instead of the nearest one.
 */
export function filterByWhen<T extends PublicEventData>(events: T[], filter: WhenFilter, now = Date.now()): T[] {
  const range = whenRange(filter, now)
  if (!range) return events
  const result: T[] = []
  for (const event of events) {
    const sessions = event.external?.sessions
    if (sessions?.length) {
      const match = sessions.find(session => inWindow(session, range.from, range.to))
      if (!match) continue
      result.push({ ...event, ...match, id: event.id, distance_km: event.distance_km, location_lat: match.location_lat ?? event.location_lat, location_lng: match.location_lng ?? event.location_lng, external: { ...match.external!, sessions } })
      continue
    }
    if (inWindow(event, range.from, range.to)) result.push(event)
  }
  return result
}

/** Short chip label for a picked day: «пт, 5 груд.» */
export function pickedDayLabel(value: string | undefined) {
  const day = parseDay(value)
  return day ? `${WEEKDAYS[weekday(day)]}, ${day.day} ${MONTHS[day.month - 1]}` : 'Дата'
}

/** Words for the empty state: «Поки нічого на вихідні». */
export function whenEmptyLabel(filter: WhenFilter) {
  if (filter.key === 'date') return `на ${pickedDayLabel(filter.date)}`
  return WHEN_OPTIONS.find(option => option.key === filter.key)?.empty ?? ''
}

/** `?when=` in the address: today | tomorrow | weekend | week | YYYY-MM-DD. Anything else means all dates. */
export function parseWhenParam(value: string | null): WhenFilter {
  if (!value) return WHEN_ALL
  if (parseDay(value)) return { key: 'date', date: value }
  return WHEN_OPTIONS.some(option => option.key === value && value !== 'all') ? { key: value as WhenKey } : WHEN_ALL
}

export function whenParamValue(filter: WhenFilter): string | null {
  if (filter.key === 'all') return null
  if (filter.key === 'date') return parseDay(filter.date) ? filter.date! : null
  return filter.key
}
