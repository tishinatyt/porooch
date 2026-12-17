import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { asCompanyPerson, companyUnavailable, type CompanyCounts, type CompanyPerson, type TicketStatus } from '@/lib/afishaCompany'
import { setCompanyCount, useCompanyCount } from '@/hooks/useCompanyCount'

const TABLE = 'ingested_event_company'
const SELECT = 'user_id, ticket, created_at, user:users!ingested_event_company_user_id_fkey(id, name, avatar_url, interests)'

export type AfishaCompanyState = {
  /** null — ще вантажимо; [] — порожньо. Для гостей завжди null: список бачать лише ті, хто увійшов. */
  people: CompanyPerson[] | null
  /** Кількість для гостей (і запасний варіант, поки список вантажиться). */
  counts: CompanyCounts | null
  mine: TicketStatus | null
  unavailable: boolean
  saving: boolean
  error: string | null
  choose: (ticket: TicketStatus) => Promise<void>
  leave: () => Promise<void>
}

function countsOf(people: CompanyPerson[]): CompanyCounts {
  return { seekers: people.length, spare: people.filter(person => person.ticket === 'spare').length }
}

/** Хто шукає компанію на конкретну дату події з афіші, з живим оновленням. */
export function useAfishaCompany(eventId: string | null, userId: string | null): AfishaCompanyState {
  const guestCounts = useCompanyCount(userId ? null : eventId)
  const [people, setPeople] = useState<CompanyPerson[] | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const generation = useRef(0)

  const load = useCallback(async () => {
    if (!eventId || !userId) return
    const request = ++generation.current
    try {
      const { data, error: loadError } = await supabase.from(TABLE).select(SELECT).eq('ingested_event_id', eventId).order('created_at', { ascending: true }).limit(200)
      if (request !== generation.current) return
      if (loadError) { if (companyUnavailable(loadError)) setUnavailable(true); setPeople(current => current ?? []); return }
      const list = (Array.isArray(data) ? data : []).map(row => asCompanyPerson(row as Record<string, unknown>)).filter((person): person is CompanyPerson => person !== null)
      setPeople(list)
      setCompanyCount(eventId, countsOf(list))
    } catch { if (request === generation.current) setPeople(current => current ?? []) }
  }, [eventId, userId])

  useEffect(() => {
    setPeople(null); setUnavailable(false); setError(null)
    if (!eventId || !userId) return
    void load()
    const channel = supabase
      .channel(`afisha-company:${eventId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: TABLE, filter: `ingested_event_id=eq.${eventId}` }, () => { void load() })
      .subscribe()
    return () => { generation.current++; void supabase.removeChannel(channel) }
  }, [eventId, userId, load])

  const mine = people?.find(person => person.userId === userId)?.ticket ?? null

  const choose = useCallback(async (ticket: TicketStatus) => {
    if (!eventId || !userId || saving) return
    setSaving(true); setError(null)
    try {
      const { error: saveError } = await supabase.from(TABLE).upsert({ ingested_event_id: eventId, user_id: userId, ticket }, { onConflict: 'ingested_event_id,user_id' })
      if (saveError) {
        if (companyUnavailable(saveError)) setUnavailable(true)
        else setError('Не вдалося зберегти. Спробуйте ще раз.')
        return
      }
      await load()
    } catch { setError('Не вдалося зберегти. Перевірте інтернет і спробуйте ще раз.') } finally { setSaving(false) }
  }, [eventId, userId, saving, load])

  const leave = useCallback(async () => {
    if (!eventId || !userId || saving) return
    setSaving(true); setError(null)
    try {
      const { error: leaveError } = await supabase.from(TABLE).delete().eq('ingested_event_id', eventId).eq('user_id', userId)
      if (leaveError) { setError('Не вдалося прибрати вас зі списку. Спробуйте ще раз.'); return }
      await load()
    } catch { setError('Не вдалося прибрати вас зі списку. Перевірте інтернет.') } finally { setSaving(false) }
  }, [eventId, userId, saving, load])

  return { people: userId ? people : null, counts: userId ? (people ? countsOf(people) : null) : guestCounts, mine, unavailable, saving, error, choose, leave }
}
