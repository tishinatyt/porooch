import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { parseTelegramStatus, telegramAccountLabel, telegramChatLink, telegramStartLink, type TelegramStatus } from '@/lib/telegram'

const CODE_REFRESH_MS = 20 * 60 * 1000
const WAIT_POLL_MS = 3000
const WAIT_LIMIT_MS = 3 * 60 * 1000

function PlaneIcon({ className = '' }: { className?: string }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M21.5 3.5 2.8 10.7c-.9.4-.9 1.6 0 1.9l4.6 1.6 1.8 5.4c.3.9 1.4 1.1 2 .4l2.6-2.8 4.6 3.4c.7.5 1.7.1 1.9-.8L23 4.8c.2-1-.6-1.7-1.5-1.3Z" /><path d="m7.4 14.2 10.8-7.4-8.1 9" /></svg>
}

/**
 * Connects the profile to the Poruch Telegram bot.
 * `full` — profile card with status, on/off switch and unlink.
 * `compact` — one-line nudge on an event page; shown only until Telegram is connected.
 */
export default function TelegramNotifications({ variant = 'full' }: { variant?: 'full' | 'compact' }) {
  const [status, setStatus] = useState<TelegramStatus | null>(null)
  const [code, setCode] = useState<string | null>(null)
  const [waiting, setWaiting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const { data, error: rpcError } = await supabase.rpc('poruch_telegram_status')
      const next = rpcError ? null : parseTelegramStatus(data)
      setStatus(next)
      return next
    } catch { setStatus(null); return null }
  }, [])

  useEffect(() => { void load() }, [load])

  const needsCode = Boolean(status?.ready && !status.linked)
  // The link is a plain <a>, so it opens Telegram even in an installed app; keep a fresh one-time code behind it.
  useEffect(() => {
    if (!needsCode) return
    let cancelled = false
    async function refresh() {
      try {
        const { data, error: rpcError } = await supabase.rpc('poruch_telegram_link_code')
        if (!cancelled && !rpcError && typeof data === 'string') setCode(data)
      } catch { /* The button stays in its loading state. */ }
    }
    void refresh()
    const timer = window.setInterval(() => { void refresh() }, CODE_REFRESH_MS)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [needsCode])

  // After the person opens Telegram, wait for the bot to confirm the connection.
  useEffect(() => {
    if (!waiting) return
    const started = Date.now()
    const timer = window.setInterval(() => {
      void load().then(next => { if (next?.linked || Date.now() - started > WAIT_LIMIT_MS) setWaiting(false) })
    }, WAIT_POLL_MS)
    const onVisible = () => { if (document.visibilityState === 'visible') void load() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible) }
  }, [waiting, load])

  useEffect(() => { if (status?.linked) setWaiting(false) }, [status?.linked])

  async function run(action: () => PromiseLike<{ error: unknown }>, failure: string) {
    setBusy(true); setError(null)
    try {
      const { error: rpcError } = await action()
      if (rpcError) throw rpcError
      await load()
    } catch { setError(failure) } finally { setBusy(false) }
  }

  if (!status?.ready) return null
  if (variant === 'compact' && status.linked) return null

  const connectButton = code
    ? <a href={telegramStartLink(status.bot!, code)} target="_blank" rel="noopener noreferrer" onClick={() => setWaiting(true)}
        className="inline-flex h-11 flex-none items-center justify-center gap-2 rounded-xl bg-[#229ED9] px-4 text-sm font-extrabold text-white transition hover:bg-[#1c8cc2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#229ED9]">
        {variant === 'compact' ? 'Підключити' : <><PlaneIcon className="h-4 w-4" />Підключити Telegram</>}
      </a>
    : <span className="inline-flex h-11 flex-none items-center justify-center rounded-xl bg-[#229ED9]/40 px-4 text-sm font-extrabold text-white">Готуємо…</span>
  const waitingNote = waiting && <p role="status" className="mt-3 rounded-xl bg-[#e8f5fc] px-3 py-2.5 text-xs leading-5 text-[#145a7c]">
    У Telegram натисніть <b>«Start»</b> («Почати»). Сторінка оновиться сама, щойно бот підтвердить підключення.
  </p>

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
          <span className="font-bold">Надсилати сповіщення</span>
          <span aria-hidden="true" className={`relative h-6 w-11 flex-none rounded-full transition ${status.enabled ? 'bg-[#229ED9]' : 'bg-brand-border'}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${status.enabled ? 'left-[22px]' : 'left-0.5'}`} /></span>
        </button>
        {!status.enabled && <p className="text-xs leading-5 text-brand-ink-muted">Сповіщення вимкнено. Якщо ви зупинили бота, відкрийте <a href={telegramChatLink(status.bot!)} target="_blank" rel="noopener noreferrer" className="font-bold text-[#1c8cc2] underline-offset-2 hover:underline">чат із ботом</a> і натисніть «Start».</p>}
        <button type="button" disabled={busy}
          onClick={() => { void run(() => supabase.rpc('poruch_telegram_unlink'), 'Не вдалося відключити Telegram. Спробуйте ще раз.') }}
          className="h-10 rounded-xl px-1 text-xs font-bold text-brand-ink-muted transition hover:text-red-600 disabled:cursor-wait disabled:opacity-60">
          <span className="font-bold">Відключити Telegram</span>
        </button>
      </div>}

      {error && <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 sm:ml-16">{error}</p>}
    </section>
  )
}
