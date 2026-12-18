import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { markLandingSeen } from '@/lib/landingSeen'
import BrandLogo from '@/components/BrandLogo'
import InstallQr from '@/components/InstallQr'
import { useOptionalDiscoveryCity } from '@/contexts/DiscoveryCityContext'
import { useAfishaPulse } from '@/hooks/useAfishaPulse'
import { DEFAULT_CITY } from '@/lib/cities'
import { eventsLabel, plural } from '@/lib/afishaCompany'
import { PhoneFan, useTicker } from './LandingPhones'
import { SAMPLE_EVENTS, asPhoneEvent, relativeWhen, type PhoneEvent } from './landingData'

// Усе нижче першого екрана вантажиться окремо: перший екран з’являється швидше.
const LandingSections = lazy(() => import('./LandingSections'))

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

/** Сповіщення-«квитки»: нове з’являється зверху, попереднє ховається під нього стосом. */
function NoticeStack({ notices, reduced }: { notices: Notice[]; reduced: boolean }) {
  const tick = useTicker(3600, reduced)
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

/** «Найближче поруч:» — справжні найближчі події міста по черзі, як табло. Без живої афіші рядка немає. */
function NextUp({ events, reduced }: { events: PhoneEvent[]; reduced: boolean }) {
  const tick = useTicker(2800, reduced)
  if (!events.length) return null
  const event = events[tick % events.length]
  const label = <><span className="lp-next-when">{relativeWhen(new Date(event.startsAt).toISOString())}</span><b className="lp-next-title">{event.title}</b></>
  return <p className="lp-next">
    <span className="lp-next-label">Найближче поруч:</span>
    <span className="lp-next-slot">
      {event.path ? <Link key={`${event.id}-${tick}`} to={event.path} className="lp-next-item">{label}</Link> : <span key={`${event.id}-${tick}`} className="lp-next-item">{label}</span>}
    </span>
  </p>
}

export default function LandingPage({ onStart, onGoogleSignIn, error }: { onStart: () => void; onGoogleSignIn: () => void; error?: string | null }) {
  const cityContext = useOptionalDiscoveryCity()
  const city = cityContext?.city ?? DEFAULT_CITY
  const pulse = useAfishaPulse(city.name)
  const reduced = usePrefersReducedMotion()
  const live = useMemo(() => pulse.events.map(asPhoneEvent), [pulse.events])
  const feed = live.length >= 3 ? live.slice(0, 8) : SAMPLE_EVENTS
  const notices = useMemo(() => buildNotices(feed), [feed])
  const upcoming = useMemo(() => live.filter(event => event.startsAt > Date.now()).slice(0, 6), [live])
  const navigate = useNavigate()
  // «Знайти подію» opens the afisha itself, no sign-up needed; the root then shows the feed from now on.
  const openAfisha = () => { markLandingSeen(); navigate('/'); window.scrollTo(0, 0) }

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
            <h1 id="landing-title" className="lp-title">Немає компанії&nbsp;— доєднуйся до&nbsp;наших.<span className="lp-title-sub">Створюй власні події та збирай друзів.</span></h1>
            <NextUp events={upcoming} reduced={reduced} />
            <p className="lp-lead">Афіша міста й зустрічі від людей поруч — в одній стрічці. Обирай подію, тисни «Шукаю компанію» — і йди разом зі своїми.</p>
            <div className="landing-hero-actions lp-actions">
              <button type="button" onClick={openAfisha} className="landing-hero-action">Знайти подію</button>
              <Link to="/create" className="landing-hero-action">Створити подію</Link>
            </div>
            {pulse.weekCount ? <Link to="/?when=week" onClick={markLandingSeen} className="lp-live"><span className="lp-live-dot" aria-hidden="true" />{city.name}: {eventsLabel(pulse.weekCount)} в афіші цього тижня</Link> : null}
            <p className="landing-hero-organizer lp-organizer">Створюй свої події та продавай на них квитки разом з Poruch.fun</p>
            <div className="lp-qr">
              <InstallQr className="h-[92px] w-[92px] flex-none" />
              <p><span>Відкрий на телефоні</span>Наведи камеру — Poruch відкриється з кнопкою «Встановити».</p>
            </div>
          </div>
          <div className="lp-hero-stage">
            <span className="lp-stage-glow" aria-hidden="true" />
            <PhoneFan feed={feed} cityName={city.name} reduced={reduced} />
            <NoticeStack notices={notices} reduced={reduced} />
          </div>
        </section>

        <ul className="lp-strip" aria-label="Poruch у цифрах">
          {pulse.total ? <li><b>{pulse.total >= 100 ? '100+' : pulse.total}</b><span>{plural(pulse.total, 'подія', 'події', 'подій')} в афіші міста</span></li> : null}
          {pulse.weekCount ? <li><b>{pulse.weekCount}</b><span>з них цього тижня</span></li> : null}
          <li><b>0 ₴</b><span>щоб шукати компанію й ходити на зустрічі</span></li>
          <li><b>1 тап</b><span>щоб позначитись «Шукаю компанію»</span></li>
        </ul>

        <Suspense fallback={<div className="min-h-[60vh]" />}>
          <LandingSections cityName={city.name} cityCenter={{ lat: city.lat, lng: city.lng }} upcoming={pulse.events} total={pulse.total} weekCount={pulse.weekCount} onStart={onStart} reduced={reduced} />
        </Suspense>

        <footer className="mx-auto flex w-full max-w-[1200px] flex-wrap items-center justify-between gap-3 px-4 py-6 text-xs text-brand-ink-muted sm:px-6">
          <Link to="/" onClick={() => { markLandingSeen(); window.scrollTo(0, 0) }} className="font-bold text-brand-accent">Подивитися афішу без реєстрації</Link>
          <span><Link to="/privacy" className="underline-offset-2 hover:underline">Політика конфіденційності</Link> · <Link to="/terms" className="underline-offset-2 hover:underline">Умови користування</Link></span>
        </footer>
      </main>
    </div>
  )
}
