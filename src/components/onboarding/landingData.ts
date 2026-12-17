import type { PublicEventData } from '@/components/home/types'
import { ingestedEventPath } from '@/lib/ingestedEventLink'

export const landingImage = (name: string) => `${import.meta.env?.BASE_URL ?? '/'}images/landing/${name}`

/** Подія в макетах посадкової сторінки: справжня з афіші або ілюстративна. */
export type PhoneEvent = { id: string; title: string; category: string; cover: string | null; when: string; place: string; path: string | null; lat: number | null; lng: number | null; startsAt: number }

/** Ілюстративні події — коли афіша ще не підвантажилась, і для макетів з вигаданими людьми (на справжніх подіях їх не показуємо). */
export const SAMPLE_EVENTS: PhoneEvent[] = [
  { id: 's1', title: 'Зимовий рок-концерт', category: 'music', cover: landingImage('poruch-concert.jpg'), when: 'Пт, 19:00', place: 'Палац культури', path: null, lat: null, lng: null, startsAt: 0 },
  { id: 's2', title: 'Кава й знайомства в центрі', category: 'food', cover: landingImage('poruch-coffee.jpg'), when: 'Сб, 11:00', place: 'Вал', path: null, lat: null, lng: null, startsAt: 0 },
  { id: 's3', title: 'Прогулянка набережною Десни', category: 'walk', cover: landingImage('poruch-walk.jpg'), when: 'Сб, 16:30', place: 'Набережна', path: null, lat: null, lng: null, startsAt: 0 },
  { id: 's4', title: 'Настолки після роботи', category: 'games', cover: landingImage('poruch-friends.jpg'), when: 'Нд, 18:00', place: 'Антикафе', path: null, lat: null, lng: null, startsAt: 0 },
]

const WEEKDAY_ON = ['у неділю', 'у понеділок', 'у вівторок', 'у середу', 'у четвер', 'у п’ятницю', 'у суботу']

function kyivDayKey(time: number) {
  return new Date(time).toLocaleDateString('en-CA', { timeZone: 'Europe/Kyiv' })
}

export function kyivTime(iso: string) {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString('uk-UA', { timeZone: 'Europe/Kyiv', hour: '2-digit', minute: '2-digit' })
}

export function kyivWhen(iso: string) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const day = date.toLocaleDateString('uk-UA', { timeZone: 'Europe/Kyiv', weekday: 'short', day: 'numeric', month: 'short' })
  return `${day.charAt(0).toUpperCase()}${day.slice(1)}, ${kyivTime(iso)}`
}

/** «сьогодні о 19:00», «завтра о 18:00», «у суботу о 17:00» — для рядка «Найближче». */
export function relativeWhen(iso: string, now = Date.now()) {
  const time = Date.parse(iso)
  if (!Number.isFinite(time)) return ''
  const day = kyivDayKey(time)
  const word = day === kyivDayKey(now) ? 'сьогодні' : day === kyivDayKey(now + 864e5) ? 'завтра'
    : time - now < 6 * 864e5 ? WEEKDAY_ON[new Date(`${day}T12:00:00Z`).getUTCDay()]
      : new Date(time).toLocaleDateString('uk-UA', { timeZone: 'Europe/Kyiv', day: 'numeric', month: 'long' })
  return `${word} о ${kyivTime(iso)}`
}

export function asPhoneEvent(event: PublicEventData): PhoneEvent {
  return {
    id: event.id, title: event.title, category: event.category, cover: event.cover_photo_url, when: kyivWhen(event.event_datetime),
    place: event.external?.venueName || event.address_text, path: ingestedEventPath(event),
    lat: event.location_lat ?? null, lng: event.location_lng ?? null, startsAt: Date.parse(event.event_datetime),
  }
}
