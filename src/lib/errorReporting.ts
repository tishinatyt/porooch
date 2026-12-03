const MAX_REPORTS_PER_PAGE = 10
const sent = new Set<string>()
let reported = 0

/** Browser noise that is not our bug: extensions, resize-observer warnings, aborted requests. */
export function isNoise(message: string, stack = '') {
  return /ResizeObserver loop|Script error\.?$|Non-Error promise rejection captured|AbortError|chrome-extension:\/\/|moz-extension:\/\/|safari-extension:\/\//i.test(`${message}\n${stack}`)
}

/** Sends one error to the site's error log (grouped on the server; admin gets an hourly Telegram digest). */
export function reportClientError(error: unknown, extraStack = '') {
  try {
    const message = error instanceof Error ? `${error.name}: ${error.message}` : typeof error === 'string' ? error : JSON.stringify(error)
    const stack = `${error instanceof Error ? error.stack ?? '' : ''}${extraStack ? `\n${extraStack}` : ''}`
    if (!message || isNoise(message, stack)) return
    const key = `${message}|${stack.split('\n')[1] ?? ''}`
    if (sent.has(key) || reported >= MAX_REPORTS_PER_PAGE) return
    sent.add(key); reported++
    // Loaded on demand: the reporter must work (and stay importable) even where the Supabase client is not configured.
    void import('@/lib/supabase').then(({ supabase }) => supabase.rpc('poruch_log_client_error', {
      p_message: message.slice(0, 500),
      p_stack: stack.slice(0, 4000),
      p_url: window.location.href.slice(0, 500),
      p_build: typeof __APP_BUILD_ID__ === 'string' ? __APP_BUILD_ID__ : '',
      p_user_agent: navigator.userAgent.slice(0, 300),
    })).catch(() => {})
  } catch { /* Reporting must never break the page. */ }
}

export function initErrorReporting() {
  window.addEventListener('error', event => reportClientError(event.error ?? event.message))
  window.addEventListener('unhandledrejection', event => reportClientError(event.reason))
}
