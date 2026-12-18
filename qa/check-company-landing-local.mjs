// Local browser check for the guest landing, «Шукаю компанію» on the afisha and the weekly pulse.
// Everything runs against offline fixtures: Supabase requests are answered here, other hosts are blocked.
// Usage: node qa/check-company-landing-local.mjs   (screenshots → qa-artifacts/company-landing/)
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { pathToFileURL } from 'node:url'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright')
const base = 'http://127.0.0.1:4179'
const outDir = 'qa-artifacts/company-landing'
await fs.mkdir(outDir, { recursive: true })
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '4179', '--strictPort'], {
  env: { ...process.env, VITE_SUPABASE_URL: 'https://offline.supabase.invalid', VITE_SUPABASE_ANON_KEY: 'offline-fixture', VITE_APP_URL: `${base}/`, VITE_GA_MEASUREMENT_ID: '', VITE_SHOW_DEMO_EVENTS: 'false' },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let serverLog = ''
server.stdout.on('data', data => { serverLog += data })
server.stderr.on('data', data => { serverLog += data })

const photos = ['poruch-concert.jpg', 'poruch-coffee.jpg', 'poruch-walk.jpg', 'poruch-friends.jpg', 'poruch-friends-city.jpg']
// Kyiv is UTC+2 in winter: local hour H on day +offset is H-2 UTC.
const day = (offsetDays, hour) => {
  const kyiv = new Date(Date.now() + 2 * 3600e3)
  return new Date(Date.UTC(kyiv.getUTCFullYear(), kyiv.getUTCMonth(), kyiv.getUTCDate() + offsetDays, hour - 2, 0)).toISOString()
}
const EVENTS = [
  ['Щедрик: різдвяний концерт хору', 'music', 1, 18, 'Філармонія', 51.4930, 31.2980],
  ['Стендап: новорічний відкритий мікрофон', 'other', 1, 19, 'Арт-простір «Мала сцена»', 51.4970, 31.2880],
  ['Квіз у пабі: зимовий сезон', 'games', 2, 19, 'Паб на Валу', 51.4990, 31.2950],
  ['Лускунчик', 'theatre', 3, 17, 'Драмтеатр ім. Шевченка', 51.4915, 31.3020],
  ['Новорічний ярмарок на Валу', 'food', 2, 12, 'Вал', 51.4975, 31.2990],
  ['Забіг «Зимова Десна» 5 км', 'sport', 3, 10, 'Набережна', 51.4870, 31.3110],
  ['Кіноклуб: «Тіні забутих предків»', 'cinema', 6, 19, 'Кінотеатр «Дружба»', 51.5040, 31.2860],
].map(([title, category, offset, hour, place, latitude, longitude], index) => ({
  id: `30000000-0000-4000-8000-00000000000${index + 1}`, title, category, starts_at: day(offset, hour), ends_at: null, place, address: 'Чернігів', city: 'Чернігів', latitude, longitude,
  price_from: 250 + index * 50, currency: 'UAH', cover_url: `https://img.fixture.test/${photos[index % photos.length]}`, use_source_images: true,
  source_url: `https://karabas.example.test/event/${index + 1}`, source_name: 'Karabas', partner_params: '', description: 'Опис події з афіші.', event_status: null,
}))
const COUNTS = [{ ingested_event_id: EVENTS[0].id, seekers: 3, spare: 1 }, { ingested_event_id: EVENTS[1].id, seekers: 2, spare: 0 }]
const me = '10000000-0000-4000-8000-000000000001'
let company = [
  { user_id: '20000000-0000-4000-8000-000000000001', ticket: 'have', created_at: '2026-12-16T10:00:00Z', user: { id: '20000000-0000-4000-8000-000000000001', name: 'Олена', avatar_url: null, interests: ['Музика', 'Кава', 'Театр'] } },
  { user_id: '20000000-0000-4000-8000-000000000002', ticket: 'not_yet', created_at: '2026-12-16T11:00:00Z', user: { id: '20000000-0000-4000-8000-000000000002', name: 'Андрій', avatar_url: null, interests: ['Спорт'] } },
  { user_id: '20000000-0000-4000-8000-000000000003', ticket: 'spare', created_at: '2026-12-16T12:00:00Z', user: { id: '20000000-0000-4000-8000-000000000003', name: 'Марта', avatar_url: null, interests: ['Кава', 'Прогулянки'] } },
]

let browser
try {
  const deadline = Date.now() + 30000
  while (true) {
    if (server.exitCode !== null) throw Error(`Local server exited: ${serverLog}`)
    try { if ((await fetch(base)).ok) break } catch { /* wait */ }
    if (Date.now() > deadline) throw Error(`Vite startup timed out: ${serverLog}`)
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome' })

  async function contextFor(width, signedIn = false) {
    const context = await browser.newContext({ viewport: { width, height: width < 640 ? 844 : 900 }, ...(width < 640 ? { isMobile: true, hasTouch: true } : {}), serviceWorkers: 'block', reducedMotion: 'no-preference' })
    await context.routeWebSocket('**/*', socket => socket.close())
    const user = { id: me, aud: 'authenticated', role: 'authenticated', email: 'fixture@example.test', is_anonymous: false, app_metadata: { provider: 'google' }, user_metadata: { poruch_onboarding: 'complete' }, created_at: '2026-01-01T00:00:00Z' }
    const profile = { id: me, name: 'Дмитро', age: 40, gender: 'male', city: 'Чернігів', avatar_url: `${base}/poruch-logo.png`, interests: ['Кава', 'Музика', 'Прогулянки'], profile_photos: [], google_verified: true }
    const expires = Math.floor(Date.now() / 1000) + 3600
    const jwt = `${Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')}.${Buffer.from(JSON.stringify({ sub: me, aud: 'authenticated', role: 'authenticated', exp: expires })).toString('base64url')}.offline`
    if (signedIn) await context.addInitScript(session => localStorage.setItem('sb-offline-auth-token', JSON.stringify(session)), { access_token: jwt, refresh_token: 'offline-refresh', expires_in: 3600, expires_at: expires, token_type: 'bearer', user })
    await context.route('**/*', async route => {
      const request = route.request()
      const url = new URL(request.url())
      if (url.origin === base) return route.continue()
      if (url.hostname === 'img.fixture.test') return route.fulfill({ path: `public/images/landing${url.pathname}`, contentType: 'image/jpeg' })
      if (url.hostname !== 'offline.supabase.invalid') return route.abort()
      if (url.pathname === '/auth/v1/user') return route.fulfill({ json: user })
      if (url.pathname.startsWith('/rest/v1/users')) return route.fulfill({ json: request.headers().accept?.includes('vnd.pgrst.object') ? profile : [profile] })
      if (url.pathname.endsWith('/rpc/poruch_ingest_feed')) {
        const body = request.postDataJSON() ?? {}
        return route.fulfill({ json: (body.p_offset ?? 0) > 0 ? [] : EVENTS })
      }
      if (url.pathname.endsWith('/rpc/poruch_ingest_event')) return route.fulfill({ json: EVENTS.find(event => event.id === request.postDataJSON()?.p_id) ?? null })
      if (url.pathname.endsWith('/rpc/poruch_ingest_company_counts')) return route.fulfill({ json: COUNTS })
      if (url.pathname === '/rest/v1/ingested_event_company') {
        if (request.method() === 'POST') {
          const row = request.postDataJSON()
          company = [...company.filter(person => person.user_id !== me), { user_id: me, ticket: row.ticket, created_at: new Date().toISOString(), user: { id: me, name: profile.name, avatar_url: profile.avatar_url, interests: profile.interests } }]
          return route.fulfill({ status: 201, json: [] })
        }
        if (request.method() === 'DELETE') { company = company.filter(person => person.user_id !== me); return route.fulfill({ status: 204 }) }
        return route.fulfill({ json: company })
      }
      if (url.pathname.includes('/rpc/')) return route.fulfill({ json: [] })
      if (url.pathname.startsWith('/rest/v1/')) return route.fulfill({ json: [] })
      return route.fulfill({ json: {} })
    })
    return context
  }
  async function noOverflow(page, label) {
    const dims = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, viewport: innerWidth }))
    assert.ok(dims.scroll <= dims.viewport + 1, `${label}: horizontal overflow ${JSON.stringify(dims)}`)
  }

  // 1. Landing for guests: live phone, notices, weekly pulse, QR on desktop; both hero actions on the first screen.
  for (const width of [390, 1024, 1440]) {
    const context = await contextFor(width)
    const page = await context.newPage()
    await page.goto(`${base}/welcome`)
    await page.locator('.lp-live').waitFor()
    assert.match(await page.locator('.lp-live').textContent(), /Чернігів: \d+ (подія|події|подій) в афіші цього тижня/)
    for (const action of ['Знайти подію', 'Створити подію']) {
      const box = await page.locator('.landing-hero-actions').getByText(action, { exact: true }).boundingBox()
      assert.ok(box && box.y + box.height <= page.viewportSize().height, `${action} on the first screen at ${width}px`)
    }
    assert.equal(await page.locator('.lp-qr').isVisible(), width >= 1024)
    assert.equal(await page.locator('.lp-fan .lp-phone').count(), 3)
    await page.locator('.lp-next-item').waitFor()
    assert.match(await page.locator('.lp-next-item').getAttribute('href'), /^\/event\/ingested\//)
    await page.locator('.lp-map-list a').first().waitFor()
    assert.ok(await page.locator('.lp-map-list a').count() >= 2)
    assert.equal(await page.locator('.lp-how-card').count(), 6)
    assert.match(await page.locator('#lp-map-title').textContent(), /Афіша на мапі/)
    await page.waitForTimeout(1200)
    await noOverflow(page, `landing-${width}`)
    await page.screenshot({ path: `${outDir}/landing-${width}-hero.png` })
    await page.waitForTimeout(3700)
    await page.screenshot({ path: `${outDir}/landing-${width}-hero-later.png` })
    await page.locator('.lp-map').scrollIntoViewIfNeeded()
    await page.waitForTimeout(600)
    await page.screenshot({ path: `${outDir}/landing-${width}-map.png` })
    await page.locator('.lp-how').scrollIntoViewIfNeeded()
    await page.waitForTimeout(400)
    await page.locator('.lp-how').screenshot({ path: `${outDir}/landing-${width}-howto.png` })
    await page.evaluate(() => scrollTo(0, 0))
    await page.screenshot({ path: `${outDir}/landing-${width}-full.png`, fullPage: true })
    await page.locator('.lp-ticket-choices').getByText('Є зайвий').click()
    assert.equal(await page.locator('.lp-ticket-people li.is-me').count(), 1)
    await context.close()
  }

  // 2. A first-time guest at the root sees the landing; «Знайти подію» opens the afisha, which the root keeps showing after a reload.
  //    Then the guest home: weekly pulse in the guest banner and above the afisha; company line on afisha cards.
  for (const width of [390, 1440]) {
    const context = await contextFor(width)
    const page = await context.newPage()
    await page.goto(base)
    await page.locator('#landing-title').waitFor()
    assert.equal(await page.locator('.home-card-company').count(), 0, 'no feed behind the landing')
    await page.locator('.landing-hero-actions').getByText('Знайти подію', { exact: true }).click()
    await page.locator('.home-card-company').first().waitFor()
    assert.equal(new URL(page.url()).pathname, '/')
    await page.reload()
    await page.locator('.home-card-company').first().waitFor()
    assert.equal(await page.locator('#landing-title').count(), 0, 'the root opens the feed once the guest chose it')
    assert.match(await page.locator('#guest-welcome-title').locator('..').textContent(), /в афіші цього тижня/)
    assert.match(await page.locator('.home-card-company').first().textContent(), /3 шукають компанію, є зайвий квиток/)
    const pulse = page.locator('.home-week-pulse:visible').first()
    await pulse.waitFor()
    await noOverflow(page, `home-guest-${width}`)
    await page.screenshot({ path: `${outDir}/home-guest-${width}.png` })
    await pulse.click()
    await page.waitForURL(/when=week/)
    await context.close()
  }

  // 3. Afisha event page: guest sees the count and a sign-in CTA; a member marks a ticket status and appears in the list.
  {
    const context = await contextFor(390)
    const page = await context.newPage()
    await page.goto(`${base}/event/ingested/${EVENTS[0].id}#company`)
    await page.locator('#company').getByText(/3 людини шукають компанію/).waitFor()
    await page.screenshot({ path: `${outDir}/event-guest-390.png` })
    await page.getByRole('button', { name: 'Шукаю компанію' }).click()
    await page.waitForURL(/\/event\/ingested\/[^/]+\/company$/)
    await context.close()
  }
  for (const width of [390, 1440]) {
    company = company.filter(person => person.user_id !== me)
    const context = await contextFor(width, true)
    const page = await context.newPage()
    await page.goto(`${base}/event/ingested/${EVENTS[0].id}#company`)
    await page.locator('#company li').first().waitFor()
    await page.locator('#company').getByText(/Спільне з вами: кава, музика/).waitFor()
    await page.locator('#company').getByRole('button', { name: 'Є зайвий' }).click()
    await page.locator('#company').getByText('Дмитро (ви)').waitFor()
    assert.equal(await page.locator('#company').getByRole('button', { name: 'Є зайвий' }).getAttribute('aria-pressed'), 'true')
    await noOverflow(page, `event-member-${width}`)
    await page.locator('#company').screenshot({ path: `${outDir}/event-member-${width}-company.png` })
    await page.screenshot({ path: `${outDir}/event-member-${width}.png` })
    await context.close()
  }

  // 3b. A signed-in member opening the root goes straight to the feed, never through the landing.
  {
    const context = await contextFor(390, true)
    const page = await context.newPage()
    await page.goto(base)
    await page.locator('.home-card-company').first().waitFor()
    assert.equal(await page.locator('#landing-title').count(), 0)
    await context.close()
  }

  // 3c. The QR link from the landing opens the app itself on the phone, not the landing again.
  {
    const context = await contextFor(390)
    const page = await context.newPage()
    await page.goto(`${base}/?install=1`)
    await page.locator('.home-card-company').first().waitFor()
    assert.equal(await page.locator('#landing-title').count(), 0)
    await context.close()
  }

  // 4. Desktop install offer with the QR code (members see it on the home screen).
  {
    const context = await contextFor(1440, true)
    const page = await context.newPage()
    await page.goto(`${base}/?install=1`)
    await page.getByText('Poruch на телефоні').waitFor()
    await page.screenshot({ path: `${outDir}/home-member-1440-qr.png` })
    await context.close()
  }
  console.log('company/landing local checks passed')
} finally {
  await browser?.close()
  server.kill()
}
