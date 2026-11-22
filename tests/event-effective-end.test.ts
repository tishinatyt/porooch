import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { effectiveEventEndMs, effectivePublicEventEndMs } from '../src/lib/eventEffectiveEnd.ts'
import { groupEventSessions } from '../src/lib/eventSessions.ts'
import { asExternalEvent } from '../src/lib/ingestedEvents.ts'

const iso = (value: number) => new Date(value).toISOString()
const event = (id: string, starts_at: string, ends_at?: string | null) => asExternalEvent({
  id, title: 'Свято', starts_at, ends_at, place: 'Зала', address: 'Центр', city: 'Київ', category: 'music',
  latitude: 50.45, longitude: 30.52, price_from: null, currency: null, cover_url: null,
  source_url: `https://tickets.test/${id}`, source_name: 'Квитки', partner_params: '', description: '',
})!

test('no ends_at lasts to Kyiv 23:59:59 on the start calendar date',()=>{
  const start=Date.parse('2026-11-22T17:00:00Z') // 19:00 Kyiv
  assert.equal(iso(effectiveEventEndMs(new Date(start).toISOString())), '2026-11-22T21:59:59.000Z')
  assert.ok(effectiveEventEndMs(new Date(start).toISOString()) > Date.parse('2026-11-22T20:00:00Z'))
  assert.ok(!(effectiveEventEndMs(new Date(start).toISOString()) > Date.parse('2026-11-22T22:00:00Z')))
})

test('an explicit ends_at wins over the Kyiv calendar-day fallback',()=>{
  assert.equal(effectiveEventEndMs('2026-11-22T17:00:00Z','2026-11-22T18:45:00Z'),Date.parse('2026-11-22T18:45:00Z'))
})

test('calendar-day end handles Kyiv spring and autumn DST dates',()=>{
  assert.equal(iso(effectiveEventEndMs('2026-03-29T12:00:00Z')), '2026-03-29T20:59:59.000Z')
  assert.equal(iso(effectiveEventEndMs('2026-10-25T12:00:00Z')), '2026-10-25T21:59:59.000Z')
})

test('a session group stays through the last session effective end',()=>{
  const sessions=[event('first','2026-11-22T17:00:00Z'),event('last','2026-11-23T17:00:00Z')]
  const [group]=groupEventSessions(sessions,Date.parse('2026-11-22T20:00:00Z'))
  assert.ok(group)
  assert.equal(group.external!.sessions!.length,2)
  assert.equal(iso(effectivePublicEventEndMs(group)), '2026-11-23T21:59:59.000Z')
  const afterFirstEnd=groupEventSessions([group],Date.parse('2026-11-22T22:00:00Z'))[0]
  assert.equal(afterFirstEnd.event_datetime,'2026-11-23T17:00:00Z')
  assert.equal(groupEventSessions([group],Date.parse('2026-11-23T22:00:00Z')).length,0)
})

test('starts near Kyiv midnight use that local calendar day, not the UTC date',()=>{
  assert.equal(iso(effectiveEventEndMs('2026-11-22T21:30:00Z')), '2026-11-22T21:59:59.000Z')
})

test('SQL migration centralizes effective end in feed, expiry, moderation and city selection without demoting early approvals',()=>{
  const apply=fs.readFileSync('docs/sql/apply-effective-end-2026-11-22.sql','utf8').replace(/^\uFEFF/,'')
  const migration=fs.readFileSync('supabase/migrations/20261122120000_event_effective_end.sql','utf8').replace(/^\uFEFF/,'')
  const applySql=apply.slice(0,apply.indexOf('\n-- Verification and an event starting')).trimEnd()
  assert.equal(applySql,migration.trimEnd())
  assert.match(apply,/create or replace function public\.event_effective_end/)
  assert.match(apply,/at time zone 'Europe\/Kyiv'/)
  assert.match(apply,/public\.event_effective_end\(e\.starts_at,e\.ends_at\)>now\(\)/)
  assert.match(apply,/public\.event_effective_end\(e\.starts_at,e\.ends_at\)<=now\(\)/)
  assert.match(apply,/old\.status='approved'[\s\S]*?new\.status:='approved'/)
  assert.match(apply,/create trigger poruch_ingest_effective_end before insert/)
  assert.match(apply,/select to_regprocedure\('public\.event_effective_end\(timestamp with time zone,timestamp with time zone\)'\) is not null/)
  assert.doesNotMatch(apply,/\$\$/)
  assert.doesNotMatch(apply,/tow_leads|svoya_/i)
})
