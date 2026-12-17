import EventMedia from '@/components/EventMedia'
import type { PublicEventData } from './types'
import { eventCategoryLabel } from './eventLabels'
import { ingestText as t } from '@/lib/ingestText'
import { formatIngestedCardDate, formatIngestedPrice, isCancelledStatus, moreDatesLabel } from '@/lib/ingestedPresentation'
import IngestedStatusBadge from '@/components/admin/IngestedStatusBadge'
import { useNavigate } from 'react-router-dom'
import { displayedSession, ingestedEventPath, ingestedUuid } from '@/lib/ingestedEventLink'
import { useCompanyCount } from '@/hooks/useCompanyCount'
import { Icon } from '@/components/icons'
import { plural } from '@/lib/afishaCompany'

/** «Шукаю компанію» на картці: скільки людей уже шукають і чи є зайвий квиток; веде до списку на сторінці події. */
function CompanyLine({ count, spare, onOpen }: { count: number; spare: number; onOpen: () => void }) {
  const text = count > 0 ? `${count} ${plural(count, 'шукає', 'шукають', 'шукають')} компанію${spare > 0 ? ', є зайвий квиток' : ''}` : 'Шукаю компанію'
  return <button type="button" onClick={onOpen} className={`home-card-company mt-2 inline-flex min-h-8 max-w-full lg:mt-1.5 lg:min-h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-extrabold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-accent ${count > 0 ? 'border-brand-accent/25 bg-brand-accent-soft text-brand-accent hover:border-brand-accent/50' : 'border-brand-border bg-white text-brand-ink-soft hover:border-brand-accent/40 hover:text-brand-accent'}`}>
    <Icon name="users" className="h-3.5 w-3.5 flex-none" />
    <span className="truncate">{text}</span>
  </button>
}

export default function ExternalEventCard({ event }: { event: PublicEventData }) {
  const external = event.external!
  const navigate = useNavigate()
  const path = ingestedEventPath(event)
  const extraDates = (external.sessions?.length ?? 1) - 1
  // Картка веде на повну сторінку події в Poruch (чат + купівля квитка);
  // якщо id некоректний — запасний шлях прямо на сторінку джерела.
  const open = () => { if (path) navigate(path, { state: { event } }); else window.open(external.url, '_blank', 'noopener,noreferrer') }
  const sessionId = ingestedUuid(displayedSession(event).id)
  const company = useCompanyCount(isCancelledStatus(external.status) ? null : sessionId)
  const openCompany = () => { if (path) navigate(`${path}#company`, { state: { event } }); else open() }

  return <article className="home-event-card home-public-card group h-full rounded-[18px] border border-[#d9d2e4] bg-white p-3 sm:p-3.5 lg:h-auto lg:p-3">
    <div className="home-card-demo-slot" />
    <div className="flex min-w-0 gap-3 lg:gap-2.5">
      <div className="min-w-0 flex-1">
        <span className="rounded-lg border bg-brand-accent-soft px-2 py-0.5 text-[10px] font-bold text-brand-accent">{eventCategoryLabel(event.category)}</span>
        <IngestedStatusBadge status={external.status} />
        <button type="button" onClick={open} className="home-card-details mt-1 block min-h-11 w-full text-left">
          <h3 title={event.title} className="home-card-title line-clamp-2 text-[18px] font-extrabold leading-[1.16] tracking-[-0.025em]">{event.title}</h3>
          <p className="home-card-description hidden" title={event.description}>{event.description}</p>
          <p className="home-card-meta mt-1 text-[11px] text-brand-ink-muted">{formatIngestedCardDate(event.event_datetime)}{extraDates > 0 ? ` · ${moreDatesLabel(extraDates)}` : ''}</p>
          <p className="home-card-meta truncate text-[11px] text-brand-ink-muted" title={event.address_text}>{event.address_text}</p>
        </button>
      </div>
      <button type="button" onClick={open} aria-label={`${t.details}: «${event.title}»`} className="home-card-cover h-20 w-20 flex-none overflow-hidden rounded-xl sm:h-24 sm:w-24 lg:h-[104px] lg:w-[104px] xl:h-[108px] xl:w-[108px]"><EventMedia category={event.category} coverUrl={event.cover_photo_url} alt="" compactFallback className="h-full w-full" /></button>
    </div>
    {sessionId && company && <CompanyLine count={company.seekers} spare={company.spare} onOpen={openCompany} />}
    <div className="home-card-footer mt-1.5 flex items-center justify-between gap-2 border-t border-brand-border pt-1.5">
      <p className="min-w-0 truncate text-[10px] text-brand-ink-muted" title={`${t.source}: ${external.sourceName}`}>{external.priceFrom != null && <><span className="text-[11px] font-extrabold text-brand-ink">{formatIngestedPrice(external.priceFrom, external.currency)}</span> · </>}{t.source}: <span className="font-bold">{external.sourceName}</span></p>
      <button type="button" onClick={open} aria-label={`${t.details}: «${event.title}»`} className="home-card-cta inline-flex min-h-11 flex-none items-center justify-center bg-brand-accent px-3 text-[10px] font-extrabold uppercase tracking-[0.02em] text-white transition hover:bg-brand-accent-hover">{t.details}</button>
    </div>
  </article>
}
