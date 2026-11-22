import { normalizeEventTitle } from './eventTitle.ts'
type Facts = { title?: string; starts_at?: string; place?: string; address?: string; city?: string; event_status?: string }
const text = (value: string | undefined) => normalizeEventTitle(value).toLocaleLowerCase('uk-UA')
export function materialEventFields(event: Facts) {
  return { title: text(event.title), starts_at: Date.parse(event.starts_at ?? '') / 1000,
    venue: {name:text(event.place),address:text(event.address),city:text(event.city)}, status: ['EventCancelled','EventPostponed','EventRescheduled'].includes(event.event_status ?? '') ? event.event_status : 'EventScheduled' }
}
export function publicationGuard(affected: number, total: number) {
  if (!Number.isInteger(affected) || !Number.isInteger(total) || affected<0 || total<0 || affected>total) throw Error('invalid_publication_plan')
  return total>0 && affected*5>total
}
