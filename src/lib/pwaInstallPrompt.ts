export type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

export type PwaInstallState = { prompt: InstallPromptEvent | null; installed: boolean }

let state: PwaInstallState = { prompt: null, installed: false }
let initialized = false
const subscribers = new Set<() => void>()

function isStandalone() {
  if (typeof window === 'undefined') return false
  const displayMode = typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches
  return Boolean(displayMode || (navigator as Navigator & { standalone?: boolean }).standalone)
}

function update(next: PwaInstallState) {
  state = next
  subscribers.forEach(subscriber => subscriber())
}

export function initializePwaInstallPrompt() {
  if (initialized || typeof window === 'undefined') return
  initialized = true
  update({ prompt: null, installed: isStandalone() })

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault()
    update({ ...state, prompt: event as InstallPromptEvent })
  })
  window.addEventListener('appinstalled', () => update({ prompt: null, installed: isStandalone() }))

  if (typeof window.matchMedia === 'function') {
    const media = window.matchMedia('(display-mode: standalone)')
    media.addEventListener('change', event => update({ ...state, installed: event.matches }))
  }
}

export function getPwaInstallState() { return state }

export function subscribePwaInstallState(subscriber: () => void) {
  subscribers.add(subscriber)
  return () => { subscribers.delete(subscriber) }
}

export async function runInstallPrompt() {
  const prompt = state.prompt
  if (!prompt) return false
  try {
    await prompt.prompt()
    await prompt.userChoice
    update({ ...state, prompt: null, installed: isStandalone() })
    return true
  } catch {
    update({ ...state, prompt: null })
    return false
  }
}
