import { useEffect, useState } from 'react'
import { getPwaInstallState, runInstallPrompt, subscribePwaInstallState } from '@/lib/pwaInstallPrompt'

const installLabel = '\u0412\u0441\u0442\u0430\u043d\u043e\u0432\u0438\u0442\u0438 \u0437\u0430\u0441\u0442\u043e\u0441\u0443\u043d\u043e\u043a'
const iosHelp = '\u041d\u0430\u0442\u0438\u0441\u043d\u0456\u0442\u044c \u041f\u043e\u0434\u0456\u043b\u0438\u0442\u0438\u0441\u044f \u2192 \u041d\u0430 \u0435\u043a\u0440\u0430\u043d \u00ab\u0414\u043e\u0434\u043e\u043c\u0443\u00bb'
const androidHelp = '\u041d\u0430\u0442\u0438\u0441\u043d\u0456\u0442\u044c \u22ee \u0443 \u043f\u0440\u0430\u0432\u043e\u043c\u0443 \u0432\u0435\u0440\u0445\u043d\u044c\u043e\u043c\u0443 \u043a\u0443\u0442\u0456 Chrome \u2192 \u00ab\u0412\u0441\u0442\u0430\u043d\u043e\u0432\u0438\u0442\u0438 \u0437\u0430\u0441\u0442\u043e\u0441\u0443\u043d\u043e\u043a\u00bb \u0430\u0431\u043e \u00ab\u0414\u043e\u0434\u0430\u0442\u0438 \u043d\u0430 \u0433\u043e\u043b\u043e\u0432\u043d\u0438\u0439 \u0435\u043a\u0440\u0430\u043d\u00bb'

function usePwaInstallState() {
  const [state, setState] = useState(getPwaInstallState)
  useEffect(() => subscribePwaInstallState(() => setState(getPwaInstallState())), [])
  return state
}

function InstallHelp({ type, onClose }: { type: 'ios' | 'android'; onClose: () => void }) {
  const title = type === 'ios'
    ? '\u0414\u043e\u0434\u0430\u0439\u0442\u0435 Poruch \u043d\u0430 \u0435\u043a\u0440\u0430\u043d \u00ab\u0414\u043e\u0434\u043e\u043c\u0443\u00bb'
    : '\u042f\u043a \u0432\u0441\u0442\u0430\u043d\u043e\u0432\u0438\u0442\u0438 Poruch'
  return <div className="fixed inset-0 z-[100] grid place-items-end bg-black/40 p-4 sm:place-items-center" onClick={onClose}>
    <section role="dialog" aria-modal="true" aria-labelledby="pwa-install-title" className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl" onClick={event => event.stopPropagation()}>
      <div className="mb-4 flex items-start justify-between gap-4"><h2 id="pwa-install-title" className="text-lg font-extrabold text-brand-ink">{title}</h2><button type="button" onClick={onClose} aria-label="\u0417\u0430\u043a\u0440\u0438\u0442\u0438" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-surface-muted text-xl">×</button></div>
      <p className="text-sm leading-6 text-brand-ink-soft">{type === 'ios' ? iosHelp : androidHelp}</p>
      <button type="button" onClick={onClose} className="mt-5 h-11 w-full rounded-xl bg-brand-accent text-sm font-bold text-white">\u0417\u0440\u043e\u0437\u0443\u043c\u0456\u043b\u043e</button>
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

export function HomeInstallBanner() {
  const { installed } = usePwaInstallState()
  const { help, setHelp, install } = useInstallAction()
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (installed) return
    try {
      if (localStorage.getItem('poruch:pwa-install-banner-shown')) return
      localStorage.setItem('poruch:pwa-install-banner-shown', '1')
    } catch { /* The banner still works if storage is unavailable. */ }
    setVisible(true)
  }, [installed])

  if (installed || !visible) return null
  return <>
    <aside className="mx-4 mb-3 flex items-center justify-between gap-3 rounded-2xl border border-brand-border bg-white px-4 py-3 shadow-sm sm:mx-6 lg:mx-0" aria-label="\u0412\u0441\u0442\u0430\u043d\u043e\u0432\u043b\u0435\u043d\u043d\u044f \u0437\u0430\u0441\u0442\u043e\u0441\u0443\u043d\u043a\u0443">
      <p className="text-xs font-semibold text-brand-ink-soft">Poruch \u0437\u0430\u0432\u0436\u0434\u0438 \u043f\u043e\u0440\u0443\u0447 — \u0432\u0441\u0442\u0430\u043d\u043e\u0432\u0456\u0442\u044c \u0437\u0430\u0441\u0442\u043e\u0441\u0443\u043d\u043e\u043a</p>
      <button type="button" onClick={() => void install()} className="min-h-10 shrink-0 rounded-xl bg-brand-accent px-3 text-xs font-bold text-white">\u0412\u0441\u0442\u0430\u043d\u043e\u0432\u0438\u0442\u0438</button>
      <button type="button" onClick={() => setVisible(false)} aria-label="\u0417\u0430\u043a\u0440\u0438\u0442\u0438" className="grid h-9 w-8 shrink-0 place-items-center text-lg text-brand-ink-muted">×</button>
    </aside>
    {help && <InstallHelp type={help} onClose={() => setHelp(null)} />}
  </>
}
