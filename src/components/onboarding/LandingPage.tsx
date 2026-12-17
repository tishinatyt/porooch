import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import BrandLogo from '@/components/BrandLogo'
import EventMedia from '@/components/EventMedia'
import InstallQr from '@/components/InstallQr'
import { Icon } from '@/components/icons'
import { useOptionalDiscoveryCity } from '@/contexts/DiscoveryCityContext'
import { useAfishaPulse } from '@/hooks/useAfishaPulse'
import { DEFAULT_CITY } from '@/lib/cities'
import { TICKET_OPTIONS, eventsLabel, type TicketStatus } from '@/lib/afishaCompany'
import { eventCategoryLabel } from '@/components/home/eventLabels'
import type { PublicEventData } from '@/components/home/types'

const landingImage = (name: string) => `${import.meta.env?.BASE_URL ?? '/'}images/landing/${name}`

/** Що показує телефон, поки жива афіша не підвантажилась (або якщо вона порожня). */
type PhoneEvent = { id: string; title: string; category: string; cover: string | null; when: string; place: string }

const SAMPLE_EVENTS: PhoneEvent[] = [
  { id: 's1', title: 'Зимовий рок-концерт', category: 'music', cover: landingImage('poruch-concert.jpg'), when: 'Пт, 19:00', place: 'Палац культури' },
  { id: 's2', title: 'Кава й знайомства в центрі', category: 'food', cover: landingImage('poruch-coffee.jpg'), when: 'Сб, 11:00', place: 'Вал' },
  { id: 's3', title: 'Прогулянка набережною Десни', category: 'walk', cover: landingImage('poruch-walk.jpg'), when: 'Сб, 16:30', place: 'Набережна' },
  { id: 's4', title: 'Настолки після роботи', category: 'games', cover: landingImage('poruch-friends.jpg'), when: 'Нд, 18:00', place: 'Антикафе' },
]

function kyivWhen(iso: string) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const day = date.toLocaleDateString('uk-UA', { timeZone: 'Europe/Kyiv', weekday: 'short', day: 'numeric', month: 'short' })
  const time = date.toLocaleTimeString('uk-UA', { timeZone: 'Europe/Kyiv', hour: '2-digit', minute: '2-digit' })
  return `${day.charAt(0).toUpperCase()}${day.slice(1)}, ${time}`
}

function asPhoneEvent(event: PublicEventData): PhoneEvent {
  return { id: event.id, title: event.title, category: event.category, cover: event.cover_photo_url, when: kyivWhen(event.event_datetime), place: event.external?.venueName || event.address_text }
}

type Notice = { key: string; tone: 'violet' | 'amber' | 'mint'; title: string; text: string; meta: string }

/** Справжні події називаємо лише в чесних сповіщеннях («нове в афіші»); решта — загальні, без вигаданих людей на реальних подіях. */
function buildNotices(events: PhoneEvent[]): Notice[] {
  const [a, b = a] = events
  return [
    { key: `new-${a.id}`, tone: 'violet', title: 'Нове в афіші поруч', text: a.title, meta: a.when },
    { key: 'company', tone: 'mint', title: 'Шукаю компанію', text: 'Хтось іде на ту саму подію, що й ти', meta: 'Відкрий список — і йдіть разом' },
    { key: `also-${b.id}`, tone: 'violet', title: 'Теж в афіші', text: b.title, meta: b.when },
    { key: 'spare', tone: 'amber', title: 'Є зайвий квиток', text: 'Хтось із компанії віддає квиток за номіналом', meta: 'Чат події' },
    { key: 'chat', tone: 'mint', title: 'Чат події', text: '«Збираємось біля входу за 20 хвилин»', meta: '3 нових повідомлення' },
  ]
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReduced(media.matches)
    media.addEventListener?.('change', update)
    return () => media.removeEventListener?.('change', update)
  }, [])
  return reduced
}

/** Сповіщення-«квитки» біля телефона: нове з’являється кожні ~3,6 с зверху, попереднє ховається під нього стосом. */
function NoticeStack({ notices, reduced }: { notices: Notice[]; reduced: boolean }) {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (reduced) return
    const timer = setInterval(() => setTick(value => value + 1), 3600)
    return () => clearInterval(timer)
  }, [reduced])
  const count = notices.length
  const items = [{ id: tick - 1, notice: notices[(tick - 1 + count) % count], fresh: false }, { id: tick, notice: notices[tick % count], fresh: true }]
  return <div className="lp-notices" aria-hidden="true">
    {items.map(({ id, notice, fresh }) => <div key={id} className={`lp-notice lp-notice-${notice.tone} ${fresh ? 'is-new' : 'is-old'}`}>
      <span className="lp-notice-stub"><span className="lp-notice-mark">P</span></span>
      <span className="lp-notice-body">
        <span className="lp-notice-title">{notice.title}<span className="lp-notice-time">{fresh ? 'зараз' : '2 хв тому'}</span></span>
        <span className="lp-notice-text">{notice.text}</span>
        <span className="lp-notice-meta">{notice.meta}</span>
      </span>
    </div>)}
  </div>
}

/** Телефон із живою стрічкою Poruch: справжні події афіші міста повільно пропливають екраном. */
function Phone({ events, cityName }: { events: PhoneEvent[]; cityName: string }) {
  const loop = [...events, ...events]
  return <div className="lp-phone" aria-hidden="true">
    <div className="lp-phone-screen">
      <div className="lp-phone-status"><span>9:41</span><span className="lp-phone-island" /><span className="lp-phone-signal" /></div>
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
    </div>
  </div>
}

const DEMO_PEOPLE: { name: string; ticket: TicketStatus }[] = [
  { name: 'Олена', ticket: 'have' },
  { name: 'Андрій', ticket: 'not_yet' },
  { name: 'Марта', ticket: 'spare' },
]

/** Великий «квиток» із корінцем: подія з афіші й список «Шукаю компанію». Кнопки працюють — це демонстрація. */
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

export default function LandingPage({ onStart, onGoogleSignIn, error }: { onStart: () => void; onGoogleSignIn: () => void; error?: string | null }) {
  const cityContext = useOptionalDiscoveryCity()
  const city = cityContext?.city ?? DEFAULT_CITY
  const pulse = useAfishaPulse(city.name)
  const reduced = usePrefersReducedMotion()
  const live = useMemo(() => pulse.events.map(asPhoneEvent), [pulse.events])
  const phoneEvents = live.length >= 3 ? live.slice(0, 8) : SAMPLE_EVENTS
  const notices = useMemo(() => buildNotices(phoneEvents), [phoneEvents])

  return (
    <div className="landing-page lp relative min-h-[100dvh] overflow-x-clip text-brand-ink">
      <header className="relative mx-auto flex w-full max-w-[1200px] items-center justify-between gap-2 px-4 py-3 sm:px-6 sm:py-4">
        <BrandLogo className="w-24 sm:w-36" />
        <div className="flex items-center gap-2">
          <button type="button" onClick={onGoogleSignIn} className="h-10 rounded-xl border border-brand-border bg-white/80 px-3 text-[10px] font-extrabold text-brand-ink-soft backdrop-blur transition hover:border-brand-accent hover:text-brand-accent sm:px-4 sm:text-xs">УВІЙТИ З GOOGLE</button>
          <button type="button" onClick={onStart} className="h-10 rounded-xl bg-brand-accent px-4 text-xs font-extrabold text-white transition hover:bg-brand-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-accent sm:px-5">ПОЧАТИ</button>
        </div>
      </header>
      {error && <div role="alert" className="relative mx-auto mb-3 w-[calc(100%-2rem)] max-w-[1200px] rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 sm:w-[calc(100%-3rem)]">{error}</div>}

      <main className="relative">
        <section className="lp-hero landing-hero" aria-labelledby="landing-title">
          <div className="lp-hero-copy">
            <h1 id="landing-title" className="lp-title">Хтось поруч уже йде туди&nbsp;ж, куди й&nbsp;ти.</h1>
            <p className="lp-lead">Афіша міста й зустрічі від людей поруч — в одній стрічці. Обирай подію, тисни «Шукаю компанію» — і йди разом зі своїми.</p>
            <div className="landing-hero-actions lp-actions">
              <button type="button" onClick={onStart} className="landing-hero-action">Знайти подію</button>
              <Link to="/create" className="landing-hero-action">Створити подію</Link>
            </div>
            {pulse.weekCount ? <Link to="/?when=week" className="lp-live"><span className="lp-live-dot" aria-hidden="true" />{city.name}: {eventsLabel(pulse.weekCount)} в афіші цього тижня</Link> : null}
            <p className="landing-hero-organizer lp-organizer">Створюй свої події та продавай на них квитки разом з Poruch.fun</p>
            <div className="lp-qr">
              <InstallQr className="h-[92px] w-[92px] flex-none" />
              <p><span>Відкрий на телефоні</span>Наведи камеру — Poruch відкриється з кнопкою «Встановити».</p>
            </div>
          </div>
          <div className="lp-hero-stage">
            <span className="lp-stage-glow" aria-hidden="true" />
            <Phone events={phoneEvents} cityName={city.name} />
            <NoticeStack notices={notices} reduced={reduced} />
          </div>
        </section>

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

        <section className="lp-section lp-meet" aria-labelledby="lp-meet-title">
          <div className="lp-meet-photos" aria-hidden="true">
            <figure className="lp-photo lp-photo-a"><img src={landingImage('poruch-coffee.jpg')} alt="" loading="lazy" /><figcaption>Кава о сьомій</figcaption></figure>
            <figure className="lp-photo lp-photo-b"><img src={landingImage('poruch-walk.jpg')} alt="" loading="lazy" /><figcaption>Прогулянка містом</figcaption></figure>
            <figure className="lp-photo lp-photo-c"><img src={landingImage('poruch-friends.jpg')} alt="" loading="lazy" /><figcaption>Настолки в п’ятницю</figcaption></figure>
            <div className="lp-match"><span className="lp-match-count">3 збіги</span><span className="lp-match-label">Спільні інтереси</span><span className="lp-match-chips"><i>Кава</i><i>Музика</i><i>Настільні ігри</i></span></div>
          </div>
          <div className="lp-meet-copy">
            <h2 id="lp-meet-title" className="lp-h2">А ще — зустрічі від людей поруч</h2>
            <p className="lp-text">Кава о сьомій, прогулянка набережною, настолки в п’ятницю. Створи зустріч за хвилину й сам вирішуй, хто долучиться: вільний вхід, за підтвердженням або лише за посиланням.</p>
            <p className="lp-text">У профілі одразу видно, що вас єднає, — зі спільних інтересів легко почати розмову.</p>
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

        <footer className="mx-auto flex w-full max-w-[1200px] flex-wrap items-center justify-between gap-3 px-4 py-6 text-xs text-brand-ink-muted sm:px-6">
          <Link to="/" className="font-bold text-brand-accent">Подивитися афішу без реєстрації</Link>
          <span><Link to="/privacy" className="underline-offset-2 hover:underline">Політика конфіденційності</Link> · <Link to="/terms" className="underline-offset-2 hover:underline">Умови користування</Link></span>
        </footer>
      </main>
    </div>
  )
}
