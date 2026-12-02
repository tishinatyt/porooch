import test from 'node:test'
import assert from 'node:assert/strict'
import { ALL_CITIES, UKRAINIAN_CITIES, UKRAINIAN_OBLAST_CENTERS, cityLabel, findCity, searchCities, readSelectedCity, mergePublishedCities } from '../src/lib/cities.ts'
import { getCityDemoEvents, getDemoEvent } from '../src/components/home/demoEvents.ts'

test('oblast centres stay first and compatible; the catalogue adds district towns with oblasts and Russian names', () => {
  assert.equal(UKRAINIAN_CITIES.length, 24)
  assert.deepEqual(UKRAINIAN_CITIES.map(city => city.name), [...UKRAINIAN_OBLAST_CENTERS])
  assert.deepEqual(ALL_CITIES.slice(0, 24), UKRAINIAN_CITIES)
  assert.ok(ALL_CITIES.length > 150)
  assert.equal(new Set(ALL_CITIES.map(city => city.id)).size, ALL_CITIES.length)
  assert.equal(new Set(ALL_CITIES.map(cityLabel)).size, ALL_CITIES.length, 'labels are unique, so a saved label points to one city')
  for (const city of ALL_CITIES) {
    assert.match(city.id, /^UA\d{17}$/)
    assert.ok(city.region, `${city.name} has an oblast`)
    assert.ok(city.lat > 44 && city.lat < 53 && city.lng > 22 && city.lng < 41, `${city.name} is inside Ukraine`)
  }
  assert.equal(findCity('Ніжин')?.region, 'Чернігівська')
  assert.equal(searchCities('Нежин')[0]?.name, 'Ніжин')
  assert.equal(searchCities('кривой')[0]?.name, 'Кривий Ріг')
  assert.equal(searchCities('Біла')[0]?.name, 'Біла Церква')
  assert.equal(searchCities('Чернігівська').length > 10, true, 'typing an oblast lists its towns')
  const pervomaisk = ALL_CITIES.filter(city => city.name === 'Первомайськ')
  for (const city of pervomaisk) assert.equal(findCity(cityLabel(city))?.id, city.id)
  assert.equal(findCity('Миколаїв')?.lat, 46.975)
  assert.equal(searchCities('Чернигов')[0]?.name, 'Чернігів')
  assert.equal(searchCities('Киев')[0]?.name, 'Київ')
  assert.equal(searchCities('неіснуюче місто').length, 0)
  const city = findCity('Львів')!
  assert.equal(readSelectedCity({ getItem: () => city.id })?.name, 'Львів')
  assert.equal(readSelectedCity({ getItem: () => 'unknown' }), null)
  assert.equal(readSelectedCity({ getItem: () => { throw Error('Storage disabled') } }), null)
  assert.equal(readSelectedCity({ getItem: () => findCity('Ніжин')!.id })?.name, 'Ніжин')
})
test('cities with events rise to the top of the list; unknown published cities are still offered', () => {
  const cities = mergePublishedCities([{ name: 'Ніжин' }, { name: 'Нежин' }, { name: 'Вилкове', latitude: 45.4, longitude: 29.6 }].map(row => ({ latitude: null, longitude: null, ...row })))
  const nizhyn = cities.find(city => city.name === 'Ніжин')!
  assert.equal(nizhyn.hasEvents, true)
  assert.equal(cities.filter(city => city.name === 'Ніжин').length, 1)
  assert.equal(cities.find(city => city.name === 'Київ')!.hasEvents, undefined)
  assert.equal(cities.find(city => city.name === 'Вилкове')?.hasEvents, true)
  assert.equal(ALL_CITIES.some(city => city.hasEvents), false, 'the shared catalogue is not mutated')
})
test('every centre has exactly one personal and one public test event with stable deep links', () => {
  const now = new Date('2026-10-24T23:59:59Z')
  const all = UKRAINIAN_CITIES.flatMap(city => {
    const events = getCityDemoEvents(city, now)
    assert.deepEqual(events.map(event => event.event_type), ['personal', 'public'])
    for (const event of events) {
      assert.ok(event.address_text.includes(city.name))
      assert.ok(Date.parse(event.event_datetime) > now.getTime())
      assert.equal(event.isDemo, true)
      assert.equal(event.participant_count, 0)
      assert.equal(event.organizer?.google_verified, false)
      assert.equal(event.organizer?.id, '')
      assert.match(event.description!, /Реальна зустріч не запланована/)
      assert.deepEqual(getDemoEvent(event.id, now), event)
      assert.ok(Math.abs(event.location_lat! - city.lat) < 0.002)
    }
    return events
  })
  assert.equal(all.length, 48)
  assert.equal(new Set(all.map(event => event.id)).size, 48)
  assert.equal(getDemoEvent('demo-city-UA00000000000000000-public'), null)
  assert.equal(getDemoEvent('not-an-event'), null)
})
