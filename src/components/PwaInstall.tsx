import { useEffect, useState } from 'react'
import { getPwaInstallState, runInstallPrompt, subscribePwaInstallState } from '@/lib/pwaInstallPrompt'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import InstallQr from '@/components/InstallQr'

const installLabel = 'Встановити застосунок'
const iosHelp = 'Натисніть Поділитися → На екран «Додому»'
const androidHelp = 'Натисніть ⋮ у правому верхньому куті Chrome → «Встановити застосунок» або «Додати на головний екран»'

function usePwaInstallState() {
  const [state, setState] = useState(getPwaInstallState)
  useEffect(() => subscribePwaInstallState(() => setState(getPwaInstallState())), [])
  return state
}

function InstallHelp({ type, onClose }: { type: 'ios' | 'android'; onClose: () => void }) {
  const title = type === 'ios'
    ? 'Додайте Poruch на екран «Додому»'
    : 'Як встановити Poruch'
  return <div className="fixed inset-0 z-[100] grid place-items-end bg-black/40 p-4 sm:place-items-center" onClick={onClose}>
    <section role="dialog" aria-modal="true" aria-labelledby="pwa-install-title" className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl" onClick={event => event.stopPropagation()}>
      <div className="mb-4 flex items-start justify-between gap-4"><h2 id="pwa-install-title" className="text-lg font-extrabold text-brand-ink">{title}</h2><button type="button" onClick={onClose} aria-label="Закрити" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-surface-muted text-xl">×</button></div>
      <p className="text-sm leading-6 text-brand-ink-soft">{type === 'ios' ? iosHelp : androidHelp}</p>
      <button type="button" onClick={onClose} className="mt-5 h-11 w-full rounded-xl bg-brand-accent text-sm font-bold text-white">Зрозуміло</button>
    </section>
  </div>
}

function useInstallAction() {
  const [help, setHelp] = useState<'ios' | 'android' | null>(null)
  const install = async () => {
    if (/iphone|ipad|ipod/i.test(navigator.userAgent)) { setHelp('ios'); return }
    if (!await runInstallPrompt()) setHelp('android')
  }
  return { help, setHelp, install }
}

export function PwaInstallButton() {
  const { installed } = usePwaInstallState()
  const { help, setHelp, install } = useInstallAction()
  if (installed) return null
  return <>
    <button type="button" onClick={() => void install()} className="h-11 w-full rounded-xl border border-brand-border bg-white px-4 text-left text-sm font-bold text-brand-ink transition hover:bg-brand-surface-muted">{installLabel}</button>
    {help && <InstallHelp type={help} onClose={() => setHelp(null)} />}
  </>
}

/** Opened from the QR code (`?install=1`): show the install offer again, even if it was dismissed before. */
function cameFromInstallQr() {
  try { return new URLSearchParams(window.location.search).get('install') === '1' } catch { return false }
}

export function HomeInstallBanner() {
  const { installed } = usePwaInstallState()
  const { help, setHelp, install } = useInstallAction()
  const [visible, setVisible] = useState(false)
  const isDesktop = useMediaQuery('(min-width: 1024px)')

  useEffect(() => {
    if (installed) return
    const fromQr = cameFromInstallQr()
    try {
      if (!fromQr && localStorage.getItem('poruch:pwa-install-banner-shown')) return
      localStorage.setItem('poruch:pwa-install-banner-shown', '1')
    } catch { /* The banner still works if storage is unavailable. */ }
    setVisible(true)
  }, [installed])

  if (installed || !visible) return null
  // On a computer the phone is the device people want Poruch on: scan, and the phone opens it with this offer.
  if (isDesktop) return <>
    <aside className="fixed bottom-5 right-5 z-40 flex w-[400px] items-center gap-4 rounded-2xl border border-brand-border bg-white p-3.5 pr-10 shadow-[0_18px_40px_-16px_rgba(61,45,96,0.45)]" aria-label="Встановлення застосунку">
      <InstallQr className="h-[104px] w-[104px] flex-none" />
      <div className="min-w-0">
        <p className="text-sm font-extrabold text-brand-ink">Poruch на телефоні</p>
        <p className="mt-1 text-xs leading-5 text-brand-ink-muted">Наведіть камеру на код — Poruch відкриється з кнопкою «Встановити».</p>
        <button type="button" onClick={() => void install()} className="mt-1.5 min-h-8 text-xs font-bold text-brand-accent underline-offset-2 hover:underline">Встановити на цей комп’ютер</button>
      </div>
      <button type="button" onClick={() => setVisible(false)} aria-label="Закрити" className="absolute right-1.5 top-1.5 grid h-8 w-8 place-items-center rounded-full text-lg text-brand-ink-muted hover:bg-brand-surface-muted">×</button>
    </aside>
    {help && <InstallHelp type={help} onClose={() => setHelp(null)} />}
  </>
  return <>
    <aside className="mx-4 mb-3 flex items-center justify-between gap-3 rounded-2xl border border-brand-border bg-white px-4 py-3 shadow-sm sm:mx-6" aria-label="Встановлення застосунку">
      <p className="text-xs font-semibold text-brand-ink-soft">Poruch завжди поруч — встановіть застосунок</p>
      <button type="button" onClick={() => void install()} className="min-h-10 shrink-0 rounded-xl bg-brand-accent px-3 text-xs font-bold text-white">Встановити</button>
      <button type="button" onClick={() => setVisible(false)} aria-label="Закрити" className="grid h-9 w-8 shrink-0 place-items-center text-lg text-brand-ink-muted">×</button>
    </aside>
    {help && <InstallHelp type={help} onClose={() => setHelp(null)} />}
  </>
}
