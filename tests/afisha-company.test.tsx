import test, { mock, after } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import React, { act } from 'react'
import type { PublicEventData } from '../src/components/home/types.ts'

const dom = new JSDOM('<div id="app"></div>', { url: 'http://localhost/', pretendToBeVisual: true })
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Event']) Object.defineProperty(globalThis, key, { value: dom.window[key as keyof typeof dom.window], configurable: true })
Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { value: true, configurable: true })

const EVENT = '00000000-0000-4000-8000-0000000000aa'
let auth: any = { supaUser: { id: 'me' }, profile: { interests: ['Кава', 'Музика'] } }
let rows: any[] = []
let rpcCalls: any[] = []
const writes: { kind: string; payload: any; options?: any }[] = []
mock.module('../src/contexts/AuthContext.tsx', { namedExports: { useAuth: () => auth } })
mock.module('../src/components/ProfileAvatar.tsx', { defaultExport: () => null })
mock.module('../src/lib/supabase.ts', { namedExports: { supabase: {
  rpc: async (name: string, args: any) => { rpcCalls.push({ name, args }); return { data: [{ ingested_event_id: EVENT, seekers: 3, spare: 1 }], error: null } },
  channel: () => { const channel: any = { on: () => channel, subscribe: () => channel }; return channel },
  removeChannel: async () => {},
  from: () => {
    const builder: any = {
      select: () => builder, eq: () => builder, order: () => builder,
      limit: () => Promise.resolve({ data: rows, error: null }),
      upsert: async (payload: any, options: any) => {
        writes.push({ kind: 'upsert', payload, options })
        rows = [...rows.filter(row => row.user_id !== payload.user_id), { user_id: payload.user_id, ticket: payload.ticket, created_at: '2099-01-01T00:00:00Z', user: { id: 'me', name: 'Я', avatar_url: null, interests: [] } }]
        return { error: null }
      },
      delete: () => { writes.push({ kind: 'delete', payload: null }); rows = rows.filter(row => row.user_id !== 'me'); const chain: any = { eq: () => chain, then: (resolve: any) => resolve({ error: null }) }; return chain },
    }
    return builder
  },
} } })

const { createRoot } = await import('react-dom/client')
const { MemoryRouter, Routes, Route, useLocation } = await import('react-router-dom')
const { default: AfishaCompany } = await import('../src/components/event-detail/AfishaCompany.tsx')
const { resetCompanyCounts } = await import('../src/hooks/useCompanyCount.ts')
const lib = await import('../src/lib/afishaCompany.ts')
const container = document.getElementById('app')!
after(() => dom.window.close())

function Where() { return <output>{useLocation().pathname}</output> }
async function flush(ms = 0) { await act(async () => { await new Promise(resolve => setTimeout(resolve, ms)) }) }
async function render() {
  const root = createRoot(container)
  await act(async () => root.render(<MemoryRouter initialEntries={[`/event/ingested/${EVENT}`]}><Routes>
    <Route path="/event/ingested/:id" element={<AfishaCompany eventId={EVENT} ended={false} onOpenChat={() => {}} />} />
    <Route path="*" element={<Where />} />
  </Routes></MemoryRouter>))
  await flush()
  return root
}
const button = (label: string) => [...container.querySelectorAll('button')].find(item => item.textContent?.trim() === label)

test('Ukrainian plurals, shared interests and row validation', () => {
  assert.equal(lib.seekersLabel(1), '1 людина шукає компанію')
  assert.equal(lib.seekersLabel(3), '3 людини шукають компанію')
  assert.equal(lib.seekersLabel(11), '11 людей шукають компанію')
  assert.equal(lib.eventsLabel(21), '21 подія')
  assert.equal(lib.eventsLabel(24), '24 події')
  assert.equal(lib.eventsLabel(12), '12 подій')
  assert.deepEqual(lib.sharedInterests(['Кава', 'Музика', 'Спорт'], ['музика', 'Кава']), ['Кава', 'Музика'])
  assert.deepEqual(lib.sharedInterests(undefined, ['Кава']), [])
  assert.equal(lib.asCompanyPerson({ user_id: 'u', ticket: 'free' }), null)
  assert.deepEqual(lib.asCompanyPerson({ user_id: 'u', ticket: 'spare', created_at: 'x', user: [{ id: 'u', name: ' Олена ', avatar_url: null, interests: ['Кава'] }] }), { userId: 'u', name: 'Олена', avatarUrl: null, interests: ['Кава'], ticket: 'spare', since: 'x' })
  assert.equal(lib.companyUnavailable({ code: 'PGRST205' }), true)
  assert.equal(lib.companyUnavailable({ code: '23505' }), false)
})

test('week count matches the «Цей тиждень» filter: grouped showings count once, next week does not count', () => {
  const now = Date.parse('2026-12-17T10:00:00Z') // Thursday in Kyiv; the week ends Monday 21 Dec 00:00
  const event = (id: string, iso: string, sessions?: string[]) => ({ id, title: id, event_datetime: iso, external: { sourceName: 'K', url: 'https://x.test', priceFrom: null, currency: null, sessions: sessions?.map(start => ({ id: `${id}-${start}`, event_datetime: start })) } }) as unknown as PublicEventData
  const events = [
    event('fri', '2026-12-18T17:00:00Z'),
    event('grouped', '2026-12-19T15:00:00Z', ['2026-12-19T15:00:00Z', '2026-12-20T15:00:00Z']),
    event('next-week', '2026-12-22T17:00:00Z'),
  ]
  assert.equal(lib.afishaWeekCount(events, now), 2)
})

test('a member answers «Квиток уже є?» and appears in the list; leaving removes them', async () => {
  auth = { supaUser: { id: 'me' }, profile: { interests: ['Кава', 'Музика'] } }
  rows = [{ user_id: 'olena', ticket: 'have', created_at: '2099-01-01T00:00:00Z', user: { id: 'olena', name: 'Олена', avatar_url: null, interests: ['Музика', 'Кава'] } }]
  writes.length = 0
  const root = await render()
  try {
    assert.match(container.textContent!, /1 людина шукає компанію на цю дату/)
    assert.match(container.textContent!, /Олена/)
    assert.match(container.textContent!, /з квитком/)
    assert.match(container.textContent!, /Спільне з вами: кава, музика/)
    await act(async () => button('Є зайвий')!.click())
    await flush()
    assert.deepEqual(writes[0], { kind: 'upsert', payload: { ingested_event_id: EVENT, user_id: 'me', ticket: 'spare' }, options: { onConflict: 'ingested_event_id,user_id' } })
    assert.equal(button('Є зайвий')!.getAttribute('aria-pressed'), 'true')
    assert.match(container.textContent!, /Я \(ви\)/)
    assert.match(container.textContent!, /2 людини шукають компанію/)
    await act(async () => button('Прибрати мене зі списку')!.click())
    await flush()
    assert.equal(writes[1].kind, 'delete')
    assert.doesNotMatch(container.textContent!, /Я \(ви\)/)
  } finally { await act(async () => root.unmount()) }
})

test('a guest sees only the count and is sent to sign in, then back to the list', async () => {
  auth = { supaUser: null, profile: null }
  resetCompanyCounts(); rpcCalls = []
  const root = await render()
  try {
    await flush(60)
    assert.deepEqual(rpcCalls[0], { name: 'poruch_ingest_company_counts', args: { p_ids: [EVENT] } })
    assert.match(container.textContent!, /3 людини шукають компанію/)
    assert.equal(container.querySelector('ul'), null)
    await act(async () => button('Шукаю компанію')!.click())
    assert.equal(container.querySelector('output')!.textContent, `/event/ingested/${EVENT}/company`)
  } finally { await act(async () => root.unmount()) }
})
