import { useSyncExternalStore } from 'react'

// A first-time guest opening the root sees the landing; once they choose the afisha, the root opens the feed directly.
const KEY = 'poruch:landing-seen'
const listeners = new Set<() => void>()
let seen: boolean | null = null

function read() {
  if (seen !== null) return seen
  try { seen = window.localStorage.getItem(KEY) === '1' } catch { seen = false }
  return seen
}

export function markLandingSeen() {
  if (read()) return
  seen = true
  try { window.localStorage.setItem(KEY, '1') } catch { /* private mode: remembered until the tab closes */ }
  listeners.forEach(listener => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useLandingSeen() {
  return useSyncExternalStore(subscribe, read, () => false)
}

/** Links that already say what to show (?when=… from the landing, ?install=1 from the QR) open the feed itself. */
export function showsGuestLanding(pathname: string, search: string, landingSeen: boolean) {
  if (pathname !== '/' || landingSeen) return false
  const params = new URLSearchParams(search)
  return !params.has('when') && !params.has('install')
}

export function resetLandingSeenForTests() {
  seen = null
}
