import { useEffect, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import { telegramAccountLabel, telegramChatLink, telegramStartLink } from '@/lib/telegram'
import { pauseTelegramPrompt, useTelegramLink } from '@/hooks/useTelegramLink'

export function PlaneIcon({ className = '' }: { className?: string }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M21.5 3.5 2.8 10.7c-.9.4-.9 1.6 0 1.9l4.6 1.6 1.8 5.4c.3.9 1.4 1.1 2 .4l2.6-2.8 4.6 3.4c.7.5 1.7.1 1.9-.8L23 4.8c.2-1-.6-1.7-1.5-1.3Z" /><path d="m7.4 14.2 10.8-7.4-8.1 9" /></svg>
}

const waitingText = <>У Telegram натисніть <b>«Start»</b> («Почати»). Сторінка оновиться сама, щойно бот підтвердить підключення.</>

/**
 * Connects the profile to the Poruch Telegram bot.
 * `full` — profile card with status, on/off switch and unlink.
 * `compact` — one-line nudge on an event page; shown only until Telegram is connected.
 */
export default function TelegramNotifications({ variant = 'full' }: { variant?: 'full' | 'compact' }) {
  const { status, code, waiting, startWaiting, busy, error, run } = useTelegramLink()

  if (!status?.ready) return null
  if (variant === 'compact' && status.linked) return null

  const connectButton = code
    ? <a href={telegramStartLink(status.bot!, code)} target="_blank" rel="noopener noreferrer" onClick={startWaiting}
        className="inline-flex h-11 flex-none items-center justify-center gap-2 rounded-xl bg-[#229ED9] px-4 text-sm font-extrabold text-white transition hover:bg-[#1c8cc2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#229ED9]">
        {variant === 'compact' ? 'Підключити' : <><PlaneIcon className="h-4 w-4" />Підключити Telegram</>}
      </a>
    : <span className="inline-flex h-11 flex-none items-center justify-center rounded-xl bg-[#229ED9]/40 px-4 text-sm font-extrabold text-white">Готуємо…</span>
  const waitingNote = waiting && <p role="status" className="mt-3 rounded-xl bg-[#e8f5fc] px-3 py-2.5 text-xs leading-5 text-[#145a7c]">{waitingText}</p>

  if (variant === 'compact') return (
    <section className="rounded-2xl border border-[#cfe8f5] bg-gradient-to-br from-white to-[#eef8fd] p-4">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 flex-none place-items-center rounded-xl bg-[#229ED9] text-white"><PlaneIcon className="h-5 w-5" /></span>
        <p className="min-w-0 flex-1 text-sm font-bold leading-5 text-brand-ink">Нагадати в Telegram?<span className="block text-xs font-normal text-brand-ink-muted">За добу і за 2 години до початку</span></p>
        {connectButton}
      </div>
      {waitingNote}
    </section>
  )

  return (
    <section id="telegram" aria-labelledby="telegram-title" className="mt-4 rounded-2xl border border-[#cfe8f5] bg-gradient-to-br from-white via-white to-[#eaf6fc] p-5 sm:p-6">
      <div className="flex items-start gap-4">
        <span className="grid h-12 w-12 flex-none place-items-center rounded-2xl bg-[#229ED9] text-white shadow-[0_8px_20px_-8px_rgba(34,158,217,0.8)]"><PlaneIcon className="h-6 w-6" /></span>
        <div className="min-w-0 flex-1">
          <h2 id="telegram-title" className="text-base font-extrabold">Сповіщення в Telegram</h2>
          {status.linked
            ? <p className="mt-1 text-sm text-brand-ink-soft">Підключено: <b className="text-brand-ink">{telegramAccountLabel(status)}</b></p>
            : <p className="mt-1 text-sm leading-6 text-brand-ink-soft">Нагадаємо про зустріч за добу і за 2 години, повідомимо про нові заявки, зміни, скасування та повідомлення в чаті.</p>}
        </div>
      </div>

      {!status.linked && <div className="mt-4 sm:pl-16">{connectButton}{waitingNote}</div>}

      {status.linked && <div className="mt-4 space-y-3 sm:pl-16">
        <button type="button" role="switch" aria-checked={status.enabled} disabled={busy}
          onClick={() => { void run(() => supabase.rpc('poruch_telegram_set_enabled', { p_enabled: !status.enabled }), 'Не вдалося змінити налаштування. Спробуйте ще раз.') }}
          className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-brand-border bg-white px-4 text-left text-sm font-bold text-brand-ink transition hover:border-[#229ED9]/50 disabled:cursor-wait disabled:opacity-60">
          <span className="text-sm font-bold">Надсилати сповіщення</span>
          <span aria-hidden="true" className={`relative h-6 w-11 flex-none rounded-full transition ${status.enabled ? 'bg-[#229ED9]' : 'bg-brand-border'}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${status.enabled ? 'left-[22px]' : 'left-0.5'}`} /></span>
        </button>
        {!status.enabled && <p className="text-xs leading-5 text-brand-ink-muted">Сповіщення вимкнено. Якщо ви зупинили бота, відкрийте <a href={telegramChatLink(status.bot!)} target="_blank" rel="noopener noreferrer" className="font-bold text-[#1c8cc2] underline-offset-2 hover:underline">чат із ботом</a> і натисніть «Start».</p>}
        <button type="button" disabled={busy}
          onClick={() => { void run(() => supabase.rpc('poruch_telegram_unlink'), 'Не вдалося відключити Telegram. Спробуйте ще раз.') }}
          className="h-10 rounded-xl px-1 text-xs font-bold text-brand-ink-muted transition hover:text-red-600 disabled:cursor-wait disabled:opacity-60">
          <span className="text-xs font-bold">Відключити Telegram</span>
        </button>
      </div>}

      {error && <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 sm:ml-16">{error}</p>}
    </section>
  )
}

const benefitIcon = (path: string) => <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>

/**
 * Shown right after joining (or requesting to join) an event, while Telegram is not connected yet.
 * Closes itself when there is nothing to offer; «Не зараз» pauses it for a week on this device.
 */
export function TelegramJoinPrompt({ eventTitle, pending = false, onClose }: { eventTitle: string; pending?: boolean; onClose: () => void }) {
  const { status, loaded, code, waiting, startWaiting } = useTelegramLink()
  const actions = useRef<HTMLDivElement>(null)
  const wasLinked = useRef<boolean | null>(null)
  if (loaded && wasLinked.current === null) wasLinked.current = Boolean(status?.linked)

  const offer = Boolean(status?.ready) && wasLinked.current === false
  useEffect(() => { if (loaded && !offer) onClose() }, [loaded, offer, onClose])
  useEffect(() => {
    if (!offer) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { pauseTelegramPrompt(); onClose() } }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [offer, onClose])
  useEffect(() => { actions.current?.querySelector<HTMLElement>('[data-primary]')?.focus() }, [offer, code, status?.linked])

  if (!offer || !status) return null
  const done = status.linked
  const later = () => { pauseTelegramPrompt(); onClose() }

  const benefits: [string, string][] = [
    [pending ? 'Повідомимо, щойно організатор схвалить заявку' : 'Нагадаємо за добу і за 2 години до початку', 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z'],
    ['Якщо зміниться час чи місце або подію скасують', 'M4 20h4L19 9l-4-4L4 16v4Z'],
    ['Нові повідомлення в чаті події', 'M21 12a8 8 0 0 1-11.8 7L3 21l2-6.2A8 8 0 1 1 21 12Z'],
  ]

  return <div className="fixed inset-0 z-[90] grid place-items-end bg-[#0e1a2b]/45 p-3 backdrop-blur-[2px] sm:place-items-center sm:p-6" onMouseDown={event => { if (event.target === event.currentTarget) later() }}>
    <section role="dialog" aria-modal="true" aria-labelledby="tg-prompt-title" className="tg-prompt-enter w-full max-w-[400px] overflow-hidden rounded-[28px] bg-white shadow-[0_30px_80px_-20px_rgba(14,26,43,0.45)]">
      <div className="relative overflow-hidden bg-gradient-to-br from-[#2AABEE] to-[#1c8cc2] px-6 pb-6 pt-7 text-white">
        <svg aria-hidden="true" viewBox="0 0 400 140" className="pointer-events-none absolute inset-0 h-full w-full opacity-25" preserveAspectRatio="none"><path d="M-10 110 C 80 40, 160 150, 250 70 S 380 20, 420 60" fill="none" stroke="white" strokeWidth="1.5" strokeDasharray="4 7" /></svg>
        <span className="relative grid h-14 w-14 place-items-center rounded-2xl bg-white/18 ring-1 ring-white/30">{done ? <svg viewBox="0 0 24 24" aria-hidden="true" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg> : <PlaneIcon className="h-7 w-7" />}</span>
        <h2 id="tg-prompt-title" className="relative mt-4 text-[22px] font-extrabold leading-tight tracking-[-0.02em]">{done ? 'Telegram підключено' : pending ? 'Заявку надіслано!' : 'Ви йдете!'}</h2>
        <p className="relative mt-1 line-clamp-2 text-sm text-white/85">{eventTitle}</p>
      </div>
      <div className="px-6 pb-6 pt-5">
        {done
          ? <p className="text-sm leading-6 text-brand-ink-soft">Готово, {telegramAccountLabel(status)}. Нагадування й новини про подію прийдуть у Telegram.</p>
          : <>
            <p className="text-[15px] font-extrabold text-brand-ink">Нагадати в Telegram?</p>
            <ul className="mt-3 space-y-2.5">{benefits.map(([text, icon]) => <li key={text} className="flex items-center gap-3 text-sm text-brand-ink-soft"><span className="grid h-8 w-8 flex-none place-items-center rounded-lg bg-[#e8f5fc] text-[#1c8cc2]">{benefitIcon(icon)}</span>{text}</li>)}</ul>
            {waiting && <p role="status" className="mt-4 rounded-xl bg-[#e8f5fc] px-3 py-2.5 text-xs leading-5 text-[#145a7c]">{waitingText}</p>}
          </>}
        <div ref={actions} className="mt-5 grid gap-2">
          {done
            ? <button data-primary type="button" onClick={onClose} className="h-12 rounded-2xl bg-brand-accent text-sm font-extrabold text-white transition hover:bg-brand-accent-hover"><span className="text-sm font-extrabold">Чудово</span></button>
            : code
              ? <a data-primary href={telegramStartLink(status.bot!, code)} target="_blank" rel="noopener noreferrer" onClick={startWaiting} className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-[#229ED9] text-sm font-extrabold text-white transition hover:bg-[#1c8cc2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#229ED9]"><PlaneIcon className="h-4 w-4" />{waiting ? 'Відкрити Telegram ще раз' : 'Підключити Telegram'}</a>
              : <span className="inline-flex h-12 items-center justify-center rounded-2xl bg-[#229ED9]/40 text-sm font-extrabold text-white">Готуємо…</span>}
          {!done && <button type="button" onClick={later} className="h-11 rounded-2xl text-sm text-brand-ink-muted transition hover:bg-brand-bg hover:text-brand-ink"><span className="text-sm font-bold">Не зараз</span></button>}
        </div>
      </div>
    </section>
  </div>
}
