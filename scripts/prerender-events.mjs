// Static pages for afisha events, generated after `vite build`.
// GitHub Pages serves unknown paths through 404.html (status 404), so search engines and link previews
// never saw an event. For every approved upcoming afisha event this writes dist/event/ingested/<id>/index.html
// with its own title, description, preview image, canonical URL and schema.org/Event markup, plus a sitemap.
// The page is the normal app: React replaces the static summary inside #root as soon as it loads.
//
// Usage: node scripts/prerender-events.mjs dist   (env: VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_APP_URL)
// Never fails the deploy: on any error it logs a warning and leaves the plain SPA build as it is.
import fs from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PAGE = 100
const MAX_EVENTS = 2000

export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
const clip = (value, length) => { const text = String(value ?? '').replace(/\s+/g, ' ').trim(); return text.length > length ? `${text.slice(0, length - 1).trimEnd()}…` : text }
const https = value => typeof value === 'string' && /^https:\/\//i.test(value) ? value : null

export function kyivWhen(iso) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('uk-UA', { timeZone: 'Europe/Kyiv', weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(date)
}

export function eventUrl(site, id) { return `${site}event/ingested/${id}/` }

export function describe(event) {
  const parts = [kyivWhen(event.starts_at), [event.place, event.city].filter(Boolean).join(', ')]
  if (event.price_from) parts.push(`квитки від ${Math.round(Number(event.price_from))} ${event.currency === 'UAH' || !event.currency ? 'грн' : event.currency}`)
  const lead = parts.filter(Boolean).join(' · ')
  return clip(event.description ? `${lead}. ${event.description}` : `${lead}. Знайдіть компанію на подію в Poruch.`, 200)
}

export function eventJsonLd(event, site, defaultImage) {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: clip(event.title, 200),
    startDate: event.starts_at,
    ...(event.ends_at ? { endDate: event.ends_at } : {}),
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: {
      '@type': 'Place',
      name: event.place || event.address || event.city,
      address: { '@type': 'PostalAddress', ...(event.address ? { streetAddress: event.address } : {}), addressLocality: event.city, addressCountry: 'UA' },
      ...(Number.isFinite(Number(event.latitude)) && Number.isFinite(Number(event.longitude)) && event.latitude !== null ? { geo: { '@type': 'GeoCoordinates', latitude: Number(event.latitude), longitude: Number(event.longitude) } } : {}),
    },
    image: [https(event.cover_url) ?? defaultImage],
    description: describe(event),
    url: eventUrl(site, event.id),
    ...(https(event.source_url) ? { offers: { '@type': 'Offer', url: event.source_url, availability: 'https://schema.org/InStock', ...(event.price_from ? { price: String(event.price_from), priceCurrency: event.currency || 'UAH' } : {}) } } : {}),
    ...(event.source_name ? { organizer: { '@type': 'Organization', name: event.source_name } } : {}),
  }
  return JSON.stringify(data).replace(/</g, '\\u003c')
}

/** The built index.html with this event's head and a readable summary inside #root. */
export function eventPage(template, event, site) {
  const title = `${clip(event.title, 90)} — ${event.city} | Poruch`
  const description = describe(event)
  const url = eventUrl(site, event.id)
  const defaultImage = `${site}poruch-logo.png`
  const image = https(event.cover_url) ?? defaultImage
  const set = (html, pattern, replacement) => { if (!pattern.test(html)) throw new Error(`template is missing ${pattern}`); return html.replace(pattern, replacement) }
  let html = template
  html = set(html, /<title>[^<]*<\/title>/, `<title>${escapeHtml(title)}</title>`)
  html = set(html, /<meta name="description" content="[^"]*"\s*\/?>/, `<meta name="description" content="${escapeHtml(description)}" />`)
  html = set(html, /<link rel="canonical" href="[^"]*"\s*\/?>/, `<link rel="canonical" href="${escapeHtml(url)}" />`)
  html = set(html, /<meta property="og:type" content="[^"]*"\s*\/?>/, '<meta property="og:type" content="article" />')
  html = set(html, /<meta property="og:title" content="[^"]*"\s*\/?>/, `<meta property="og:title" content="${escapeHtml(clip(event.title, 90))}" />`)
  html = set(html, /<meta property="og:description" content="[^"]*"\s*\/?>/, `<meta property="og:description" content="${escapeHtml(description)}" />`)
  html = set(html, /<meta property="og:url" content="[^"]*"\s*\/?>/, `<meta property="og:url" content="${escapeHtml(url)}" />`)
  html = set(html, /<meta property="og:image" content="[^"]*"\s*\/?>/, `<meta property="og:image" content="${escapeHtml(image)}" />`)
  html = html.replace(/<meta property="og:image:alt" content="[^"]*"\s*\/?>/, `<meta property="og:image:alt" content="${escapeHtml(clip(event.title, 90))}" />`)
  html = html.replace(/<meta name="twitter:title" content="[^"]*"\s*\/?>/, `<meta name="twitter:title" content="${escapeHtml(clip(event.title, 90))}" />`)
  html = html.replace(/<meta name="twitter:description" content="[^"]*"\s*\/?>/, `<meta name="twitter:description" content="${escapeHtml(description)}" />`)
  html = html.replace(/<meta name="twitter:image" content="[^"]*"\s*\/?>/, `<meta name="twitter:image" content="${escapeHtml(image)}" />`)
  html = set(html, /<\/head>/, `    <script type="application/ld+json">${eventJsonLd(event, site, defaultImage)}</script>\n  </head>`)
  const summary = `<main style="max-width:640px;margin:0 auto;padding:24px;font-family:Manrope,system-ui,sans-serif">`
    + `<p><a href="${escapeHtml(site)}">Poruch — події поруч</a></p>`
    + `<h1>${escapeHtml(event.title)}</h1>`
    + `<p>${escapeHtml(kyivWhen(event.starts_at))}</p>`
    + `<p>${escapeHtml([event.place, event.address, event.city].filter(Boolean).join(', '))}</p>`
    + (event.description ? `<p>${escapeHtml(clip(event.description, 600))}</p>` : '')
    + `</main>`
  html = set(html, /<div id="root"><\/div>/, `<div id="root">${summary}</div>`)
  return html
}

export function sitemap(site, events, today) {
  const urls = [{ loc: site, priority: '1.0' }, { loc: `${site}privacy`, priority: '0.2' }, { loc: `${site}terms`, priority: '0.2' }]
    .concat(events.map(event => ({ loc: eventUrl(site, event.id), priority: '0.7' })))
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(url => `  <url><loc>${escapeHtml(url.loc)}</loc><lastmod>${today}</lastmod><priority>${url.priority}</priority></url>`).join('\n')}\n</urlset>\n`
}

async function rpc(base, key, name, body) {
  const response = await fetch(`${base}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) })
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`)
  return response.json()
}

export async function loadEvents(base, key) {
  const cities = await rpc(base, key, 'poruch_ingest_cities')
  const events = new Map()
  for (const city of Array.isArray(cities) ? cities : []) {
    for (let offset = 0; offset < MAX_EVENTS; offset += PAGE) {
      const page = await rpc(base, key, 'poruch_ingest_feed', { p_city: city.name, p_category: 'all', p_search: '', p_offset: offset, p_limit: PAGE })
      for (const row of Array.isArray(page) ? page : []) if (UUID.test(row?.id ?? '') && row.title && row.starts_at) events.set(row.id, row)
      if (!Array.isArray(page) || page.length < PAGE) break
    }
  }
  return [...events.values()]
}

async function main() {
  const dist = path.resolve(process.argv[2] ?? 'dist')
  const base = (process.env.VITE_SUPABASE_URL ?? '').replace(/\/$/, '')
  const key = process.env.VITE_SUPABASE_ANON_KEY ?? ''
  const site = (process.env.VITE_APP_URL || 'https://poruch.fun/').replace(/\/?$/, '/')
  if (!base || !key) { console.warn('::warning::prerender skipped: Supabase URL or key missing'); return }
  const template = await fs.readFile(path.join(dist, 'index.html'), 'utf8')
  const events = await loadEvents(base, key)
  for (const event of events) {
    const dir = path.join(dist, 'event', 'ingested', event.id)
    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(path.join(dir, 'index.html'), eventPage(template, event, site))
  }
  await fs.writeFile(path.join(dist, 'sitemap.xml'), sitemap(site, events, new Date().toISOString().slice(0, 10)))
  console.log(`prerendered ${events.length} afisha event pages and sitemap.xml`)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch(error => { console.warn(`::warning::prerender skipped: ${error.message}`) })
}
