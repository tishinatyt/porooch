import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { materialEventFields, publicationGuard } from '../src/lib/ingestPublication.ts'
import { parseSchemaEvents } from '../scripts/ingest/normalize.mjs'
import { runIngest } from '../scripts/ingest/run.mjs'
import { registerAdapter } from '../scripts/ingest/adapters.mjs'
import { groupEventSessions } from '../src/lib/eventSessions.ts'
import { asExternalEvent } from '../src/lib/ingestedEvents.ts'

const facts={title:'Не п’яна',starts_at:'2099-01-01T18:00:00Z',place:'Театр',address:'Street 1',city:'Київ',event_status:'EventScheduled'}
const parse=(price:number)=>parseSchemaEvents(`<script type="application/ld+json">${JSON.stringify({'@type':'Event',name:facts.title,startDate:facts.starts_at,location:{name:facts.place,address:{streetAddress:facts.address,addressLocality:facts.city}},offers:{price,priceCurrency:'UAH'},url:'/show'})}</script>`,{city:facts.city,url:'https://test.example/events',default_category:'theatre'})[0]
test('unchanged observations and price-only changes have identical material fields despite a changed full fingerprint',()=>{
  const first=parse(100),again=parse(100),price=parse(200)
  assert.equal(first.fingerprint,again.fingerprint)
  assert.notEqual(first.fingerprint,price.fingerprint)
  assert.deepEqual(first.material_fields,price.material_fields)
  assert.deepEqual(materialEventFields({...facts,title:'  НЕ   П `ЯНА  '}),materialEventFields(facts))
})
test('date, venue address and relevant status changes require review; other fields are quiet',()=>{
  const initial=materialEventFields(facts)
  for(const changes of [{title:'Other title'},{starts_at:'2099-01-02T18:00:00Z'},{place:'Other hall'},{address:'Street 2'},{event_status:'EventCancelled'},{event_status:'EventPostponed'},{event_status:'EventRescheduled'}]) assert.notDeepEqual(materialEventFields({...facts,...changes}),initial)
  const metadata={...facts,price_from:999,cover_url:'https://x.test/poster',source_url:'https://x.test/new',description:'New text',latitude:42,longitude:20,raw_data:{changed:true},category:'other',fingerprint:'new',dedup_hash:'new'}
  assert.deepEqual(materialEventFields(metadata),initial)
  assert.equal(publicationGuard(20,100),false)
  assert.equal(publicationGuard(21,100),true)
  assert.equal(publicationGuard(1,1),true)
  assert.equal(publicationGuard(0,0),false)
})
test('source preflight runs once before all chunks, freezes the source guard and records warning without losing ordinary data writes',async()=>{
  const rows=Array.from({length:250},(_,i)=>({...facts,external_id:String(i),fingerprint:'hash',dedup_hash:String(i),latitude:50,longitude:30}))
  registerAdapter('publication-fixture',async()=>rows)
  const calls:{name:string;args:any}[]=[],writes:any[]=[]
  const db={from:()=>{const q:any={select:()=>q,eq:()=>q,order:()=>q,range:async()=>({data:[{id:'source',type:'publication-fixture'}],error:null})};return q},rpc:async(name:string,args:any)=>{
    calls.push({name,args})
    if(name==='poruch_ingest_claim')return {data:'token',error:null}
    if(name==='poruch_ingest_prepare_publication'){assert.equal(args.p_items.length,250);return {data:{total:100,affected:21,blocked:true},error:null}}
    if(name==='poruch_ingest_batch'){writes.push(args);return {data:args.p_items.map((row:any)=>({external_id:row.external_id,result:'updated'})),error:null}}
    return {data:null,error:null}
  }}
  const result=await runIngest(db,{}, {geocode:async()=>null})
  assert.deepEqual(writes.map(row=>row.p_items.length),[100,100,50])
  assert.ok(calls.findIndex(row=>row.name==='poruch_ingest_prepare_publication')<calls.findIndex(row=>row.name==='poruch_ingest_batch'))
  assert.equal(result.warnings.length,1)
  assert.match(calls.find(row=>row.name==='poruch_ingest_finish')!.args.p_result,/warning_publication_guard/)
})
test('missing safety RPC stops a source before the first data write',async()=>{
  registerAdapter('missing-safety-fixture',async()=>[{...facts,external_id:'1'}])
  const writes:string[]=[]
  const db={from:()=>{const q:any={select:()=>q,eq:()=>q,order:()=>q,range:async()=>({data:[{id:'source',type:'missing-safety-fixture'}],error:null})};return q},rpc:async(name:string)=>{
    if(name==='poruch_ingest_claim')return {data:'token',error:null}
    if(name==='poruch_ingest_prepare_publication')return {data:null,error:{code:'PGRST202'}}
    if(name==='poruch_ingest_batch')writes.push(name)
    return {data:null,error:null}
  }}
  assert.equal((await runIngest(db,{})).failed,1)
  assert.equal(writes.length,0)
})
test('SQL keeps approved and moderation metadata for any fingerprint change, flags only material changes, guards whole-source expiry and journals transitions',()=>{
  const sql=fs.readFileSync('docs/sql/ingest-publication-safety.sql','utf8')
  assert.equal(sql,fs.readFileSync('supabase/migrations/20261119130000_ingest_publication_safety.sql','utf8'))
  assert.match(sql,/elsif old.status='approved' then\s+new.status:='approved';new.reviewed_at:=old.reviewed_at;new.reviewed_by:=old.reviewed_by/)
  assert.match(sql,/if not v_blocked and poruch_private.ingest_material/)
  assert.match(sql,/new.needs_review:=true/)
  assert.match(sql,/new.event_status:=old.event_status/)
  assert.match(sql,/v_affected::bigint\*5>v_total/)
  assert.match(sql,/on conflict\(source_id,run_token,mode\) do nothing/)
  assert.match(sql,/v_source.affected::bigint\*5>v_source.total/)
  assert.match(sql,/new.ever_approved_at:=coalesce/)
  assert.match(sql,/insert into poruch_private.ingest_publication_audit/)
  assert.match(sql,/e.needs_review=p_needs_review/)
  const feed=sql.split('create or replace function poruch_private.ingest_feed')[1].split('end $fn$;')[0]
  assert.doesNotMatch(feed,/EventCancelled|EventPostponed/)
  assert.doesNotMatch(sql,/as \$\$|tow_leads|svoya_/)
})
test('approved cancellations stay in the UI feed and recovery never infers prior publication from update timestamps',()=>{
  const event=asExternalEvent({id:'cancelled',...facts,category:'theatre',latitude:null,longitude:null,price_from:100,currency:'UAH',cover_url:null,source_url:'https://test.example/tickets',source_name:'Source',partner_params:'',description:'',event_status:'EventCancelled'})!
  assert.equal(groupEventSessions([event]).length,1)
  const restore=fs.readFileSync('docs/sql/restore-approved-2026-11-18.sql','utf8')
  assert.match(restore,/false as proven_approved_before_incident/)
  assert.match(restore,/unnest\(array\[\]::uuid\[\]\)/)
  assert.match(restore,/e.status='pending' and e.starts_at>now\(\)/)
  assert.ok(restore.indexOf('with incident')<restore.indexOf('-- выполнять после проверки'))
})
