import type { PublicEventData } from '@/components/home/types'
import { filterByWhen } from './whenFilter'

/** «Шукаю компанію» на події з афіші: чи є в людини квиток. */
export type TicketStatus = 'have' | 'not_yet' | 'spare'

export const TICKET_OPTIONS: { key: TicketStatus; choice: string; badge: string }[] = [
  { key: 'have', choice: 'Так, є', badge: 'з квитком' },
  { key: 'not_yet', choice: 'Ще ні', badge: 'ще без квитка' },
  { key: 'spare', choice: 'Є зайвий', badge: '+1 зайвий' },
]

export const isTicketStatus = (value: unknown): value is TicketStatus => value === 'have' || value === 'not_yet' || value === 'spare'

export const ticketBadge = (status: TicketStatus) => TICKET_OPTIONS.find(option => option.key === status)!.badge

export type CompanyPerson = {
  userId: string
  name: string
  avatarUrl: string | null
  interests: string[]
  ticket: TicketStatus
  since: string
}

export type CompanyCounts = { seekers: number; spare: number }

/** Українська множина: 1 подія, 2 події, 5 подій. */
export function plural(count: number, one: string, few: string, many: string) {
  const n = Math.abs(Math.trunc(count)), last = n % 10, lastTwo = n % 100
  if (last === 1 && lastTwo !== 11) return one
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return few
  return many
}

export function seekersLabel(count: number) {
  return `${count} ${plural(count, 'людина шукає', 'людини шукають', 'людей шукають')} компанію`
}

export function eventsLabel(count: number) {
  return `${count} ${plural(count, 'подія', 'події', 'подій')}`
}

/** Спільні інтереси з людиною зі списку (порівняння без регістру, порядок — як у мене). */
export function sharedInterests(mine: readonly string[] | null | undefined, theirs: readonly string[] | null | undefined) {
  if (!mine?.length || !theirs?.length) return []
  const other = new Set(theirs.map(value => value.toLocaleLowerCase('uk-UA')))
  return mine.filter(value => other.has(value.toLocaleLowerCase('uk-UA')))
}

/** Рядок із бази → людина в списку; рядки, що не схожі на запис компанії, відкидаємо. */
export function asCompanyPerson(row: Record<string, unknown>): CompanyPerson | null {
  const rawUser = Array.isArray(row.user) ? row.user[0] : row.user
  const user = (rawUser ?? null) as { id?: string; name?: string | null; avatar_url?: string | null; interests?: string[] | null } | null
  if (typeof row.user_id !== 'string' || !isTicketStatus(row.ticket)) return null
  return {
    userId: row.user_id,
    name: user?.name?.trim() || 'Учасник Poruch',
    avatarUrl: user?.avatar_url ?? null,
    interests: Array.isArray(user?.interests) ? user!.interests! : [],
    ticket: row.ticket,
    since: typeof row.created_at === 'string' ? row.created_at : '',
  }
}

/** Таблиці ще немає (SQL не застосовано) — тихо ховаємо блок замість помилки. */
export function companyUnavailable(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false
  return ['42P01', 'PGRST205', 'PGRST200', 'PGRST202', '42883'].includes(error.code ?? '')
    || (/ingested_event_company|poruch_ingest_company_counts/.test(error.message ?? '') && /does not exist|schema cache|could not find/i.test(error.message ?? ''))
}

/** Скільки подій афіші (згрупованих за датами) мають показ цього тижня — рівно стільки покаже фільтр «Цей тиждень». */
export function afishaWeekCount(events: readonly PublicEventData[], now = Date.now()) {
  return filterByWhen([...events], { key: 'week' }, now).length
}
