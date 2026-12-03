import test from 'node:test'
import assert from 'node:assert/strict'
import { filterByWhen, parseWhenParam, pickedDayLabel, todayInKyiv, whenEmptyLabel, whenParamValue, whenRange } from '../src/lib/whenFilter.ts'

const at = (iso: string) => Date.parse(iso)
const iso = (ms: number) => new Date(ms).toISOString()
const range = (key: string, now: string, date?: string) => {
  const value = whenRange({ key: key as never, date }, at(now))!
  return [iso(value.from), iso(value.to)]
}

test('periods follow the Kyiv calendar on a weekday (Thursday)', () => {
  const thu = '2026-12-03T10:00:00+02:00'
  assert.deepEqual(range('today', thu), ['2026-12-02T22:00:00.000Z', '2026-12-03T22:00:00.000Z'])
  assert.deepEqual(range('tomorrow', thu), ['2026-12-03T22:00:00.000Z', '2026-12-04T22:00:00.000Z'])
  assert.deepEqual(range('weekend', thu), ['2026-12-04T16:00:00.000Z', '2026-12-06T22:00:00.000Z'], 'Friday 18:00 → Monday 00:00')
  assert.deepEqual(range('week', thu), ['2026-12-02T22:00:00.000Z', '2026-12-06T22:00:00.000Z'], 'today → Monday 00:00')
  assert.equal(whenRange({ key: 'all' }, at(thu)), null)
})

test('late evening in Kyiv is still «today», even though UTC already moved on', () => {
  assert.equal(todayInKyiv(at('2026-12-03T23:30:00+02:00')), '2026-12-03')
  assert.deepEqual(range('today', '2026-12-03T23:30:00+02:00'), ['2026-12-02T22:00:00.000Z', '2026-12-03T22:00:00.000Z'])
})

test('weekend while it is already the weekend, and on Friday morning', () => {
  assert.deepEqual(range('weekend', '2026-12-05T15:00:00+02:00'), ['2026-12-04T22:00:00.000Z', '2026-12-06T22:00:00.000Z'], 'Saturday: from today')
  assert.deepEqual(range('weekend', '2026-12-06T12:00:00+02:00'), ['2026-12-05T22:00:00.000Z', '2026-12-06T22:00:00.000Z'], 'Sunday: just today')
  assert.deepEqual(range('weekend', '2026-12-04T09:00:00+02:00'), ['2026-12-04T16:00:00.000Z', '2026-12-06T22:00:00.000Z'], 'Friday: from 18:00')
  assert.deepEqual(range('weekend', '2026-12-07T09:00:00+02:00'), ['2026-12-11T16:00:00.000Z', '2026-12-13T22:00:00.000Z'], 'Monday: the coming weekend')
})

test('a picked day, including the spring clock change, and bad input', () => {
  assert.deepEqual(range('date', '2026-12-03T10:00:00+02:00', '2026-12-31'), ['2026-12-30T22:00:00.000Z', '2026-12-31T22:00:00.000Z'])
  const dst = whenRange({ key: 'date', date: '2026-03-29' })!
  assert.equal(dst.to - dst.from, 23 * 3600 * 1000, 'the day clocks go forward has 23 hours')
  assert.equal(whenRange({ key: 'date', date: '2026-02-30' }), null)
  assert.equal(whenRange({ key: 'date' }), null)
})

const event = (id: string, start: string, extra: Record<string, unknown> = {}) => ({ id, title: id, category: 'music', address_text: '', event_datetime: start, min_age: 0, max_age: 99, gender_filter: 'any', cover_photo_url: null, max_participants: 0, participant_count: 0, distance_km: 1.5, organizer: null, ...extra }) as never

test('filtering: start inside the window, running exhibitions, and grouped afisha showings', () => {
  const now = at('2026-12-03T10:00:00+02:00')
  const friNoon = event('fri-noon', '2026-12-04T12:00:00+02:00')
  const friNight = event('fri-night', '2026-12-04T19:00:00+02:00')
  const expo = event('expo', '2026-11-20T10:00:00+02:00', { external: { sourceName: 'x', url: 'https://x', priceFrom: null, currency: null, endsAt: '2026-12-20T18:00:00+02:00' } })
  const thuShow = event('show-thu', '2026-12-03T19:00:00+02:00', { external: { sourceName: 'x', url: 'https://x/1', priceFrom: 300, currency: 'UAH' } })
  const satShow = event('show-sat', '2026-12-05T17:00:00+02:00', { location_lat: 51.5, external: { sourceName: 'x', url: 'https://x/2', priceFrom: 450, currency: 'UAH' } })
  const grouped = event('ingested-group:show', '2026-12-03T19:00:00+02:00', { distance_km: 0.8, external: { sourceName: 'x', url: 'https://x/1', priceFrom: 300, currency: 'UAH', sessions: [thuShow, satShow] } })
  const all = [friNoon, friNight, expo, grouped]

  assert.deepEqual(filterByWhen(all, { key: 'weekend' }, now).map((item: { id: string }) => item.id), ['fri-night', 'expo', 'ingested-group:show'])
  const weekendShow = filterByWhen(all, { key: 'weekend' }, now).find((item: { id: string }) => item.id === 'ingested-group:show') as never as { event_datetime: string; distance_km: number; location_lat: number; external: { url: string; priceFrom: number; sessions: unknown[] } }
  assert.equal(weekendShow.event_datetime, '2026-12-05T17:00:00+02:00', 'card shows the Saturday showing')
  assert.equal(weekendShow.external.url, 'https://x/2')
  assert.equal(weekendShow.external.priceFrom, 450)
  assert.equal(weekendShow.external.sessions.length, 2, 'all dates stay available on the card')
  assert.equal(weekendShow.distance_km, 0.8)
  assert.deepEqual(filterByWhen(all, { key: 'today' }, now).map((item: { id: string }) => item.id), ['expo', 'ingested-group:show'])
  assert.deepEqual(filterByWhen(all, { key: 'tomorrow' }, now).map((item: { id: string }) => item.id), ['fri-noon', 'fri-night', 'expo'])
  assert.equal(filterByWhen(all, { key: 'all' }, now), all)
  assert.deepEqual(filterByWhen(all, { key: 'date', date: '2026-12-25' }, now), [])
})

test('address parameter and labels', () => {
  assert.deepEqual(parseWhenParam('weekend'), { key: 'weekend' })
  assert.deepEqual(parseWhenParam('2026-12-31'), { key: 'date', date: '2026-12-31' })
  assert.deepEqual(parseWhenParam('all'), { key: 'all' })
  assert.deepEqual(parseWhenParam('вихідні'), { key: 'all' })
  assert.deepEqual(parseWhenParam(null), { key: 'all' })
  assert.equal(whenParamValue({ key: 'week' }), 'week')
  assert.equal(whenParamValue({ key: 'all' }), null)
  assert.equal(whenParamValue({ key: 'date', date: '2026-12-31' }), '2026-12-31')
  assert.equal(pickedDayLabel('2026-12-05'), 'сб, 5 груд.')
  assert.equal(whenEmptyLabel({ key: 'weekend' }), 'на вихідні')
  assert.equal(whenEmptyLabel({ key: 'date', date: '2026-12-31' }), 'на чт, 31 груд.')
})
