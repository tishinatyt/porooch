import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { shouldReload } from '../src/lib/pwaUpdates.ts'

test('PWA reloads only for a new worker version, never initial installation, repeats or a stale shell after reload', () => {
  assert.equal(shouldReload('a', 'a', null), false)
  assert.equal(shouldReload('a', null, null), false)
  assert.equal(shouldReload('a', 'b', null), true)
  assert.equal(shouldReload('a', 'b', 'b'), false)
  assert.equal(shouldReload('b', 'b', 'b'), false)
  assert.equal(shouldReload('b', 'c', 'b'), true)
  assert.equal(shouldReload('a', 'b', 'older', 'b'), false, 'history guard wins when a full sessionStorage still returns an older value')
})

test('custom worker runtime reports its build version and leaves caching and navigation to Workbox', async () => {
  const handlers = new Map<string, any>()
  const code = fs.readFileSync('pwa/runtime.js', 'utf8').replaceAll('__PORUCH_BUILD_ID__', 'test-b')
  vm.runInNewContext(code, {
    self: { registration: { scope: 'https://example.test/app/' }, addEventListener: (event: string, callback: any) => handlers.set(event, callback) },
  })
  assert.equal(handlers.has('fetch'), false, 'custom runtime must not cache API or data requests')
  assert.equal(handlers.has('install'), false, 'Workbox owns app shell installation and precache')
  let answer: unknown
  handlers.get('message')({ data: { type: 'PORUCH_GET_VERSION' }, ports: [{ postMessage: (value: any) => { answer = value.version } }] })
  assert.equal(answer, 'test-b')
  const config = fs.readFileSync('vite.config.ts', 'utf8')
  assert.match(config, /registerType: 'autoUpdate'/)
  assert.match(config, /navigateFallback: 'index\.html'/)
  assert.match(config, /globPatterns: \['index\.html', '\*\*\/\*\.\{js,css,woff,woff2,ttf,otf\}'\]/)
  assert.doesNotMatch(config, /supabase-cache|supabase\.co.*cache/)
})

test('image consent SQL copies match and the public projection defaults to no source image', () => {
  const sql = fs.readFileSync('supabase/migrations/20261116100000_event_sources_images.sql', 'utf8')
  assert.equal(sql, fs.readFileSync('docs/sql/event-sources-images.sql', 'utf8'))
  assert.match(sql, /use_source_images boolean not null default false/)
  assert.match(sql, /case when s.use_source_images then e.cover_url else null end/)
})
