import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
// @ts-expect-error plain ESM build script without types
import { eventPage, eventJsonLd, sitemap, describe, escapeHtml } from '../scripts/prerender-events.mjs'

const site = 'https://poruch.fun/'
const event = { id: '11111111-1111-1111-1111-111111111111', title: 'Концерт <«Без обмежень»>', starts_at: '2026-12-05T17:00:00Z', ends_at: null, place: 'Філармонія', address: 'вул. Магістратська, 2', city: 'Чернігів', latitude: 51.49, longitude: 31.3, price_from: 450, currency: 'UAH', source_url: 'https://karabas.com/e/1', cover_url: 'https://img.karabas.com/1.jpg', description: 'Великий концерт.', source_name: 'Karabas' }
const template = fs.readFileSync('index.html', 'utf8').replace(/%VITE_APP_URL%/g, site)

test('event page carries its own title, preview, canonical and schema.org Event, safely escaped', () => {
  const html = eventPage(template, event, site)
  assert.match(html, /<title>Концерт &lt;«Без обмежень»&gt; — Чернігів \| Poruch<\/title>/)
  assert.match(html, /<link rel="canonical" href="https:\/\/poruch.fun\/event\/ingested\/11111111-1111-1111-1111-111111111111\/" \/>/)
  assert.match(html, /<meta property="og:image" content="https:\/\/img.karabas.com\/1.jpg" \/>/)
  assert.match(html, /<meta property="og:type" content="article" \/>/)
  assert.match(html, /<div id="root"><main[^>]*>.*<h1>Концерт &lt;«Без обмежень»&gt;<\/h1>/s)
  assert.doesNotMatch(html, /<«Без/, 'raw angle brackets from data never reach the HTML')
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">(\{"@context":"https:\/\/schema.org","@type":"Event".*?)<\/script>/s)![1])
  assert.equal(ld['@type'], 'Event')
  assert.equal(ld.location.address.addressLocality, 'Чернігів')
  assert.equal(ld.offers.price, '450')
  assert.equal(ld.organizer.name, 'Karabas')
})

test('json-ld never closes the script tag; missing cover falls back to the logo; plain http links are dropped', () => {
  const ld = eventJsonLd({ ...event, title: '</script><b>x', cover_url: 'http://insecure/1.jpg', source_url: 'javascript:alert(1)' }, site, `${site}poruch-logo.png`)
  assert.doesNotMatch(ld, /<\/script>/)
  const data = JSON.parse(ld)
  assert.deepEqual(data.image, ['https://poruch.fun/poruch-logo.png'])
  assert.equal(data.offers, undefined)
})

test('description and sitemap', () => {
  assert.match(describe(event), /Філармонія, Чернігів · квитки від 450 грн\. Великий концерт\./)
  const xml = sitemap(site, [event], '2026-12-03')
  assert.match(xml, /<loc>https:\/\/poruch.fun\/event\/ingested\/11111111-1111-1111-1111-111111111111\/<\/loc>/)
  assert.match(xml, /<loc>https:\/\/poruch.fun\/privacy<\/loc>/)
  assert.equal(escapeHtml(`"<'&>`), '&quot;&lt;&#39;&amp;&gt;')
})
