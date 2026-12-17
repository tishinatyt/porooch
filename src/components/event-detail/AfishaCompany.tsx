import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import ProfileAvatar from '@/components/ProfileAvatar'
import { Icon } from '@/components/icons'
import { useAuth } from '@/contexts/AuthContext'
import { useAfishaCompany } from '@/hooks/useAfishaCompany'
import { TICKET_OPTIONS, seekersLabel, sharedInterests, ticketBadge, type CompanyPerson, type TicketStatus } from '@/lib/afishaCompany'

const BADGE_TONE: Record<TicketStatus, string> = {
  have: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  not_yet: 'border-brand-border bg-brand-surface-muted text-brand-ink-soft',
  spare: 'border-amber-200 bg-amber-50 text-amber-900',
}

function PersonRow({ person, isMe, myInterests }: { person: CompanyPerson; isMe: boolean; myInterests: string[] | undefined }) {
  const shared = isMe ? [] : sharedInterests(myInterests, person.interests)
  return <li className="flex items-center gap-3 py-2.5">
    <ProfileAvatar profile={{ id: person.userId, name: person.name, avatar_url: person.avatarUrl, interests: person.interests }} className="grid h-10 w-10 flex-none place-items-center overflow-hidden rounded-full bg-brand-accent-soft text-sm font-extrabold text-brand-accent" />
    <div className="min-w-0 flex-1">
      <p className="truncate text-sm font-bold text-brand-ink">{isMe ? `${person.name} (ви)` : person.name}</p>
      {shared.length > 0 && <p className="truncate text-[11px] text-brand-ink-muted" title={shared.join(', ')}>Спільне з вами: {shared.slice(0, 3).join(', ').toLocaleLowerCase('uk-UA')}</p>}
    </div>
    <span className={`flex-none rounded-full border px-2.5 py-1 text-[11px] font-extrabold ${BADGE_TONE[person.ticket]}`}>{ticketBadge(person.ticket)}</span>
  </li>
}

/**
 * «Шукаю компанію» на сторінці події з афіші: хто йде на цю дату і чи є в них квиток.
 * Відповідь на «Квиток уже є?» і є позначкою — окремої кнопки «приєднатися» немає.
 */
export default function AfishaCompany({ eventId, ended, onOpenChat }: { eventId: string; ended: boolean; onOpenChat: () => void }) {
  const { supaUser, profile } = useAuth()
  const userId = supaUser?.id ?? null
  const navigate = useNavigate()
  const { hash } = useLocation()
  const ref = useRef<HTMLElement>(null)
  const company = useAfishaCompany(eventId, userId)

  // Гостю показуємо блок, коли відома кількість; без SQL у базі блоку немає зовсім.
  const visible = !company.unavailable && (Boolean(userId) || company.counts !== null)
  const listLoading = company.people === null

  // Посилання з картки «Шукаю компанію» веде одразу сюди.
  useEffect(() => {
    if (visible && hash === '#company') ref.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }, [hash, visible, listLoading])

  if (!visible) return null
  const people = company.people ?? []
  const count = company.counts?.seekers ?? 0
  const others = people.filter(person => person.userId !== userId)
  const me = people.find(person => person.userId === userId)

  return <section ref={ref} id="company" aria-labelledby="company-title" className="scroll-mt-20 overflow-hidden rounded-2xl border border-brand-border bg-white shadow-card">
    <div className="p-4 pb-3">
      <div className="flex items-start gap-3">
        <div className="grid h-9 w-9 flex-none place-items-center rounded-lg bg-brand-accent-soft text-brand-accent"><Icon name="users" className="h-4.5 w-4.5" /></div>
        <div className="min-w-0 flex-1">
          <h2 id="company-title" className="text-sm font-extrabold text-brand-ink">Шукаю компанію</h2>
          <p className="mt-0.5 text-xs leading-5 text-brand-ink-muted">{count > 0 ? `${seekersLabel(count)} на цю дату.` : 'Поки ніхто не позначився на цю дату.'} {ended ? '' : 'Позначтеся — і домовтеся піти разом у чаті події.'}</p>
        </div>
      </div>

      {userId && company.people === null && <div className="mt-3 h-12 animate-pulse rounded-xl bg-brand-surface-muted" />}
      {userId && people.length > 0 && <ul className="mt-2 divide-y divide-brand-border" aria-label="Хто шукає компанію">
        {me && <PersonRow person={me} isMe myInterests={profile?.interests} />}
        {others.map(person => <PersonRow key={person.userId} person={person} isMe={false} myInterests={profile?.interests} />)}
      </ul>}
    </div>

    {!ended && <div className="border-t-2 border-dashed border-brand-border bg-[#faf9fd] px-4 pb-4 pt-3.5">
      {userId ? <>
        <p id="company-ticket" className="text-sm font-extrabold text-brand-ink">Квиток уже є?</p>
        <div role="group" aria-labelledby="company-ticket" className="mt-2 grid grid-cols-3 gap-2">
          {TICKET_OPTIONS.map(option => {
            const active = company.mine === option.key
            return <button key={option.key} type="button" aria-pressed={active} disabled={company.saving} onClick={() => { void company.choose(option.key) }}
              className={`min-h-11 rounded-xl border px-2 text-[13px] font-extrabold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-accent disabled:opacity-60 ${active ? 'border-brand-accent bg-brand-accent text-white shadow-[0_8px_18px_-10px_rgba(104,70,255,0.9)]' : 'border-brand-border bg-white text-brand-ink hover:border-brand-accent/50'}`}>{option.choice}</button>
          })}
        </div>
        <p className="mt-2 text-[11px] leading-4 text-brand-ink-muted" aria-live="polite">
          {company.error ?? (company.mine
            ? company.mine === 'not_yet' ? 'Ви в списку. Квиток можна купити на сайті організатора — або хтось у компанії віддасть зайвий.' : 'Ви в списку — інші бачать вас і можуть написати в чат події.'
            : 'Оберіть відповідь — і ви з’явитеся в списку.')}
        </p>
        {company.mine && <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" onClick={onOpenChat} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-brand-accent px-3.5 text-xs font-extrabold text-white transition hover:bg-brand-accent-hover"><Icon name="message" className="h-4 w-4" />Написати в чат події</button>
          <button type="button" onClick={() => { void company.leave() }} disabled={company.saving} className="min-h-10 rounded-xl px-2 text-xs font-bold text-brand-ink-muted underline-offset-2 hover:text-brand-ink hover:underline disabled:opacity-60">Прибрати мене зі списку</button>
        </div>}
      </> : <>
        <p className="text-sm font-extrabold text-brand-ink">Йдете на цю подію?</p>
        <p className="mt-0.5 text-xs leading-5 text-brand-ink-muted">Увійдіть, щоб побачити, хто ще йде, і позначити, чи є у вас квиток.</p>
        <button type="button" onClick={() => navigate(`/event/ingested/${eventId}/company`)} className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand-accent px-4 text-sm font-extrabold text-white transition hover:bg-brand-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-accent"><Icon name="users" className="h-4.5 w-4.5" />Шукаю компанію</button>
      </>}
    </div>}
  </section>
}
