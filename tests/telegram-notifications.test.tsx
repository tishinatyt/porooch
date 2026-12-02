import test, { mock, after } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import React, { act } from 'react'
const dom = new JSDOM('<!doctype html><div id="app"></div>', { url: 'https://poruch.fun/profile', pretendToBeVisual: true })
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Event', 'MouseEvent']) Object.defineProperty(globalThis, key, { value: dom.window[key as keyof typeof dom.window], configurable: true })
Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { value: true, configurable: true })

let status: any = { ready: true, bot: 'poruch_fun_bot', linked: false, enabled: false, username: null, first_name: null }
let statusError: any = null
const calls: { name: string; args?: any }[] = []
mock.module('../src/lib/supabase.ts', { namedExports: { supabase: { rpc: async (name: string, args?: any) => {
  calls.push({ name, args })
  if (name === 'poruch_telegram_status') return statusError ? { data: null, error: statusError } : { data: status, error: null }
  if (name === 'poruch_telegram_link_code') return { data: 'c0ffee00c0ffee00c0ffee00c0ffee00', error: null }
  if (name === 'poruch_telegram_set_enabled') { status = { ...status, enabled: args.p_enabled }; return { data: null, error: null } }
  if (name === 'poruch_telegram_unlink') { status = { ...status, linked: false, enabled: false, username: null }; return { data: null, error: null } }
  return { data: null, error: { message: 'unexpected' } }
} } } })

const { createRoot } = await import('react-dom/client')
const { default: TelegramNotifications } = await import('../src/components/profile/TelegramNotifications.tsx')
const { parseTelegramStatus, telegramStartLink, telegramAccountLabel } = await import('../src/lib/telegram.ts')
const container = document.getElementById('app')!
after(() => dom.window.close())

async function render(node: React.ReactNode) {
  const root = createRoot(container)
  await act(async () => { root.render(node) })
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
  return root
}

test('status parsing accepts only the server shape, takes the bot name from the server and labels the account', () => {
  assert.equal(parseTelegramStatus(null), null)
  assert.equal(parseTelegramStatus({ linked: true }), null)
  const parsed = parseTelegramStatus({ ready: true, bot: '@poruch_fun_bot', linked: true, enabled: true, username: ' olya ', first_name: 'Оля' })!
  assert.deepEqual(parsed, { ready: true, bot: 'poruch_fun_bot', linked: true, enabled: true, username: 'olya', firstName: 'Оля' })
  assert.equal(telegramAccountLabel(parsed), '@olya')
  assert.equal(telegramAccountLabel({ ...parsed, username: null }), 'Оля')
  assert.equal(parseTelegramStatus({ ready: true, bot: null, linked: false })!.ready, false, 'no bot name yet → not ready')
  assert.equal(parseTelegramStatus({ ready: true, bot: 'x/../evil', linked: false })!.ready, false, 'odd bot names are rejected')
  assert.equal(telegramStartLink('poruch_fun_bot', 'abc'), 'https://t.me/poruch_fun_bot?start=abc')
})

test('hidden until the bot is configured or when the server has no Telegram support yet', async () => {
  status = { ready: false, bot: 'poruch_fun_bot', linked: false, enabled: false }
  let root = await render(<TelegramNotifications />)
  assert.equal(container.textContent, '')
  await act(async () => root.unmount())
  statusError = { message: 'function poruch_telegram_status does not exist' }
  root = await render(<TelegramNotifications />)
  assert.equal(container.textContent, '')
  await act(async () => root.unmount())
  statusError = null
})

test('connect: one-time deep link, waiting hint, then connected account after the bot confirms', async () => {
  status = { ready: true, bot: 'poruch_fun_bot', linked: false, enabled: false, username: null, first_name: null }
  const root = await render(<TelegramNotifications />)
  try {
    const link = container.querySelector<HTMLAnchorElement>('a[href^="https://t.me/"]')!
    assert.equal(link.textContent, 'Підключити Telegram')
    assert.equal(link.getAttribute('href'), telegramStartLink('poruch_fun_bot', 'c0ffee00c0ffee00c0ffee00c0ffee00'))
    assert.equal(link.target, '_blank')
    link.addEventListener('click', event => event.preventDefault())
    await act(async () => { link.click() })
    assert.match(container.textContent!, /натисніть «Start»/)
    status = { ready: true, bot: 'poruch_fun_bot', linked: true, enabled: true, username: 'olya', first_name: 'Оля' }
    await act(async () => { document.dispatchEvent(new dom.window.Event('visibilitychange')) })
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    assert.match(container.textContent!, /Підключено: @olya/)
    assert.doesNotMatch(container.textContent!, /натисніть «Start»/)
  } finally { await act(async () => root.unmount()) }
})

test('connected: switch turns notifications off and on, unlink returns to the connect state', async () => {
  status = { ready: true, bot: 'poruch_fun_bot', linked: true, enabled: true, username: 'olya', first_name: 'Оля' }
  calls.length = 0
  const root = await render(<TelegramNotifications />)
  try {
    const toggle = () => container.querySelector<HTMLButtonElement>('[role="switch"]')!
    assert.equal(toggle().getAttribute('aria-checked'), 'true')
    await act(async () => { toggle().click() })
    assert.deepEqual(calls.find(call => call.name === 'poruch_telegram_set_enabled')?.args, { p_enabled: false })
    assert.equal(toggle().getAttribute('aria-checked'), 'false')
    assert.match(container.textContent!, /Сповіщення вимкнено/)
    await act(async () => { [...container.querySelectorAll('button')].find(button => button.textContent === 'Відключити Telegram')!.click() })
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    assert.ok(container.querySelector('a[href*="?start="]'), 'connect link is offered again')
  } finally { await act(async () => root.unmount()) }
})

test('event page nudge shows only while Telegram is not connected', async () => {
  status = { ready: true, bot: 'poruch_fun_bot', linked: false, enabled: false }
  let root = await render(<TelegramNotifications variant="compact" />)
  assert.match(container.textContent!, /Нагадати в Telegram\?/)
  assert.equal(container.querySelector('a')?.textContent, 'Підключити')
  await act(async () => root.unmount())
  status = { ready: true, bot: 'poruch_fun_bot', linked: true, enabled: true, username: 'olya' }
  root = await render(<TelegramNotifications variant="compact" />)
  assert.equal(container.textContent, '')
  await act(async () => root.unmount())
})
