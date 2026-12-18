import { useEffect, useState, type ReactNode } from 'react'
import EventMedia from '@/components/EventMedia'
import { Icon } from '@/components/icons'
import { eventCategoryLabel } from '@/components/home/eventLabels'
import { TICKET_OPTIONS, type TicketStatus } from '@/lib/afishaCompany'
import { SAMPLE_EVENTS, type PhoneEvent } from './landingData'

/** Інтервал, що зупиняється, коли людина просить менше руху. */
export function useTicker(ms: number, reduced: boolean) {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (reduced) return
    const timer = setInterval(() => setTick(value => value + 1), ms)
    return () => clearInterval(timer)
  }, [ms, reduced])
  return tick
}

export function PhoneFrame({ className, children }: { className: string; children: ReactNode }) {
  return <div className={`lp-phone ${className}`} aria-hidden="true">
    <div className="lp-phone-screen">
      <div className="lp-phone-status"><span>9:41</span><span className="lp-phone-island" /><span className="lp-phone-signal" /></div>
      {children}
    </div>
  </div>
}

/** Центральний телефон: справжня афіша міста повільно пропливає екраном. */
function FeedPhone({ events, cityName }: { events: PhoneEvent[]; cityName: string }) {
  const loop = [...events, ...events]
  return <PhoneFrame className="lp-phone-feed-device">
    <div className="lp-phone-bar">
      <span className="lp-phone-city"><Icon name="pin" className="h-3.5 w-3.5" />{cityName}</span>
      <span className="lp-phone-logo">poruch</span>
    </div>
    <div className="lp-phone-tabs"><span className="is-active">Афіша</span><span>Зустрічі</span><span>Карта</span></div>
    <div className="lp-phone-feed">
      <div className="lp-phone-track">
        {loop.map((event, index) => <div key={`${event.id}-${index}`} className="lp-phone-card">
          <EventMedia category={event.category} coverUrl={event.cover} compactFallback className="lp-phone-cover" />
          <div className="lp-phone-card-body">
            <span className="lp-phone-chip">{eventCategoryLabel(event.category)}</span>
            <span className="lp-phone-title">{event.title}</span>
            <span className="lp-phone-meta">{event.when}{event.place ? `, ${event.place}` : ''}</span>
            <span className="lp-phone-company"><Icon name="users" className="h-3 w-3" />Шукаю компанію</span>
          </div>
        </div>)}
      </div>
    </div>
    <div className="lp-phone-nav"><span className="is-active"><Icon name="home" className="h-4 w-4" /></span><span><Icon name="map" className="h-4 w-4" /></span><span className="lp-phone-plus"><Icon name="plus" className="h-4 w-4" /></span><span><Icon name="message" className="h-4 w-4" /></span><span><Icon name="user" className="h-4 w-4" /></span></div>
  </PhoneFrame>
}

const PEOPLE: { name: string; ticket: TicketStatus }[] = [{ name: 'Олена', ticket: 'have' }, { name: 'Андрій', ticket: 'not_yet' }, { name: 'Марта', ticket: 'spare' }]

/** Лівий телефон: сторінка події зі списком «Шукаю компанію». Подія ілюстративна — люди в макеті вигадані. */
export function EventPhone({ event, tick }: { event: PhoneEvent; tick: number }) {
  // Відповідь «Квиток уже є?» сама перемикається — видно, що це одна кнопка, а не анкета.
  const mine = TICKET_OPTIONS[tick % TICKET_OPTIONS.length].key
  return <PhoneFrame className="lp-phone-event-device">
    <div className="lp-ev-top"><Icon name="chevron" className="h-4 w-4 rotate-180" /><span>Подія</span><Icon name="share" className="h-4 w-4" /></div>
    <div className="lp-ev-scroll">
      <EventMedia category={event.category} coverUrl={event.cover} className="lp-ev-cover" />
      <span className="lp-phone-chip">{eventCategoryLabel(event.category)}</span>
      <p className="lp-ev-title">{event.title}</p>
      <p className="lp-ev-meta"><Icon name="calendar" className="h-3 w-3" />{event.when}</p>
      <p className="lp-ev-meta"><Icon name="pin" className="h-3 w-3" />{event.place}</p>
      <div className="lp-ev-company">
        <p className="lp-ev-company-title"><Icon name="users" className="h-3.5 w-3.5" />Шукаю компанію<span>4 людини</span></p>
        {[...PEOPLE, { name: 'Ти', ticket: mine }].map(person => <p key={person.name} className={`lp-ev-person ${person.name === 'Ти' ? 'is-me' : ''}`}>
          <span className="lp-ev-avatar">{person.name.charAt(0)}</span>{person.name}
          <span key={person.name === 'Ти' ? mine : person.ticket} className={`lp-ticket-badge is-${person.ticket}`}>{TICKET_OPTIONS.find(option => option.key === person.ticket)!.badge}</span>
        </p>)}
        <div className="lp-ev-choices">{TICKET_OPTIONS.map(option => <span key={option.key} className={option.key === mine ? 'is-active' : ''}>{option.choice}</span>)}</div>
      </div>
    </div>
    <div className="lp-ev-actions"><span><Icon name="message" className="h-3.5 w-3.5" />Чат</span><span className="is-primary">Купити квиток</span></div>
  </PhoneFrame>
}

const CHAT: { who: string; text: string; mine?: boolean }[] = [
  { who: 'Олена', text: 'Хто з квитком — збираємось біля входу о 18:40?' },
  { who: 'Андрій', text: 'Я ще без квитка, візьму в касі' },
  { who: 'Марта', text: 'У мене є зайвий, віддам за номіналом' },
  { who: 'Ти', text: 'Беру! До зустрічі біля входу', mine: true },
]

/** Правий телефон: чат події, повідомлення з’являються по одному і починаються знову. */
export function ChatPhone({ event, tick, reduced }: { event: PhoneEvent; tick: number; reduced: boolean }) {
  const cycle = CHAT.length + 3
  const shown = reduced ? CHAT.length : Math.min(CHAT.length, tick % cycle)
  const typing = !reduced && shown < CHAT.length
  return <PhoneFrame className="lp-phone-chat-device">
    <div className="lp-chat-top">
      <Icon name="chevron" className="h-4 w-4 rotate-180" />
      <span className="lp-chat-head"><b>Чат події</b><span>{event.title}</span></span>
      <span className="lp-chat-faces"><i>О</i><i>А</i><i>М</i></span>
    </div>
    <div className="lp-chat-body">
      <span className="lp-chat-day">Сьогодні</span>
      {CHAT.slice(0, shown).map(message => <div key={`${message.who}-${tick - (tick % cycle)}`} className={`lp-chat-msg ${message.mine ? 'is-mine' : ''}`}>
        {!message.mine && <span className="lp-chat-who">{message.who}</span>}
        {message.text}
      </div>)}
      {typing && <div className="lp-chat-typing"><i /><i /><i /></div>}
    </div>
    <div className="lp-chat-composer"><span>Повідомлення…</span><span className="lp-chat-send"><Icon name="chevron" className="h-3.5 w-3.5" /></span></div>
  </PhoneFrame>
}

/** Віяло з трьох телефонів: афіша, подія зі списком компанії, чат події. */
export function PhoneFan({ feed, cityName, reduced }: { feed: PhoneEvent[]; cityName: string; reduced: boolean }) {
  const tick = useTicker(1600, reduced)
  const sample = SAMPLE_EVENTS[0]
  return <div className="lp-fan">
    <EventPhone event={sample} tick={Math.floor(tick / 2)} />
    <ChatPhone event={sample} tick={tick} reduced={reduced} />
    <FeedPhone events={feed} cityName={cityName} />
  </div>
}
