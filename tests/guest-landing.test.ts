import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('', { url: 'https://poruch.fun/' })
Object.defineProperty(globalThis, 'window', { value: dom.window, configurable: true })
const { showsGuestLanding, markLandingSeen, resetLandingSeenForTests } = await import('../src/lib/landingSeen.ts')

test('the root shows the landing to a first-time guest, but not links that already ask for the feed', () => {
  assert.equal(showsGuestLanding('/', '', false), true)
  assert.equal(showsGuestLanding('/', '?utm_source=google&gclid=x', false), true, 'ad links still land on the landing')
  assert.equal(showsGuestLanding('/', '?when=week', false), false)
  assert.equal(showsGuestLanding('/', '?install=1', false), false)
  assert.equal(showsGuestLanding('/', '', true), false)
  assert.equal(showsGuestLanding('/event/ingested/1', '', false), false)
})

test('choosing the afisha is remembered on this device', () => {
  resetLandingSeenForTests()
  assert.equal(dom.window.localStorage.getItem('poruch:landing-seen'), null)
  markLandingSeen()
  assert.equal(dom.window.localStorage.getItem('poruch:landing-seen'), '1')
  resetLandingSeenForTests()
  markLandingSeen()
  assert.equal(dom.window.localStorage.getItem('poruch:landing-seen'), '1')
})
