import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { parseTelegramStatus, type TelegramStatus } from '@/lib/telegram'

const CODE_REFRESH_MS = 20 * 60 * 1000
const WAIT_POLL_MS = 3000
const WAIT_LIMIT_MS = 3 * 60 * 1000

/**
 * Telegram connection state shared by the profile card, the event-page nudge and the after-join prompt.
 * Keeps a fresh one-time code ready (so the connect link is a plain <a> that opens Telegram even in an installed app)
 * and, after the person taps it, polls until the bot confirms.
 */
export function useTelegramLink() {
  const [status, setStatus] = useState<TelegramStatus | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [code, setCode] = useState<string | null>(null)
  const [waiting, setWaiting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    let next: TelegramStatus | null = null
    try {
      const { data, error: rpcError } = await supabase.rpc('poruch_telegram_status')
      next = rpcError ? null : parseTelegramStatus(data)
    } catch { next = null }
    setStatus(next)
    setLoaded(true)
    return next
  }, [])

  useEffect(() => { void load() }, [load])

  const needsCode = Boolean(status?.ready && !status.linked)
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

  const run = useCallback(async (action: () => PromiseLike<{ error: unknown }>, failure: string) => {
    setBusy(true); setError(null)
    try {
      const { error: rpcError } = await action()
      if (rpcError) throw rpcError
      await load()
    } catch { setError(failure) } finally { setBusy(false) }
  }, [load])

  return { status, loaded, code, waiting, startWaiting: () => setWaiting(true), busy, error, run, load }
}

const PROMPT_KEY = 'poruch:telegram-prompt-dismissed'
const PROMPT_PAUSE_MS = 7 * 24 * 60 * 60 * 1000

/** «Не зараз» on the after-join prompt pauses it for a week on this device. */
export function telegramPromptPaused(storage: Pick<Storage, 'getItem'> | null = safeStorage(), now = Date.now()) {
  try {
    const at = Number(storage?.getItem(PROMPT_KEY))
    return Number.isFinite(at) && at > 0 && now - at < PROMPT_PAUSE_MS
  } catch { return false }
}

export function pauseTelegramPrompt(storage: Pick<Storage, 'setItem'> | null = safeStorage(), now = Date.now()) {
  try { storage?.setItem(PROMPT_KEY, String(now)) } catch { /* Storage is optional. */ }
}

function safeStorage() {
  try { return typeof window === 'undefined' ? null : window.localStorage } catch { return null }
}
