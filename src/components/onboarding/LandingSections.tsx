import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import EventMedia from '@/components/EventMedia'
import InstallQr from '@/components/InstallQr'
import { Icon, type IconName } from '@/components/icons'
import { TICKET_OPTIONS, eventsLabel, type TicketStatus } from '@/lib/afishaCompany'
import type { PublicEventData } from '@/components/home/types'
import { useTicker } from './LandingPhones'
import { SAMPLE_EVENTS, asPhoneEvent, kyivTime, landingImage, type PhoneEvent } from './landingData'

const DEMO_PEOPLE: { name: string; ticket: TicketStatus }[] = [
  { name: 'Олена', ticket: 'have' },
  { name: 'Андрій', ticket: 'not_yet' },
  { name: 'Марта', ticket: 'spare' },
]

/** Великий «квиток» із корінцем: подія й список «Шукаю компанію». Кнопки працюють — це демонстрація. */
function CompanyTicket({ event }: { event: PhoneEvent }) {
  const [mine, setMine] = useState<TicketStatus | null>(null)
  const people = mine ? [...DEMO_PEOPLE, { name: 'Ти', ticket: mine }] : DEMO_PEOPLE
  return <div className="lp-ticket">
    <div className="lp-ticket-main">
      <EventMedia category={event.category} coverUrl={event.cover} alt="" className="lp-ticket-cover" />
      <div className="lp-ticket-info">
        <span className="lp-ticket-when">{event.when}</span>
        <h3 className="lp-ticket-title">{event.title}</h3>
        {event.place && <span className="lp-ticket-place"><Icon name="pin" className="h-3.5 w-3.5" />{event.place}</span>}
      </div>
    </div>
    <div className="lp-ticket-stub">
      <p className="lp-ticket-question">Йду вперше. Хто зі мною?</p>
      <ul className="lp-ticket-people">
        {people.map(person => <li key={person.name} className={person.name === 'Ти' ? 'is-me' : ''}>
          <span className="lp-ticket-avatar">{person.name.charAt(0)}</span>
          <span className="lp-ticket-name">{person.name}</span>
          <span className={`lp-ticket-badge is-${person.ticket}`}>{TICKET_OPTIONS.find(option => option.key === person.ticket)!.badge}</span>
        </li>)}
      </ul>
      <p className="lp-ticket-ask" id="lp-ticket-ask">Квиток уже є?</p>
      <div className="lp-ticket-choices" role="group" aria-labelledby="lp-ticket-ask">
        {TICKET_OPTIONS.map(option => <button key={option.key} type="button" aria-pressed={mine === option.key} onClick={() => setMine(current => current === option.key ? null : option.key)}>{option.choice}</button>)}
      </div>
    </div>
  </div>
}

type Venue = { key: string; place: string; lat: number; lng: number; events: PhoneEvent[] }

function shortDay(time: number) {
  const day = new Date(time).toLocaleDateString('uk-UA', { timeZone: 'Europe/Kyiv', weekday: 'short', day: 'numeric' })
  return day.charAt(0).toUpperCase() + day.slice(1)
}

/**
 * Афіша на мапі: справжні місця найближчих подій навколо центру міста, кожне по черзі «світиться»,
 * поруч — найближчі події зі справжніми посиланнями. Без координат хоча б двох місць блоку немає — вигадувати точки не будемо.
 */
function AfishaMap({ upcoming, total, weekCount, cityName, center, reduced }: { upcoming: PublicEventData[]; total: number | null; weekCount: number | null; cityName: string; center: { lat: number; lng: number }; reduced: boolean }) {
  const events = useMemo(() => upcoming.map(asPhoneEvent).filter(event => event.startsAt > Date.now() - 3 * 3600e3).sort((left, right) => left.startsAt - right.startsAt), [upcoming])
  const venues = useMemo(() => {
    const byKey = new Map<string, Venue>()
    for (const event of events) {
      if (event.lat == null || event.lng == null) continue
      const key = `${event.lat.toFixed(3)}:${event.lng.toFixed(3)}`
      const venue = byKey.get(key) ?? { key, place: event.place || event.title, lat: event.lat, lng: event.lng, events: [] }
      venue.events.push(event)
      byKey.set(key, venue)
    }
    return [...byKey.values()].slice(0, 8)
  }, [events])
  const tick = useTicker(2400, reduced)
  const [hovered, setHovered] = useState<string | null>(null)
  if (venues.length < 2) return null
  const active = hovered ?? venues[tick % venues.length].key

  const kmX = (lng: number, lat: number) => (lng - center.lng) * 111.32 * Math.cos(lat * Math.PI / 180)
  const kmY = (lat: number) => (lat - center.lat) * 110.57
  const farthest = Math.max(...venues.map(venue => Math.hypot(kmX(venue.lng, venue.lat), kmY(venue.lat))))
  // Кільця мають рівні круглі кроки: 0,5 / 1 / 1,5 км, 1 / 2 / 3 км…
  const radiusKm = [1.5, 3, 4.5, 6, 9].find(value => value >= farthest * 1.1) ?? 9
  const R = 184
  const point = (venue: Venue) => {
    const x = kmX(venue.lng, venue.lat), y = kmY(venue.lat), distance = Math.hypot(x, y), scale = distance > radiusKm ? radiusKm / distance : 1
    return { x: 320 + x * scale / radiusKm * R, y: 210 - y * scale / radiusKm * R }
  }
  const activeVenue = venues.find(venue => venue.key === active)!
  const activePoint = point(activeVenue)
  const labelLeft = activePoint.x > 320
  const list = events.slice(0, 6)

  return <section className="lp-section lp-map" aria-labelledby="lp-map-title">
    <div className="lp-map-copy">
      <h2 id="lp-map-title" className="lp-h2">Афіша на мапі міста</h2>
      <p className="lp-text">{cityName}: {eventsLabel(total ?? events.length)} в афіші{weekCount ? `, з них ${weekCount} — цього тижня` : ''}. Обери — і подивись, хто вже шукає компанію.</p>
      <ul className="lp-map-list">
        {list.map(event => <li key={event.id}>
          <Link to={event.path ?? '/'} onMouseEnter={() => setHovered(venues.find(venue => venue.events.includes(event))?.key ?? null)} onMouseLeave={() => setHovered(null)}
            className={venues.find(venue => venue.key === active)?.events.includes(event) ? 'is-active' : ''}>
            <span className="lp-map-date"><b>{shortDay(event.startsAt)}</b>{kyivTime(new Date(event.startsAt).toISOString())}</span>
            <span className="lp-map-event"><b>{event.title}</b><span>{event.place}</span></span>
            <Icon name="chevron" className="h-4 w-4 flex-none" />
          </Link>
        </li>)}
      </ul>
    </div>
    <div className="lp-map-board">
      <svg viewBox="0 0 640 420" role="img" aria-label={`Місця найближчих подій на мапі: ${cityName}`}>
        <defs>
          <radialGradient id="lp-map-glow" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#ffffff" stopOpacity=".95" /><stop offset="1" stopColor="#ffffff" stopOpacity="0" /></radialGradient>
        </defs>
        <circle cx="320" cy="210" r={R + 20} fill="url(#lp-map-glow)" />
        {[1, 2, 3].map(step => <g key={step}>
          <circle cx="320" cy="210" r={R * step / 3} fill="none" stroke="#6846ff" strokeOpacity=".22" strokeWidth="1.5" strokeDasharray="4 7" />
          <text x={320 + R * step / 3 * 0.7071 + 6} y={210 - R * step / 3 * 0.7071 - 6} className="lp-map-ring">{(radiusKm * step / 3).toLocaleString('uk-UA', { maximumFractionDigits: 1 })} км</text>
        </g>)}
        {venues.map(venue => { const p = point(venue); return <line key={`l-${venue.key}`} x1="320" y1="210" x2={p.x} y2={p.y} stroke="#6846ff" strokeOpacity={venue.key === active ? .55 : .14} strokeWidth="1.5" strokeDasharray="3 6" /> })}
        <circle cx="320" cy="210" r="6" fill="#17171c" />
        <text x="320" y="234" textAnchor="middle" className="lp-map-center">центр</text>
        {venues.map((venue, index) => { const p = point(venue); const on = venue.key === active; return <g key={venue.key} className={on ? 'lp-pin is-active' : 'lp-pin'} onMouseEnter={() => setHovered(venue.key)} onMouseLeave={() => setHovered(null)}>
          {!reduced && <circle cx={p.x} cy={p.y} r="9" className="lp-pin-pulse" style={{ animationDelay: `${(index % 4) * 0.45}s` }} />}
          <circle cx={p.x} cy={p.y} r={on ? 11 : 8} fill="#6846ff" stroke="#fff" strokeWidth="3" />
          {venue.events.length > 1 && <text x={p.x} y={p.y + 3.5} textAnchor="middle" className="lp-pin-count">{venue.events.length}</text>}
        </g> })}
        <g className="lp-map-tag" transform={`translate(${labelLeft ? activePoint.x - 18 : activePoint.x + 18} ${activePoint.y - 20})`}>
          <text textAnchor={labelLeft ? 'end' : 'start'} className="lp-map-tag-place">{activeVenue.place.length > 30 ? `${activeVenue.place.slice(0, 29)}…` : activeVenue.place}</text>
          <text dy="1.45em" textAnchor={labelLeft ? 'end' : 'start'} className="lp-map-tag-event">{activeVenue.events[0].title.length > 34 ? `${activeVenue.events[0].title.slice(0, 33)}…` : activeVenue.events[0].title}</text>
        </g>
      </svg>
    </div>
  </section>
}

type Feature = { title: string; text: string; icon: IconName; tone: 'lav' | 'peach' | 'mint'; art: () => ReactNode }

const FEATURES: Feature[] = [
  { title: 'Шукаю компанію', text: 'Позначся на події з афіші — і побачиш, хто ще йде і в кого є зайвий квиток.', icon: 'users', tone: 'lav', art: () => <div className="lp-art-company">
    <span className="lp-art-faces"><i>О</i><i>А</i><i>М</i><i className="is-plus">+2</i></span>
    <span className="lp-art-badges"><span className="lp-ticket-badge is-have">з квитком</span><span className="lp-ticket-badge is-spare">+1 зайвий</span></span>
  </div> },
  { title: 'Чат у кожній події', text: 'Домовтеся, де зустрітися, ще до початку — без пошуку одне одного в месенджерах.', icon: 'message', tone: 'peach', art: () => <div className="lp-art-chat">
    <span className="lp-art-bubble">Біля входу о 18:40?</span>
    <span className="lp-art-bubble is-mine">Так, вже йду</span>
    <span className="lp-chat-typing"><i /><i /><i /></span>
  </div> },
  { title: 'Нагадаємо вчасно', text: 'За добу й за 2 години до твоєї зустрічі — у Telegram, щойно підключиш його в профілі.', icon: 'bell', tone: 'mint', art: () => <div className="lp-art-remind">
    <span className="lp-art-tg"><Icon name="bell" className="h-4 w-4" /></span>
    <span className="lp-art-remind-card"><b>Через 2 години</b>Кава й знайомства в центрі, 19:00</span>
  </div> },
  { title: 'Спільні інтереси', text: 'У профілі одразу видно, що вас єднає. З цього легко почати розмову.', icon: 'sparkles', tone: 'lav', art: () => <div className="lp-art-match">
    <span className="lp-match-count">3 збіги</span>
    <span className="lp-match-chips"><i>Кава</i><i>Музика</i><i>Настільні ігри</i></span>
  </div> },
  { title: 'Хто долучиться — вирішуєш ти', text: 'Вільний вхід, за підтвердженням або приватна зустріч, яку бачать лише ті, кому ти надішлеш посилання.', icon: 'userCheck', tone: 'peach', art: () => <div className="lp-art-modes">
    <span>Вільний вхід</span><span>За підтвердженням</span><span className="is-active">Лише за посиланням</span>
  </div> },
  { title: 'Афіша міста', text: 'Концерти, театр і стендап в одній стрічці із зустрічами від людей. Квиток купуєш в організатора.', icon: 'calendar', tone: 'mint', art: () => <div className="lp-art-afisha">
    <span className="lp-art-stub"><b>Концерт</b>Сб, 18:00</span>
    <span className="lp-art-stub"><b>Театр</b>Нд, 17:00</span>
    <span className="lp-art-stub"><b>Стендап</b>Пт, 19:00</span>
  </div> },
]

export default function LandingSections({ cityName, cityCenter, upcoming, total, weekCount, onStart, reduced }: { cityName: string; cityCenter: { lat: number; lng: number }; upcoming: PublicEventData[]; total: number | null; weekCount: number | null; onStart: () => void; reduced: boolean }) {
  return <>
    <section className="lp-section lp-company" aria-labelledby="lp-company-title">
      <div className="lp-company-copy">
        <h2 id="lp-company-title" className="lp-h2">Квиток є, а компанії нема?</h2>
        <p className="lp-text">На кожній події з афіші є список «Шукаю компанію». Позначся, скажи, чи є в тебе квиток, — і побачиш, хто ще йде.</p>
        <ol className="lp-steps">
          <li><b>Відкрий подію з афіші.</b> Концерти, стендап, театр і вечірки міста. Квиток купуєш в організатора.</li>
          <li><b>Тисни «Шукаю компанію».</b> Відповідь на «Квиток уже є?» одразу ставить тебе в список.</li>
          <li><b>Домовтеся в чаті події.</b> Де зустрітися і хто бере зайвий квиток — усе там.</li>
        </ol>
      </div>
      <CompanyTicket event={SAMPLE_EVENTS[0]} />
    </section>

    <AfishaMap upcoming={upcoming} total={total} weekCount={weekCount} cityName={cityName} center={cityCenter} reduced={reduced} />

    <section className="lp-section lp-features" aria-labelledby="lp-features-title">
      <h2 id="lp-features-title" className="lp-h2">Усе, щоб зустріч відбулася</h2>
      <ul className="lp-feature-grid">
        {FEATURES.map(feature => <li key={feature.title} className={`lp-feature lp-tone-${feature.tone}`}>
          <div className="lp-feature-art" aria-hidden="true">{feature.art()}</div>
          <h3><Icon name={feature.icon} className="h-4.5 w-4.5" />{feature.title}</h3>
          <p>{feature.text}</p>
        </li>)}
      </ul>
    </section>

    <section className="lp-section lp-meet" aria-labelledby="lp-meet-title">
      <div className="lp-meet-photos" aria-hidden="true">
        <figure className="lp-photo lp-photo-a"><img src={landingImage('poruch-coffee.jpg')} alt="" loading="lazy" /><figcaption>Кава о сьомій</figcaption></figure>
        <figure className="lp-photo lp-photo-b"><img src={landingImage('poruch-walk.jpg')} alt="" loading="lazy" /><figcaption>Прогулянка містом</figcaption></figure>
        <figure className="lp-photo lp-photo-c"><img src={landingImage('poruch-friends.jpg')} alt="" loading="lazy" /><figcaption>Настолки в п’ятницю</figcaption></figure>
      </div>
      <div className="lp-meet-copy">
        <h2 id="lp-meet-title" className="lp-h2">А ще — зустрічі від людей поруч</h2>
        <p className="lp-text">Кава о сьомій, прогулянка набережною, настолки в п’ятницю. Створи зустріч за хвилину або приєднуйся до чужої — з тими, хто поруч і тобі підходить.</p>
        <button type="button" onClick={onStart} className="lp-ghost-cta">Знайти своїх<Icon name="chevron" className="h-4 w-4" /></button>
      </div>
    </section>

    <section className="lp-final" aria-labelledby="lp-final-title">
      <div className="lp-final-copy">
        <h2 id="lp-final-title" className="lp-h2">Встанови Poruch на телефон</h2>
        <p className="lp-text">Без магазину застосунків: відкрий poruch.fun і натисни «Встановити». Нагадування про твої події й нові повідомлення в чатах — у Telegram.</p>
        <button type="button" onClick={onStart} className="lp-final-cta">Почати<Icon name="chevron" className="h-4 w-4" /></button>
      </div>
      <div className="lp-final-qr"><InstallQr className="h-36 w-36" /><span>Наведи камеру телефона</span></div>
    </section>
  </>
}
