import { useEffect, useSyncExternalStore } from 'react'
import { supabase } from '@/lib/supabase'
import { companyUnavailable, type CompanyCounts } from '@/lib/afishaCompany'

/**
 * Скільки людей шукає компанію на подію з афіші — для карток у стрічці.
 * Картки просять кожна своє, а в базу йде один запит на всі видимі картки (пачка за 40 мс).
 * Якщо SQL ще не застосовано, просто нічого не показуємо.
 */
const EMPTY: CompanyCounts = { seekers: 0, spare: 0 }
const counts = new Map<string, CompanyCounts>()
const queued = new Set<string>()
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setTimeout> | null = null
let disabled = false

function notify() { listeners.forEach(listener => listener()) }

async function flush() {
  timer = null
  const ids = [...queued].slice(0, 400)
  ids.forEach(id => queued.delete(id))
  if (!ids.length || disabled) return
  try {
    const { data, error } = await supabase.rpc('poruch_ingest_company_counts', { p_ids: ids })
    if (error) { if (companyUnavailable(error)) disabled = true; return }
    ids.forEach(id => counts.set(id, EMPTY))
    if (Array.isArray(data)) for (const row of data as { ingested_event_id?: unknown; seekers?: unknown; spare?: unknown }[]) {
      if (typeof row.ingested_event_id !== 'string') continue
      counts.set(row.ingested_event_id, { seekers: Number(row.seekers) || 0, spare: Number(row.spare) || 0 })
    }
    notify()
  } catch { /* мережа або старий клієнт без rpc — картки просто без рядка */ }
  if (queued.size) timer = setTimeout(() => void flush(), 40)
}

function request(id: string) {
  if (disabled || counts.has(id) || queued.has(id)) return
  queued.add(id)
  if (!timer) timer = setTimeout(() => void flush(), 40)
}

/** Сторінка події сама знає точний список — оновлюємо картку без нового запиту. */
export function setCompanyCount(id: string, value: CompanyCounts) {
  counts.set(id, value)
  notify()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useCompanyCount(id: string | null): CompanyCounts | null {
  useEffect(() => { if (id) request(id) }, [id])
  return useSyncExternalStore(subscribe, () => (id ? counts.get(id) ?? null : null), () => null)
}

/** Для тестів: почати з чистого аркуша. */
export function resetCompanyCounts() {
  counts.clear(); queued.clear(); disabled = false
  if (timer) clearTimeout(timer)
  timer = null
}
