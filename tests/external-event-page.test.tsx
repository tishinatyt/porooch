import test, { mock, after } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import React, { act } from 'react'

const dom = new JSDOM('<div id="app"></div>', { url: 'http://localhost/', pretendToBeVisual: true })
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Event', 'sessionStorage']) Object.defineProperty(globalThis, key, { value: dom.window[key as keyof typeof dom.window], configurable: true })
Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { value: true, configurable: true })
dom.window.HTMLElement.prototype.scrollIntoView = () => {}

const ID = '00000000-0000-4000-8000-000000000042'
const row = { id: ID, title: 'Концерт гурту', starts_at: '2099-03-01T17:00:00Z', ends_at: null, place: 'Філармонія', address: 'вул. Пушкіна, 1', city: 'Чернігів', category: 'music', latitude: null, longitude: null, price_from: 350, currency: 'UAH', cover_url: null, source_url: 'https://example.test/event/42', source_name: 'Karabas', partner_params: 'utm_source=poruch', description: 'Великий концерт' }
const calls: { kind: string; args: any }[] = []
let rpcResult: any = { data: row, error: null }
let messages: any[] = []
let selectError: any = null
mock.module('../src/contexts/AuthContext.tsx', { namedExports: { useAuth: () => ({ supaUser: { id: 'me' } }) } })
mock.module('../src/components/TopBar.tsx', { defaultExport: () => null })
mock.module('../src/components/ProfileAvatar.tsx', { defaultExport: () => null })
mock.module('../src/lib/supabase.ts', { namedExports: { supabase: {
  rpc: async (name: string, args: any) => { calls.push({ kind: `rpc:${name}`, args }); return rpcResult },
  channel: () => { const channel: any = { on: () => channel, subscribe: () => channel }; return channel },
  removeChannel: async () => {},
  from: (table: string) => {
    const builder: any = {
      select: () => builder, eq: () => builder, order: () => builder, limit: () => Promise.resolve(selectError ? { data: null, error: selectError } : { data: messages, error: null }),
      maybeSingle: async () => ({ data: null, error: null }),
      insert: (payload: any) => { calls.push({ kind: `insert:${table}`, args: payload }); const inserted = { id: 'm-new', ...payload, created_at: '2099-01-01T10:00:00Z', sender: { id: 'me', name: 'Я', avatar_url: null } }; return { select: () => ({ single: async () => ({ data: inserted, error: null }) }) } },
    }
    return builder
  },
} } })

const { createRoot } = await import('react-dom/client')
const { MemoryRouter, Routes, Route } = await import('react-router-dom')
const { default: ExternalEventDetail } = await import('../src/pages/ExternalEventDetail.tsx')
const { default: ExternalEventChat } = await import('../src/pages/ExternalEventChat.tsx')
const container = document.getElementById('app')!
after(() => dom.window.close())

function app(path: string) {
  return <MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/event/ingested/:id" element={<ExternalEventDetail />} />
    <Route path="/event/ingested/:id/chat" element={<ExternalEventChat />} />
  </Routes></MemoryRouter>
}
async function flush() { await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) }) }

test('direct link loads the event via RPC and shows Чат + Купити квиток with the partner link', async () => {
  const root = createRoot(container)
  calls.length = 0
  try {
    await act(async () => root.render(app(`/event/ingested/${ID}`)))
    await flush()
    assert.deepEqual(calls.find(call => call.kind === 'rpc:poruch_ingest_event')?.args, { p_id: ID })
    assert.match(container.textContent!, /Концерт гурту/)
    assert.match(container.textContent!, /Філармонія/)
    const buy = [...container.querySelectorAll<HTMLAnchorElement>('a')].find(link => link.textContent === 'Купити квиток')
    assert.ok(buy)
    assert.equal(new URL(buy.href).searchParams.get('utm_source'), 'poruch')
    assert.equal(buy.target, '_blank')
    const chat = [...container.querySelectorAll('button')].find(button => button.textContent?.includes('Чат'))
    assert.ok(chat)
    await act(async () => chat.click())
    await flush()
    assert.match(container.textContent!, /Почніть розмову/)
  } finally { await act(async () => root.unmount()) }
})

test('unknown or unpublished event shows a clear message instead of an error', async () => {
  const root = createRoot(container)
  rpcResult = { data: null, error: null }
  try {
    await act(async () => root.render(app(`/event/ingested/${ID}`)))
    await flush()
    assert.match(container.textContent!, /Подію не знайдено/)
    await act(async () => root.render(app('/event/ingested/not-a-uuid')))
    assert.match(container.textContent!, /Подію не знайдено/)
  } finally { rpcResult = { data: row, error: null }; await act(async () => root.unmount()) }
})

test('chat shows messages and sends as the current user to the external event', async () => {
  const root = createRoot(container)
  calls.length = 0
  messages = [{ id: 'm1', ingested_event_id: ID, sender_id: 'other', content: 'Хто йде?', created_at: '2099-01-01T09:00:00Z', sender: { id: 'other', name: 'Оля', avatar_url: null } }]
  try {
    await act(async () => root.render(app(`/event/ingested/${ID}/chat`)))
    await flush()
    assert.match(container.textContent!, /Хто йде\?/)
    const textarea = container.querySelector('textarea')!
    await act(async () => { Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value')!.set!.call(textarea, '  Я йду!  '); textarea.dispatchEvent(new dom.window.Event('input', { bubbles: true })) })
    await act(async () => { container.querySelector('form')!.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })) })
    await flush()
    assert.deepEqual(calls.find(call => call.kind === 'insert:ingested_event_chat_messages')?.args, { ingested_event_id: ID, sender_id: 'me', content: 'Я йду!' })
    assert.match(container.textContent!, /Я йду!/)
  } finally { messages = []; await act(async () => root.unmount()) }
})

test('chat explains when it is not connected yet (SQL not applied)', async () => {
  const root = createRoot(container)
  selectError = { code: 'PGRST205', message: "Could not find the table 'public.ingested_event_chat_messages' in the schema cache" }
  try {
    await act(async () => root.render(app(`/event/ingested/${ID}/chat`)))
    await flush()
    assert.match(container.textContent!, /Чат цієї події ще не підключено/)
    assert.ok(container.querySelector('textarea')!.disabled)
  } finally { selectError = null; await act(async () => root.unmount()) }
})
