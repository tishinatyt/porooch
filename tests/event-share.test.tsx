import test, { mock, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { JSDOM } from 'jsdom'
import React, { act } from 'react'
import { eventAuthRedirect, eventReturnPath } from '../src/lib/eventLinks.ts'

const dom = new JSDOM('<!doctype html><div id="app"></div>', { url: 'https://poruch.fun/event/fixture?code=secret#access_token=secret', pretendToBeVisual: true })
for (const key of ['window', 'document', 'location', 'navigator', 'HTMLElement', 'Event', 'MouseEvent']) Object.defineProperty(globalThis, key, { value: dom.window[key as keyof typeof dom.window], configurable: true })
Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { value: true, configurable: true })
const copies: string[] = []
const shares: ShareData[] = []
let guest = false
let googleSignIns = 0
let copyFails = false
let shareError: Error | null = null
function clipboard(available = true) {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: available ? { writeText: async (url: string) => { if (copyFails) throw new Error('Denied'); copies.push(url) } } : undefined })
}
function nativeShare(available = true) {
  Object.defineProperty(navigator, 'share', { configurable: true, value: available ? async (data: ShareData) => { if (shareError) throw shareError; shares.push(data) } : undefined })
}
clipboard(); nativeShare()
mock.module('../src/lib/supabase.ts', { namedExports: { supabase: {
  from: () => ({ update: () => ({ eq: async () => ({ error: null }) }) }),
  auth: { updateUser: async () => ({ error: null }) },
} } })
mock.module('../src/contexts/AuthContext.tsx', { namedExports: { useAuth: () => guest ? ({
  supaUser: null, profile: null, signInWithGoogle: async () => { googleSignIns += 1 },
}) : ({
  supaUser: { id: 'fixture-user', user_metadata: { poruch_onboarding: 'interests' } },
  profile: { name: 'Fixture', city: 'Київ', avatar_url: 'https://example.test/avatar.jpg', interests: ['Кава', 'Кіно'] },
  refreshProfile: async () => {},
}) } })
mock.module('../src/components/BrandLogo.tsx', { defaultExport: () => null })
const { createRoot } = await import('react-dom/client')
const { MemoryRouter, Routes, Route, useLocation } = await import('react-router-dom')
const { default: EventShare } = await import('../src/components/event-detail/EventShare.tsx')
const { default: Onboarding } = await import('../src/pages/Onboarding.tsx')
const container = document.getElementById('app')!
let root: ReturnType<typeof createRoot>
const expectedUrl = 'https://poruch.fun/event/fixture'
async function mount(isPublic = true) {
  copyFails = false; shareError = null; copies.length = 0; shares.length = 0
  root = createRoot(container)
  await act(async () => root.render(<MemoryRouter basename="/" initialEntries={['/event/fixture?code=secret#access_token=secret']}><EventShare eventId="fixture" title="Прогулянка містом" isPublic={isPublic} /></MemoryRouter>))
}
async function click(text: string) { await act(async () => { const button = [...container.querySelectorAll('button')].find(b => b.textContent === text); assert.ok(button, text); button.click() }) }
async function unmount() { await act(async () => root.unmount()) }
after(() => dom.window.close())

test('share copies a canonical event URL with deployment basename and no auth/query fragments', async () => {
  clipboard(); nativeShare(false); await mount()
  try {
    assert.equal(container.querySelector('input'), null)
    await click('Поділитися')
    assert.equal(container.querySelector('input')!.value, expectedUrl)
    assert.doesNotMatch(container.textContent!, /Надіслати через/)
    await click('Копіювати посилання')
    assert.deepEqual(copies, [expectedUrl])
    assert.match(container.querySelector('[role=status]')!.textContent!, /скопійовано/)
    await click('Поділитися'); assert.equal(container.querySelector('input'), null)
  } finally { await unmount() }
})

test('denied or missing clipboard offers a selected manual-copy field, never false success', async () => {
  for (const available of [true, false]) {
    clipboard(available); await mount(); copyFails = true
    try {
      await click('Поділитися'); await click('Копіювати посилання')
      const input = container.querySelector('input')!
      assert.equal(document.activeElement, input)
      assert.equal(input.selectionEnd, expectedUrl.length)
      assert.match(container.querySelector('[role=status]')!.textContent!, /вручну/)
      assert.equal(copies.length, 0)
    } finally { await unmount() }
  }
})

test('native sharing sends only title and clean URL; cancel is quiet and failure keeps copying available', async () => {
  clipboard(); nativeShare(); await mount(false)
  try {
    await click('Поділитися')
    assert.match(container.textContent!, /не надає запрошення/)
    await click('Надіслати через…')
    assert.deepEqual(shares, [{ title: 'Прогулянка містом', url: expectedUrl }])
    shareError = Object.assign(new Error('Cancel'), { name: 'AbortError' })
    await click('Надіслати через…'); assert.equal(container.querySelector('[role=status]')!.textContent, '')
    shareError = new Error('Unavailable'); await click('Надіслати через…')
    assert.match(container.querySelector('[role=status]')!.textContent!, /Не вдалося/)
    await click('Копіювати посилання'); assert.deepEqual(copies, [expectedUrl])
  } finally { await unmount() }
})

test('completing a new profile returns to the page that asked for it (shared event, create); the welcome page leads to the feed', async () => {
  function Form() { const location = useLocation(); return <><output>{location.pathname}</output><Onboarding /></> }
  for (const [entry, destination] of [['/event/fixture', '/event/fixture'], ['/create', '/create'], ['/welcome', '/'], ['/', '/']]) {
    root = createRoot(container)
    await act(async () => root.render(<MemoryRouter initialEntries={[entry]}><Routes><Route path="*" element={<Form />} /></Routes></MemoryRouter>))
    try {
      await click('ГОТОВО')
      assert.equal(container.querySelector('output')!.textContent, destination)
    } finally { await unmount() }
  }
})

test('guest organizer CTA opens sign-in at the preserved creation destination', async () => {
  guest = true; googleSignIns = 0
  root = createRoot(container)
  try {
    await act(async () => root.render(<MemoryRouter initialEntries={['/']}><Onboarding /></MemoryRouter>))
    const cta = [...container.querySelectorAll('a')].find(a => a.textContent?.includes('Створити подію'))
    assert.ok(cta)
    assert.equal(cta.getAttribute('href'), '/create')
    assert.equal(container.querySelectorAll('.landing-hero-organizer').length, 1)
    assert.equal(container.querySelector('.organizer-section'), null)
    assert.equal(container.querySelectorAll('a[href="/create"]').length, 1)
    await act(async () => cta.click())
    assert.match(container.querySelector('h1')!.textContent!, /Увійди, щоб створити подію/)
    await click('УВІЙТИ З GOOGLE')
    assert.equal(googleSignIns, 1)
  } finally { guest = false; await unmount() }
})

test('which pages guests may open, and where onboarding returns', async () => {
  const { onboardingReturnPath } = await import('../src/lib/eventLinks.ts')
  assert.equal(onboardingReturnPath('/event/ingested/abc', '?x=1'), '/event/ingested/abc?x=1')
  assert.equal(onboardingReturnPath('/welcome'), '/')
  assert.equal(onboardingReturnPath('/'), '/')
})

test('OAuth return paths allow local event details and creation within the deployment base', () => {
  assert.equal(eventAuthRedirect('/create', '/', 'https://poruch.fun'), 'https://poruch.fun/create')
  assert.equal(eventAuthRedirect('/porooch/create', '/porooch/', 'https://poruch.fun'), 'https://poruch.fun/porooch/create')
  assert.equal(eventAuthRedirect('/event/fixture', '/', 'https://poruch.fun'), expectedUrl)
  assert.equal(eventAuthRedirect('/event/fixture', '/', 'http://localhost:5173'), 'http://localhost:5173/event/fixture')
  for (const path of ['/other/event/fixture', '/event/fixture/edit', '//evil.test/event/fixture', '/event/%2F%2Fevil.test', '/event/..']) {
    assert.equal(eventAuthRedirect(path, '/', 'https://poruch.fun'), 'https://poruch.fun/')
  }
  assert.equal(eventReturnPath('https://evil.test/event/fixture'), '/')
})

test('GitHub Pages fallback preserves a directly opened event until the app restores it', () => {
  const saved = new Map<string, string>()
  const sessionStorage = { setItem: (key: string, value: string) => saved.set(key, value), getItem: (key: string) => saved.get(key) ?? null, removeItem: (key: string) => saved.delete(key) }
  let redirected = ''
  const page404 = readFileSync(new URL('../public/404.html', import.meta.url), 'utf8').match(/<script>([\s\S]*?)<\/script>/)![1]
  vm.runInNewContext(page404, { sessionStorage, window: { location: { pathname: '/event/fixture', search: '?code=oauth-code', hash: '#access_token=secret', protocol: 'https:', hostname: 'poruch.fun', port: '', replace: (url: string) => { redirected = url } } } })
  assert.equal(redirected, 'https://poruch.fun/')
  const location = { origin: 'https://poruch.fun', pathname: '/' }
  const restore = readFileSync(new URL('../index.html', import.meta.url), 'utf8').match(/<script>\s*\/\/ Restore[\s\S]*?<\/script>/)![0].replace(/<\/?script>/g, '').replaceAll('%BASE_URL%', '/')
  vm.runInNewContext(restore, { URL, sessionStorage, window: { location, history: { replaceState: (_state: unknown, _title: string, url: string) => { location.pathname = url } } } })
  assert.equal(location.pathname, '/event/fixture?code=oauth-code#access_token=secret')
  assert.equal(saved.size, 0)
})
