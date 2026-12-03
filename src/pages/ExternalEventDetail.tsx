import { lazy, Suspense } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import TopBar from '@/components/TopBar'
import EventMedia from '@/components/EventMedia'
import { Icon } from '@/components/icons'
import { EventInfoRow } from '@/components/event-detail/EventDetailSections'
import EventSessionDates from '@/components/home/EventSessionDates'
import IngestedStatusBadge from '@/components/admin/IngestedStatusBadge'
import { eventCategoryLabel } from '@/components/home/eventLabels'
import { useIngestedEvent } from '@/hooks/useIngestedEvent'
import { ingestText as t } from '@/lib/ingestText'
import { formatIngestedPrice, moreDatesLabel } from '@/lib/ingestedPresentation'
import { effectiveEventEndMs } from '@/lib/eventEffectiveEnd'
import type { PublicEventData } from '@/components/home/types'

const EventMap = lazy(() => import('@/components/EventMap'))

function dateParts(iso: string) {
  const date = new Date(iso)
  const day = date.toLocaleDateString('uk-UA', { timeZone: 'Europe/Kyiv', weekday: 'long', day: 'numeric', month: 'long' })
  return { day: day.charAt(0).toUpperCase() + day.slice(1), time: date.toLocaleTimeString('uk-UA', { timeZone: 'Europe/Kyiv', hour: '2-digit', minute: '2-digit' }) }
}

export function buyLabel(event: PublicEventData) {
  const price = event.external?.priceFrom
  return price != null && price > 0 ? t.ticket : t.ticketsAndRegistration
}

export default function ExternalEventDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { uuid, event, loading } = useIngestedEvent(id)

  if (loading) return <div className="min-h-screen bg-brand-bg"><TopBar title="Деталі події" /><div className="mx-auto max-w-6xl space-y-4 px-4 py-6">{[1, 2, 3].map(item => <div key={item} className="h-24 animate-pulse rounded-2xl border border-brand-border bg-white" />)}</div></div>
  if (!event || !uuid) return <div className="grid min-h-screen place-items-center bg-brand-bg px-4 text-center"><div><div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-full bg-brand-accent-soft text-brand-accent">!</div><p className="text-sm text-brand-ink-soft">{t.externalNotFound}</p><button type="button" onClick={() => navigate('/')} className="mt-5 min-h-11 rounded-xl bg-brand-accent px-4 text-sm font-bold text-white">{t.backToFeed}</button></div></div>

  const external = event.external!
  const sessions = external.sessions ?? [event]
  const when = dateParts(event.event_datetime)
  const ended = !(effectiveEventEndMs(event.event_datetime, external.endsAt) > Date.now())
  const price = formatIngestedPrice(external.priceFrom, external.currency)
  const venue = external.venueName || event.address_text
  const address = external.venueName && external.venueAddress ? [external.venueAddress, external.city].filter(Boolean).join(', ') : external.city ?? null
  const openChat = () => navigate(`/event/ingested/${uuid}/chat`, { state: { event } })
  const hasMap = event.location_lat != null && event.location_lng != null

  const actions = <div className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] gap-2">
    <button type="button" onClick={openChat} className="inline-flex h-14 items-center justify-center gap-2 rounded-2xl border border-brand-accent/30 bg-brand-accent-soft px-3 text-sm font-extrabold text-brand-accent transition hover:bg-brand-accent/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-accent"><Icon name="message" className="h-5 w-5" />{t.chat}</button>
    {ended
      ? <span aria-disabled="true" className="inline-flex h-14 items-center justify-center rounded-2xl bg-brand-surface-muted px-3 text-center text-sm font-extrabold text-brand-ink-muted">{t.eventEnded}</span>
      : <a href={external.url} target="_blank" rel="sponsored noopener noreferrer" className="inline-flex h-14 items-center justify-center rounded-2xl bg-brand-accent px-3 text-center text-sm font-extrabold !text-white shadow-[0_10px_24px_rgba(104,70,255,0.28)] transition hover:bg-brand-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-accent">{buyLabel(event)}</a>}
  </div>

  const map = hasMap
    ? <Suspense fallback={<div className="h-52 animate-pulse rounded-2xl border border-brand-border bg-white" />}><EventMap lat={event.location_lat!} lng={event.location_lng!} title={venue || event.title} /></Suspense>
    : null

  return (
    <div className="min-h-screen bg-white pb-32 text-brand-ink lg:bg-brand-bg lg:pb-10">
      <title>{`${event.title} — Poruch`}</title>
      <TopBar title={event.title} />
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-brand-border bg-white/95 px-2.5 backdrop-blur-xl lg:hidden">
        <button type="button" onClick={() => navigate(-1)} className="grid h-11 w-11 place-items-center rounded-xl text-brand-ink focus-visible:outline-2 focus-visible:outline-brand-accent" aria-label="Назад"><span className="text-2xl leading-none">←</span></button>
        <p className="max-w-[240px] truncate text-sm font-bold">{event.title}</p>
        <span className="h-11 w-11" />
      </header>

      <div className="mx-auto grid max-w-6xl grid-cols-1 items-start gap-7 px-4 py-5 sm:px-7 md:py-7 lg:grid-cols-[minmax(0,1fr)_340px] lg:px-8 xl:grid-cols-[minmax(0,1fr)_370px] xl:gap-9">
        <main className="min-w-0 space-y-5">
          <div className="relative h-56 overflow-hidden rounded-[22px] border border-brand-border shadow-card sm:h-72 lg:hidden"><EventMedia category={event.category} coverUrl={event.cover_photo_url} alt={event.cover_photo_url ? event.title : ''} className="h-full w-full" /></div>
          <section>
            <div className="mb-2 flex flex-wrap items-center gap-2"><span className="rounded-md bg-brand-accent-soft px-2 py-1 text-[10px] font-extrabold text-brand-accent">{eventCategoryLabel(event.category)}</span><IngestedStatusBadge status={external.status} />{price && <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-extrabold text-emerald-800">{price}</span>}</div>
            <h1 className="text-[28px] font-extrabold leading-[1.12] tracking-[-0.04em] md:text-[34px] lg:text-4xl">{event.title}</h1>
            {event.description && <p className="mt-3 max-w-3xl whitespace-pre-line text-sm leading-6 text-brand-ink-soft md:text-[15px]">{event.description}</p>}
          </section>
          <div className="border-t border-brand-border" />
          <div className="grid gap-2 sm:grid-cols-2">
            <EventInfoRow icon="calendar" eyebrow="Дата і час" primary={when.day} secondary={sessions.length > 1 ? `${when.time} · ${moreDatesLabel(sessions.length - 1)}` : when.time} />
            {venue && <EventInfoRow icon="pin" eyebrow="Місце" primary={venue} secondary={address} />}
          </div>
          {sessions.length > 1 && <section className="rounded-2xl border border-brand-border bg-white p-4 text-sm shadow-card"><h2 className="mb-1 text-sm font-extrabold">{t.sessionDates}</h2><EventSessionDates event={event} /></section>}
          <section className="flex items-start gap-3 rounded-2xl border border-brand-border bg-[#faf9fd] p-4">
            <div className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-lg bg-brand-accent-soft text-brand-accent"><Icon name="message" className="h-4.5 w-4.5" /></div>
            <div className="min-w-0"><p className="text-sm font-extrabold">{t.chatPromoTitle}</p><p className="mt-0.5 text-xs leading-5 text-brand-ink-muted">{t.chatPromoText}</p></div>
          </section>
          <p className="text-xs text-brand-ink-muted">{t.source}: <span className="font-bold text-brand-ink-soft">{external.sourceName}</span> · {t.ticketsOnSource}</p>
          {map && <div className="lg:hidden"><h2 className="mb-2.5 text-sm font-extrabold">Місце</h2>{map}</div>}
        </main>

        <aside className="sticky top-24 hidden space-y-4 lg:block">
          <div className="overflow-hidden rounded-2xl border border-brand-border bg-white shadow-card">
            <div className="h-44 overflow-hidden"><EventMedia category={event.category} coverUrl={event.cover_photo_url} alt={event.cover_photo_url ? event.title : ''} className="h-full w-full" /></div>
            <div className="p-5">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-brand-ink-muted">{eventCategoryLabel(event.category)}</p>
              <h2 className="mt-2 line-clamp-2 text-lg font-extrabold leading-snug">{event.title}</h2>
              <div className="mt-5 space-y-4">
                <div className="flex gap-3"><Icon name="calendar" className="mt-0.5 h-5 w-5 flex-shrink-0 text-brand-accent" /><p className="text-sm font-bold">{when.day}, {when.time}</p></div>
                {venue && <div className="flex gap-3"><Icon name="pin" className="mt-0.5 h-5 w-5 flex-shrink-0 text-brand-accent" /><div className="min-w-0"><p className="text-sm font-bold leading-5">{venue}</p>{address && <p className="mt-0.5 text-xs text-brand-ink-muted">{address}</p>}</div></div>}
                {price && <p className="text-sm font-extrabold text-emerald-700">{price}</p>}
              </div>
              <div className="mt-6">{actions}</div>
            </div>
          </div>
          {map && <div><h2 className="mb-3 text-sm font-extrabold">Місце</h2>{map}</div>}
        </aside>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-brand-border bg-white/96 px-4 py-3 shadow-[0_-8px_30px_rgba(23,23,28,0.06)] backdrop-blur-xl pb-safe lg:hidden"><div className="mx-auto max-w-lg">{actions}</div></div>
    </div>
  )
}
