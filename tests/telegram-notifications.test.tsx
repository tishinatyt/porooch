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
const { default: TelegramNotifications, TelegramJoinPrompt } = await import('../src/components/profile/TelegramNotifications.tsx')
const { telegramPromptPaused, pauseTelegramPrompt } = await import('../src/hooks/useTelegramLink.ts')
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

test('after-join prompt: offers Telegram, «Не зараз» pauses it for a week on this device', async () => {
  dom.window.localStorage.clear()
  status = { ready: true, bot: 'poruch_fun_bot', linked: false, enabled: false }
  let closed = 0
  const root = await render(<TelegramJoinPrompt eventTitle="Кава в центрі" onClose={() => { closed++ }} />)
  try {
    const dialog = container.querySelector('[role="dialog"]')!
    assert.match(dialog.textContent!, /Ви йдете!/)
    assert.match(dialog.textContent!, /Кава в центрі/)
    assert.match(dialog.textContent!, /Нагадаємо за добу і за 2 години/)
    assert.ok(dialog.querySelector('a[href^="https://t.me/poruch_fun_bot?start="]'))
    assert.equal(telegramPromptPaused(), false)
    await act(async () => { [...container.querySelectorAll('button')].find(button => button.textContent === 'Не зараз')!.click() })
    assert.equal(closed, 1)
    assert.equal(telegramPromptPaused(), true)
  } finally { await act(async () => root.unmount()); dom.window.localStorage.clear() }
})

test('after-join prompt for a request mentions approval and turns into a success state once linked', async () => {
  status = { ready: true, bot: 'poruch_fun_bot', linked: false, enabled: false }
  let closed = 0
  const root = await render(<TelegramJoinPrompt eventTitle="Настолки" pending onClose={() => { closed++ }} />)
  try {
    assert.match(container.textContent!, /Заявку надіслано!/)
    assert.match(container.textContent!, /щойно організатор схвалить заявку/)
    const link = container.querySelector<HTMLAnchorElement>('[role="dialog"] a[href^="https://t.me/"]')!
    link.addEventListener('click', event => event.preventDefault())
    await act(async () => { link.click() })
    assert.match(container.textContent!, /натисніть «Start»/)
    assert.equal(link.textContent, 'Відкрити Telegram ще раз')
    status = { ready: true, bot: 'poruch_fun_bot', linked: true, enabled: true, username: 'olya' }
    await act(async () => { document.dispatchEvent(new dom.window.Event('visibilitychange')) })
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    assert.match(container.textContent!, /Telegram підключено/)
    assert.equal(closed, 0, 'stays open to confirm success')
    await act(async () => { [...container.querySelectorAll('button')].find(button => button.textContent === 'Чудово')!.click() })
    assert.equal(closed, 1)
  } finally { await act(async () => root.unmount()) }
})

test('after-join prompt closes itself when Telegram is already linked or not available', async () => {
  for (const next of [{ ready: true, bot: 'poruch_fun_bot', linked: true, enabled: true }, { ready: false, bot: null, linked: false }]) {
    status = next
    let closed = 0
    const root = await render(<TelegramJoinPrompt eventTitle="Подія" onClose={() => { closed++ }} />)
    assert.equal(container.querySelector('[role="dialog"]'), null)
    assert.equal(closed, 1)
    await act(async () => root.unmount())
  }
})

test('prompt pause lasts seven days and survives broken storage', () => {
  const store = new Map<string, string>()
  const storage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value) } }
  const now = Date.UTC(2026, 11, 2)
  assert.equal(telegramPromptPaused(storage, now), false)
  pauseTelegramPrompt(storage, now)
  assert.equal(telegramPromptPaused(storage, now + 6 * 86400000), true)
  assert.equal(telegramPromptPaused(storage, now + 8 * 86400000), false)
  const broken = { getItem: () => { throw Error('blocked') }, setItem: () => { throw Error('blocked') } }
  assert.equal(telegramPromptPaused(broken, now), false)
  assert.doesNotThrow(() => pauseTelegramPrompt(broken, now))
})
