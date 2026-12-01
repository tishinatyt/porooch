import { useEffect, useState } from 'react'

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }> }

function useInstallPrompt() {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null)
  const [standalone, setStandalone] = useState(false)
  const [ios, setIos] = useState(false)
  const [iosHelpOpen, setIosHelpOpen] = useState(false)

  useEffect(() => {
    const media = typeof window.matchMedia === 'function' ? window.matchMedia('(display-mode: standalone)') : null
    const isStandalone = () => Boolean(media?.matches || (navigator as Navigator & { standalone?: boolean }).standalone)
    const updateStandalone = () => setStandalone(isStandalone())
    updateStandalone()
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent) && !isStandalone())
    media?.addEventListener('change', updateStandalone)

    const onBeforeInstall = (event: Event) => {
      event.preventDefault()
      setPrompt(event as InstallPromptEvent)
    }
    const onInstalled = () => { setPrompt(null); setStandalone(true) }
    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      media?.removeEventListener('change', updateStandalone)
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  const available = !standalone && (Boolean(prompt) || ios)
  const install = async () => {
    if (ios) { setIosHelpOpen(true); return }
    if (!prompt) return
    await prompt.prompt()
    const choice = await prompt.userChoice
    if (choice.outcome === 'accepted') setPrompt(null)
  }

  return { available, install, iosHelpOpen, closeIosHelp: () => setIosHelpOpen(false) }
}

function IosInstallHelp({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null
  return <div className="fixed inset-0 z-[100] grid place-items-end bg-black/40 p-4 sm:place-items-center" onClick={onClose}>
    <section role="dialog" aria-modal="true" aria-labelledby="ios-install-title" className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl" onClick={event => event.stopPropagation()}>
      <div className="mb-4 flex items-start justify-between gap-4"><h2 id="ios-install-title" className="text-lg font-extrabold text-brand-ink">Додайте Poruch на екран «Додому»</h2><button type="button" onClick={onClose} aria-label="Закрити" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-surface-muted text-xl">×</button></div>
      <p className="text-sm leading-6 text-brand-ink-soft">Натисніть <strong>Поділитися</strong> <span aria-hidden="true">↑</span> → <strong>На екран «Додому»</strong>.</p>
      <button type="button" onClick={onClose} className="mt-5 h-11 w-full rounded-xl bg-brand-accent text-sm font-bold text-white">Зрозуміло</button>
    </section>
  </div>
}

export function PwaInstallButton() {
  const { available, install, iosHelpOpen, closeIosHelp } = useInstallPrompt()
  if (!available) return null
  return <>
    <button type="button" onClick={() => void install()} className="h-11 w-full rounded-xl border border-brand-border bg-white px-4 text-left text-sm font-bold text-brand-ink transition hover:bg-brand-surface-muted">Встановити застосунок</button>
    <IosInstallHelp open={iosHelpOpen} onClose={closeIosHelp} />
  </>
}

export function HomeInstallBanner() {
  const { available, install, iosHelpOpen, closeIosHelp } = useInstallPrompt()
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (!available) return
    try {
      if (localStorage.getItem('poruch:pwa-install-banner-shown')) return
      localStorage.setItem('poruch:pwa-install-banner-shown', '1')
    } catch { /* The banner still works if storage is unavailable. */ }
    setVisible(true)
  }, [available])

  if (!available || !visible) return null
  return <>
    <aside className="mx-4 mb-3 flex items-center justify-between gap-3 rounded-2xl border border-brand-border bg-white px-4 py-3 shadow-sm sm:mx-6 lg:mx-0" aria-label="Встановлення застосунку">
      <p className="text-xs font-semibold text-brand-ink-soft">Poruch завжди поруч — встановіть застосунок</p>
      <button type="button" onClick={() => void install()} className="min-h-10 shrink-0 rounded-xl bg-brand-accent px-3 text-xs font-bold text-white">Встановити</button>
      <button type="button" onClick={() => setVisible(false)} aria-label="Закрити" className="grid h-9 w-8 shrink-0 place-items-center text-lg text-brand-ink-muted">×</button>
    </aside>
    <IosInstallHelp open={iosHelpOpen} onClose={closeIosHelp} />
  </>
}
