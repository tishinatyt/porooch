import { Component, type ErrorInfo, type ReactNode } from 'react'
import { reportClientError } from '@/lib/errorReporting'

const RELOAD_KEY = 'poruch:chunk-reload-at'
const RELOAD_GAP_MS = 60_000

/** A file of the previous release is gone after a deploy (old tab, old installed app). */
export function isStaleChunkError(error: unknown) {
  const message = error instanceof Error ? `${error.name} ${error.message}` : String(error)
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Unable to preload CSS/i.test(message)
}

/** Reloads the page once per minute at most, so a missing file of an old release fixes itself without a loop. */
export function reloadForNewRelease(storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeSession(), now = Date.now(), reload = () => window.location.reload()) {
  try {
    const last = Number(storage?.getItem(RELOAD_KEY))
    if (Number.isFinite(last) && now - last < RELOAD_GAP_MS) return false
    storage?.setItem(RELOAD_KEY, String(now))
  } catch { /* Without storage we still reload once: this page load has not reloaded yet. */ }
  reload()
  return true
}

function safeSession() {
  try { return window.sessionStorage } catch { return null }
}

type State = { error: Error | null }

/**
 * Last line of defence: a crash in one screen shows a calm message with «Оновити» instead of a blank page.
 * A stale file after a new release reloads the page by itself.
 */
export default class AppErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (isStaleChunkError(error) && reloadForNewRelease()) return
    console.error('Poruch crashed', error, info.componentStack)
    reportClientError(error, info.componentStack ?? '')
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div role="alert" className="flex min-h-[100dvh] items-center justify-center bg-brand-bg px-6 text-center text-brand-ink">
        <div className="max-w-sm">
          <p className="text-4xl" aria-hidden="true">🙈</p>
          <h1 className="mt-4 text-xl font-extrabold">Щось пішло не так</h1>
          <p className="mt-2 text-sm leading-6 text-brand-ink-soft">Сторінка зламалася, але ваші дані в безпеці. Оновіть її — зазвичай цього достатньо.</p>
          <button type="button" onClick={() => window.location.reload()} className="mt-6 h-12 rounded-2xl bg-brand-accent px-6 text-white transition hover:bg-brand-accent-hover">
            <span className="text-sm font-extrabold">Оновити сторінку</span>
          </button>
          <a href="/" className="mt-3 block text-xs font-bold text-brand-accent">На головну</a>
        </div>
      </div>
    )
  }
}
