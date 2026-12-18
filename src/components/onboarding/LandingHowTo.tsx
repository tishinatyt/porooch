import { type ReactNode } from 'react'
import EventMedia from '@/components/EventMedia'
import { Icon, type IconName } from '@/components/icons'
import { eventCategoryLabel } from '@/components/home/eventLabels'
import { ChatPhone, EventPhone, PhoneFrame, useTicker } from './LandingPhones'
import { SAMPLE_EVENTS, type PhoneEvent } from './landingData'

/*
 * «Від афіші — до зустрічі»: екрани застосунку з поясненням, що робити на кожному кроці
 * (як у «Друзів»: велика картка з телефоном збоку, далі картки з телефоном знизу).
 * Афіша на першому екрані — справжня; люди й повідомлення на інших екранах — ілюстрація.
 */

function TabBar({ active }: { active: 'home' | 'map' | 'plus' | 'chat' | 'me' }) {
  const items: [typeof active, IconName][] = [['home', 'home'], ['map', 'map'], ['plus', 'plus'], ['chat', 'message'], ['me', 'user']]
  return <div className="lp-phone-nav">{items.map(([key, icon]) => <span key={key} className={`${key === 'plus' ? 'lp-phone-plus' : ''} ${key === active ? 'is-active' : ''}`}><Icon name={icon} className="h-4 w-4" /></span>)}</div>
}

/** Афіша з фільтром «Коли» і категоріями — те, що людина бачить першим. */
function FeedScreen({ events, cityName }: { events: PhoneEvent[]; cityName: string }) {
  return <PhoneFrame className="lp-how-device">
    <div className="lp-phone-bar">
      <span className="lp-phone-city"><Icon name="pin" className="h-3.5 w-3.5" />{cityName}</span>
      <span className="lp-phone-logo">poruch</span>
    </div>
    <div className="lp-hw-chips"><span>Будь-коли</span><span className="is-active">Сьогодні</span><span>Завтра</span><span>Вихідні</span></div>
    <div className="lp-hw-cats"><span className="is-active">Усі</span><span>Музика</span><span>Театр</span><span>Кіно</span><span>Спорт</span></div>
    <div className="lp-hw-list">
      {events.slice(0, 4).map(event => <div key={event.id} className="lp-phone-card">
        <EventMedia category={event.category} coverUrl={event.cover} compactFallback className="lp-phone-cover" />
        <div className="lp-phone-card-body">
          <span className="lp-phone-chip">{eventCategoryLabel(event.category)}</span>
          <span className="lp-phone-title">{event.title}</span>
          <span className="lp-phone-meta">{event.when}{event.place ? `, ${event.place}` : ''}</span>
          <span className="lp-phone-company"><Icon name="users" className="h-3 w-3" />Шукаю компанію</span>
        </div>
      </div>)}
    </div>
    <TabBar active="home" />
  </PhoneFrame>
}

/** Створення власної зустрічі: назва, коли, де і хто може долучитися. */
function CreateScreen({ tick }: { tick: number }) {
  const modes = ['Вільний вхід', 'За підтвердженням', 'Лише за посиланням']
  const mode = tick % modes.length
  return <PhoneFrame className="lp-how-device">
    <div className="lp-ev-top"><Icon name="chevron" className="h-4 w-4 rotate-180" /><span>Нова подія</span><span className="lp-hw-ghost" /></div>
    <div className="lp-hw-form">
      <div className="lp-hw-seg"><span>Особиста</span><span className="is-active">Публічна</span></div>
      <label>Що робимо?<span className="lp-hw-input">Кава й настолки після роботи</span></label>
      <div className="lp-hw-row">
        <label>Коли<span className="lp-hw-input"><Icon name="calendar" className="h-3 w-3" />Сб, 18:30</span></label>
        <label>Скільки людей<span className="lp-hw-input"><Icon name="users" className="h-3 w-3" />до 6</span></label>
      </div>
      <label>Де<span className="lp-hw-input"><Icon name="pin" className="h-3 w-3" />Антикафе на Валу</span></label>
      <p className="lp-hw-label">Хто може долучитися</p>
      <div className="lp-hw-modes">{modes.map((text, index) => <span key={text} className={index === mode ? 'is-active' : ''}>{text}</span>)}</div>
      <span className="lp-hw-submit">Опублікувати</span>
    </div>
    <TabBar active="plus" />
  </PhoneFrame>
}

/** Карта: що відбувається навколо, з відстанню. Точки — ілюстрація. */
function MapScreen({ tick, events }: { tick: number; events: PhoneEvent[] }) {
  const pins = [{ x: 28, y: 30, n: 3 }, { x: 62, y: 22, n: 1 }, { x: 48, y: 48, n: 2 }, { x: 74, y: 58, n: 1 }, { x: 22, y: 64, n: 4 }]
  const active = tick % pins.length
  const event = events[active % events.length]
  return <PhoneFrame className="lp-how-device">
    <div className="lp-hw-map">
      <span className="lp-hw-river" />
      <span className="lp-hw-road lp-hw-road-a" /><span className="lp-hw-road lp-hw-road-b" /><span className="lp-hw-road lp-hw-road-c" />
      <span className="lp-hw-me" style={{ left: '50%', top: '40%' }} />
      {pins.map((pin, index) => <span key={index} className={`lp-hw-pin ${index === active ? 'is-active' : ''}`} style={{ left: `${pin.x}%`, top: `${pin.y}%` }}>{pin.n}</span>)}
      <div className="lp-hw-search"><Icon name="pin" className="h-3 w-3" />Поруч зі мною, до 2 км</div>
      <div key={active} className="lp-hw-sheet">
        <EventMedia category={event.category} coverUrl={event.cover} compactFallback className="lp-hw-sheet-cover" />
        <span className="lp-hw-sheet-body"><b>{event.title}</b><span>{event.when}</span><em>{(0.4 + active * 0.35).toFixed(1).replace('.', ',')} км від тебе</em></span>
      </div>
    </div>
    <TabBar active="map" />
  </PhoneFrame>
}

/** Профіль: інтереси, збіги з тобою і нагадування в Telegram. */
function ProfileScreen() {
  const interests: [string, boolean][] = [['Кава', true], ['Музика', true], ['Настільні ігри', true], ['Подорожі', false], ['Кіно', false]]
  return <PhoneFrame className="lp-how-device">
    <div className="lp-ev-top"><Icon name="chevron" className="h-4 w-4 rotate-180" /><span>Профіль</span><span className="lp-hw-ghost" /></div>
    <div className="lp-hw-profile">
      <span className="lp-hw-avatar">О</span>
      <b className="lp-hw-name">Олена, 27</b>
      <span className="lp-hw-city"><Icon name="pin" className="h-3 w-3" />Чернігів</span>
      <span className="lp-hw-match"><i>3 збіги</i>Спільні інтереси з вами</span>
      <div className="lp-hw-tags">{interests.map(([name, shared]) => <span key={name} className={shared ? 'is-shared' : ''}>{name}</span>)}</div>
      <div className="lp-hw-tg"><span className="lp-hw-tg-icon"><Icon name="bell" className="h-3.5 w-3.5" /></span><span><b>Нагадування в Telegram</b>За добу й за 2 години до зустрічі</span><span className="lp-hw-switch" /></div>
      <span className="lp-hw-submit">Написати</span>
    </div>
    <TabBar active="me" />
  </PhoneFrame>
}

function Card({ title, children, phone, wide = false }: { title: string; children: ReactNode; phone: ReactNode; wide?: boolean }) {
  return <li className={`lp-how-card ${wide ? 'is-wide' : ''}`}>
    <div className="lp-how-text"><h3>{title}</h3>{children}</div>
    <div className="lp-how-phone" aria-hidden="true">{phone}</div>
  </li>
}

export default function LandingHowTo({ feed, cityName, reduced }: { feed: PhoneEvent[]; cityName: string; reduced: boolean }) {
  const tick = useTicker(1600, reduced)
  const slow = Math.floor(tick / 2)
  const sample = SAMPLE_EVENTS[0]
  return <section className="lp-section lp-how" aria-labelledby="lp-how-title">
    <div className="lp-how-head">
      <h2 id="lp-how-title" className="lp-h2">Від афіші — до зустрічі</h2>
      <p className="lp-text">Шість екранів — і зрозуміло, що робити в Poruch: знайти подію, не йти самому, домовитись і зібрати своїх.</p>
    </div>
    <ul className="lp-how-grid">
      <Card wide title="Знайди, куди піти сьогодні" phone={<FeedScreen events={feed} cityName={cityName} />}>
        <p>Уся афіша міста й зустрічі від людей поруч — в одній стрічці, без десятка пабліків.</p>
        <ol className="lp-how-steps">
          <li>Обери місто й «Коли»: сьогодні, завтра чи вихідні.</li>
          <li>Відфільтруй за настроєм: музика, театр, кіно, спорт.</li>
          <li>Відкрий подію — там ціна, місце і хто вже йде.</li>
        </ol>
      </Card>
      <Card title="Не йди сам" phone={<EventPhone event={sample} tick={slow} />}>
        <p>На події з афіші тисни «Шукаю компанію» і скажи, чи є квиток. Побачиш, хто ще йде і в кого є зайвий.</p>
      </Card>
      <Card title="Домовтеся в чаті" phone={<ChatPhone event={sample} tick={tick} reduced={reduced} />}>
        <p>У кожної події свій чат: де зустрітися, хто бере квитки, о котрій біля входу.</p>
      </Card>
      <Card title="Збери своїх за хвилину" phone={<CreateScreen tick={slow} />}>
        <p>Кава, прогулянка, настолки: назва, час і місце. А хто долучиться — вирішуєш ти.</p>
      </Card>
      <Card title="Що поруч — на карті" phone={<MapScreen tick={slow} events={feed} />}>
        <p>Події навколо тебе з відстанню: обирай те, що в десяти хвилинах пішки.</p>
      </Card>
      <Card title="Профіль, що знайомить за тебе" phone={<ProfileScreen />}>
        <p>Інтереси в профілі одразу показують, що вас єднає. А про зустрічі нагадає Telegram.</p>
      </Card>
    </ul>
  </section>
}
