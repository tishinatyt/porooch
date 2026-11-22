-- One-run Porooch publication safety SQL. Requires the existing ingest schema and published-events.sql. Do not run a restore here.
-- Idempotent: definitions are replaceable and the trigger is dropped before recreation.
begin;

create or replace function public.event_effective_end(p_starts_at timestamptz,p_ends_at timestamptz)
returns timestamptz language sql stable set search_path='' as $fn$
 select case when p_ends_at is not null then p_ends_at
  when p_starts_at is null then null
  else (((p_starts_at at time zone 'Europe/Kyiv')::date+time '23:59:59') at time zone 'Europe/Kyiv') end;
$fn$;
create or replace function poruch_private.ingest_apply_effective_end() returns trigger
language plpgsql security definer set search_path='' as $fn$
begin
 if new.status='expired' and public.event_effective_end(new.starts_at,new.ends_at)>clock_timestamp()
    and (TG_OP='INSERT' or old.status in ('expired','approved')) then
  if TG_OP='UPDATE' and (old.status='approved' or old.ever_approved_at is not null) then new.status:='approved';
  else new.status:='pending'; end if;
 end if;
 return new;
end $fn$;
drop trigger if exists poruch_ingest_effective_end on public.ingested_events;
create trigger poruch_ingest_effective_end before insert or update on public.ingested_events for each row execute function poruch_private.ingest_apply_effective_end();
revoke all on function poruch_private.ingest_apply_effective_end() from public,anon,authenticated,service_role;

-- Manual, repeatable. Apply AFTER published-events.sql. No historical approvals are inferred.
alter table public.ingested_events add column if not exists needs_review boolean not null default false;
alter table public.ingested_events add column if not exists review_requested_at timestamptz;
alter table public.ingested_events add column if not exists review_changes jsonb not null default '[]';
alter table public.ingested_events add column if not exists ever_approved_at timestamptz;
-- Only current approvals are evidence. Do not backfill pending from updated_at.
update public.ingested_events as e set ever_approved_at=coalesce(e.reviewed_at,now()) where e.status='approved' and e.ever_approved_at is null;

create table if not exists poruch_private.ingest_publication_runs(
 source_id uuid not null,run_token uuid not null,mode text not null default 'collect',
 total integer not null,affected integer not null,blocked boolean not null,created_at timestamptz not null default clock_timestamp(),
 primary key(source_id,run_token,mode)
);
create table if not exists poruch_private.ingest_publication_audit(
 id bigint generated always as identity primary key,event_id uuid not null,source_id uuid not null,
 previous_status text,next_status text,previous_review boolean,next_review boolean,
 actor uuid,origin text not null,created_at timestamptz not null default clock_timestamp()
);
alter table poruch_private.ingest_publication_runs enable row level security;
alter table poruch_private.ingest_publication_audit enable row level security;
revoke all on poruch_private.ingest_publication_runs,poruch_private.ingest_publication_audit from public,anon,authenticated,service_role;

create or replace function poruch_private.ingest_normalized_text(p_text text) returns text
language sql immutable set search_path='' as $fn$
 select lower(btrim(regexp_replace(regexp_replace(translate(coalesce(p_text,''),'`ВґвЂКј'||chr(39),'вЂ™вЂ™вЂ™вЂ™вЂ™'),
  '[[:space:]]*вЂ™[[:space:]]*','вЂ™','g'),'[[:space:]' || chr(8203)||chr(65279)||']+',' ','g')));
$fn$;
create or replace function poruch_private.ingest_material(p_item jsonb) returns jsonb
language sql stable set search_path='' as $fn$
 select jsonb_build_object('title',poruch_private.ingest_normalized_text(p_item->>'title'),
 'starts_at',extract(epoch from (p_item->>'starts_at')::timestamptz),
 'venue',jsonb_build_object('name',poruch_private.ingest_normalized_text(p_item->>'place'),'address',poruch_private.ingest_normalized_text(p_item->>'address'),'city',poruch_private.ingest_normalized_text(p_item->>'city')),
 'status',case when p_item->>'event_status' in ('EventCancelled','EventPostponed','EventRescheduled') then p_item->>'event_status' else 'EventScheduled' end);
$fn$;
create or replace function poruch_private.ingest_prepare_publication(p_source uuid,p_token uuid,p_items jsonb) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare v_total integer;v_affected integer;v_blocked boolean;
begin
 perform pg_catalog.pg_advisory_xact_lock(1760916000);
 if not exists(select 1 from public.event_sources s where s.id=p_source and s.enabled and s.run_token=p_token and s.last_run_at>now()-interval '3 hours') then raise exception 'invalid_run_token'; end if;
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items)>20000 then raise exception 'invalid_publication_plan'; end if;
 select count(*) into v_total from public.ingested_events e where e.status in ('pending','approved') and
  (e.source_id=p_source or exists(select 1 from unnest(e.source_keys) as k(value) where starts_with(k.value,p_source::text||':')));
 select count(distinct e.id) into v_affected from jsonb_array_elements(p_items) as x(item)
 join public.ingested_events e on e.source_keys @> array[p_source::text||':'||(x.item->>'external_id')] or (e.source_id=p_source and e.external_id=x.item->>'external_id')
 where not poruch_private.ingest_is_hidden(to_jsonb(e)) and (
  (e.status='approved' and (not e.needs_review or e.event_status is distinct from (x.item->>'event_status')) and poruch_private.ingest_material(to_jsonb(e)) is distinct from poruch_private.ingest_material(x.item)) or
  (e.status='pending' and exists(select 1 from public.event_sources s where s.id=p_source and s.auto_publish)
    and poruch_private.moderation_reason(x.item,now()) is null));
 v_blocked:=v_total>0 and v_affected::bigint*5>v_total;
 insert into poruch_private.ingest_publication_runs(source_id,run_token,total,affected,blocked)
 values(p_source,p_token,v_total,v_affected,v_blocked) on conflict(source_id,run_token,mode) do nothing;
 -- Freeze the first plan: later chunks cannot recompute a smaller denominator.
 return (select jsonb_build_object('total',r.total,'affected',r.affected,'blocked',r.blocked) from poruch_private.ingest_publication_runs r where r.source_id=p_source and r.run_token=p_token and r.mode='collect');
end $fn$;
create or replace function public.poruch_ingest_prepare_publication(p_source uuid,p_token uuid,p_items jsonb) returns jsonb
language sql security invoker set search_path='' as $fn$ select poruch_private.ingest_prepare_publication(p_source,p_token,p_items); $fn$;

create or replace function poruch_private.ingest_protect_publication() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare v_source uuid;v_token uuid;v_blocked boolean;v_changes jsonb;v_collector boolean;
begin
 v_source:=nullif(current_setting('poruch.ingest_source',true),'')::uuid;
 v_token:=nullif(current_setting('poruch.ingest_token',true),'')::uuid;
 v_collector:=v_source is not null or coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'role','')='service_role';
 if current_setting('poruch.expiring',true)='true' then v_collector:=false; end if;
 if v_collector then
  select r.blocked into v_blocked from poruch_private.ingest_publication_runs r where r.source_id=v_source and r.run_token=v_token and r.mode='collect';
  v_blocked:=coalesce(v_blocked,true);
  if TG_OP='UPDATE' then
   -- Explicit permanent hides retain priority. Source facts can NEVER demote an approval.
   if new.raw_data->>'moderation_reason'='hidden' then new.status:='rejected';
   elsif old.status='approved' then
    new.status:='approved';new.reviewed_at:=old.reviewed_at;new.reviewed_by:=old.reviewed_by;
    new.ever_approved_at:=coalesce(old.ever_approved_at,old.reviewed_at,now());
    new.needs_review:=old.needs_review;new.review_requested_at:=old.review_requested_at;new.review_changes:=old.review_changes;
    if v_blocked then new.event_status:=old.event_status; end if;
    if not v_blocked and poruch_private.ingest_material(to_jsonb(old)) is distinct from poruch_private.ingest_material(to_jsonb(new)) then
     select coalesce(jsonb_agg(a.key),'[]') into v_changes from jsonb_each(poruch_private.ingest_material(to_jsonb(old))) as a(key,value)
      where a.value is distinct from poruch_private.ingest_material(to_jsonb(new))->a.key;
     new.needs_review:=true;new.review_requested_at:=clock_timestamp();new.review_changes:=v_changes;
    end if;
   elsif v_blocked then
    new.status:=old.status;new.needs_review:=old.needs_review;new.reviewed_at:=old.reviewed_at;new.reviewed_by:=old.reviewed_by;
    new.event_status:=old.event_status;
    new.review_requested_at:=old.review_requested_at;new.review_changes:=old.review_changes;new.ever_approved_at:=old.ever_approved_at;
   end if;
  elsif v_blocked and new.status='approved' then new.status:='pending'; end if;
 end if;
 if new.status='approved' then new.ever_approved_at:=coalesce(new.ever_approved_at,clock_timestamp()); end if;
 if TG_OP='UPDATE' then
  if old.status is distinct from new.status or old.needs_review is distinct from new.needs_review then
   insert into poruch_private.ingest_publication_audit(event_id,source_id,previous_status,next_status,previous_review,next_review,actor,origin)
   values(new.id,new.source_id,old.status,new.status,old.needs_review,new.needs_review,auth.uid(),case when current_setting('poruch.expiring',true)='true' then 'expire' when v_collector then 'collector' else 'moderator' end);
  end if;
 end if;
 return new;
end $fn$;
drop trigger if exists poruch_ingest_publication_guard on public.ingested_events;
create trigger poruch_ingest_publication_guard before insert or update on public.ingested_events for each row execute function poruch_private.ingest_protect_publication();

-- Keep an approved row ID when canonical hashes migrate, avoiding DELETE of the published row.
do $fn$
begin
 if to_regprocedure('poruch_private.ingest_item_legacy(uuid,uuid,jsonb)') is null then
  alter function poruch_private.ingest_item_core(uuid,uuid,jsonb) rename to ingest_item_legacy;
 end if;
end $fn$;
create or replace function poruch_private.ingest_item_core(p_source uuid,p_token uuid,p_item jsonb) returns text
language plpgsql security definer set search_path='' as $fn$
declare v_old public.ingested_events;
begin
 perform pg_catalog.pg_advisory_xact_lock(1760916000);
 select e.* into v_old from public.ingested_events e where e.source_keys @> array[p_source::text||':'||(p_item->>'external_id')] and e.status='approved' for update;
 if v_old.id is not null then p_item:=p_item||jsonb_build_object('dedup_hash',v_old.dedup_hash); end if;
 return poruch_private.ingest_item_legacy(p_source,p_token,p_item);
end $fn$;
create or replace function poruch_private.ingest_item(p_source uuid,p_token uuid,p_item jsonb) returns text
language plpgsql security definer set search_path='' as $fn$
declare v_result text;v_source text:=current_setting('poruch.ingest_source',true);v_token text:=current_setting('poruch.ingest_token',true);
begin
 perform pg_catalog.pg_advisory_xact_lock(1760916000);
 if not exists(select 1 from public.event_sources s where s.id=p_source and s.enabled and s.run_token=p_token and s.last_run_at>now()-interval '3 hours') then raise exception 'invalid_run_token'; end if;
 if poruch_private.ingest_is_hidden(p_item||jsonb_build_object('source_keys',jsonb_build_array(p_source::text||':'||(p_item->>'external_id')))) then return 'hidden'; end if;
 -- Old clients fail closed for status/flag changes too.
 insert into poruch_private.ingest_publication_runs(source_id,run_token,total,affected,blocked) values(p_source,p_token,0,0,true) on conflict(source_id,run_token,mode) do nothing;
 perform set_config('poruch.ingest_source',p_source::text,true);perform set_config('poruch.ingest_token',p_token::text,true);
 v_result:=poruch_private.ingest_item_visible(p_source,p_token,p_item);
 perform set_config('poruch.ingest_source',coalesce(v_source,''),true);perform set_config('poruch.ingest_token',coalesce(v_token,''),true);
 return v_result;
end $fn$;

-- Expiry is also a collector status change: guard whole-source expiry before touching rows.
create or replace function poruch_private.ingest_expire() returns void
language plpgsql security definer set search_path='' as $fn$
declare v_source record;v_service boolean:=coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'role','')='service_role';
begin
 perform pg_catalog.pg_advisory_xact_lock(1760916000);
 for v_source in select e.source_id,count(*) as total,count(*) filter(where public.event_effective_end(e.starts_at,e.ends_at)<=now()) as affected
  from public.ingested_events e where e.status in ('pending','approved') group by e.source_id loop
  if v_service and v_source.affected::bigint*5>v_source.total then
   insert into poruch_private.ingest_publication_runs(source_id,run_token,mode,total,affected,blocked) values(v_source.source_id,gen_random_uuid(),'expire',v_source.total,v_source.affected,true);
   update public.event_sources as s set last_result='warning_publication_guard_expire' where s.id=v_source.source_id;
  else
   -- Expiry has its own checked context, distinct from incoming source updates.
   perform set_config('poruch.expiring','true',true);
   update public.ingested_events as e set status='expired',updated_at=now() where e.source_id=v_source.source_id and e.status in ('pending','approved')
    and public.event_effective_end(e.starts_at,e.ends_at)<=now();
   perform set_config('poruch.expiring','',true);
  end if;
 end loop;
end $fn$;

create or replace function poruch_private.ingest_publication_warnings(p_since timestamptz) returns jsonb
language sql stable security definer set search_path='' as $fn$
 select coalesce(jsonb_agg(to_jsonb(v)),'[]') from (select distinct on(r.source_id,r.mode) r.source_id as source,r.mode,r.total,r.affected from poruch_private.ingest_publication_runs r where r.blocked and r.created_at>=p_since order by r.source_id,r.mode,r.created_at desc) v;
$fn$;
create or replace function public.poruch_ingest_publication_warnings(p_since timestamptz) returns jsonb language sql security invoker set search_path='' as $fn$ select poruch_private.ingest_publication_warnings(p_since); $fn$;
create or replace function poruch_private.ingest_finish(p_id uuid,p_token uuid,p_found integer,p_changed integer,p_result text) returns void
language plpgsql security definer set search_path='' as $fn$
begin
 if p_found<0 or p_changed<0 or p_result!~'^[a-z_0-9]{1,80}$' then raise exception 'invalid_run_result'; end if;
 update public.event_sources as s set last_finished_at=now(),last_result=case when exists(select 1 from poruch_private.ingest_publication_runs r where r.source_id=p_id and r.blocked and (r.run_token=p_token or (r.mode='expire' and r.created_at>=s.last_run_at-interval '5 minutes'))) then 'warning_publication_guard' else p_result end,
 last_found=p_found,last_changed=p_changed,found_count=s.found_count+p_found,changed_count=s.changed_count+p_changed,run_token=null where s.id=p_id and s.run_token=p_token;
end $fn$;

-- Approved cancellations/postponements stay public with their status badge.
create or replace function poruch_private.ingest_feed(p_city text,p_category text,p_search text,p_offset integer,p_limit integer) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
begin
 if p_city is null or p_category is null or p_offset is null or p_limit is null or char_length(p_city)>120 or char_length(p_search)>200 or p_offset<0 or p_limit not between 1 and 100 then raise exception 'invalid_feed_filters'; end if;
 return coalesce((select jsonb_agg(to_jsonb(v)) from (
  select e.id,e.title,e.starts_at,e.ends_at,e.place,e.address,e.latitude,e.longitude,e.city,e.category,e.price_from,e.currency,e.source_url,e.event_status,
   case when coalesce((to_jsonb(s)->>'use_source_images')::boolean,false) then e.cover_url else null end as cover_url,e.description,
   s.name as source_name,s.partner_params,coalesce((to_jsonb(s)->>'use_source_images')::boolean,false) as use_source_images
  from public.ingested_events e join public.event_sources s on s.id=e.source_id
  where e.status='approved' and public.event_effective_end(e.starts_at,e.ends_at)>now() and lower(e.city)=lower(btrim(p_city))
   and (p_category='all' or e.category=p_category) and (coalesce(p_search,'')='' or position(lower(p_search) in lower(e.title||' '||e.place||' '||e.address))>0)
  order by e.starts_at,e.id offset p_offset limit p_limit
 ) v),'[]'::jsonb);
end $fn$;
-- Extend the published queue without keeping ambiguous overloads.
do $fn$
begin
 if to_regprocedure('poruch_private.published_batch_legacy(text,text,uuid[],jsonb,text,uuid,text,text,uuid,timestamptz)') is null then
  alter function poruch_private.published_batch(text,text,uuid[],jsonb,text,uuid,text,text,uuid,timestamptz) rename to published_batch_legacy;
 end if;
end $fn$;
drop function if exists public.poruch_published_batch(text,text,uuid[],jsonb,text,uuid,text,text,uuid,timestamptz);
create or replace function poruch_private.published_batch(
 p_action text,p_category text default null,p_ids uuid[] default null,p_versions jsonb default '{}',p_city text default '',p_source uuid default null,p_filter_category text default '',p_search text default '',p_after uuid default null,p_snapshot timestamptz default null,p_needs_review boolean default null
) returns jsonb language plpgsql security definer set search_path='' as $fn$
declare v_ids uuid[]:=p_ids;v_versions jsonb:=p_versions;v_snapshot timestamptz:=coalesce(p_snapshot,clock_timestamp());v_after uuid:=p_after;v_result jsonb;v_item public.ingested_events;v_n integer:=0;v_skip integer:=0;
begin
 if not poruch_private.is_admin() then raise exception using errcode='42501',message='admin_required'; end if;
 if p_action is null or p_action not in ('unpublish','hide','category','reviewed') or p_city is null or p_filter_category is null or p_search is null or char_length(p_search)>200 or char_length(p_city)>120 or (p_ids is not null and cardinality(p_ids) not between 1 and 100) or p_versions is null or jsonb_typeof(p_versions)<>'object' then raise exception 'invalid_published_action'; end if;
 perform pg_catalog.pg_advisory_xact_lock(1760916000);
 if p_ids is null then
  select array_agg(v.id order by v.id),jsonb_object_agg(v.id::text,case when v.updated_at>v_snapshot then to_jsonb('1970-01-01T00:00:00Z'::text) else to_jsonb(v.updated_at) end) into v_ids,v_versions from (
   select e.id,e.updated_at from public.ingested_events e where e.status='approved'
    and (p_city='' or e.city=p_city) and (p_source is null or e.source_id=p_source) and (p_filter_category='' or e.category=p_filter_category)
    and (p_needs_review is null or e.needs_review=p_needs_review) and (p_search='' or position(lower(p_search) in lower(e.title))>0)
    and (p_after is null or e.id>p_after) and e.collected_at<=v_snapshot order by e.id limit 100
  ) v;
 end if;
 if coalesce(cardinality(v_ids),0)=0 then return jsonb_build_object('processed',0,'skipped',0,'done',true,'cursor',p_after,'snapshot',v_snapshot); end if;
 v_after:=v_ids[array_upper(v_ids,1)];
 if p_action='reviewed' then
  for v_item in select e.* from public.ingested_events e where e.id=any(v_ids) for update loop
   if v_item.status<>'approved' or v_item.updated_at is distinct from (v_versions->>v_item.id::text)::timestamptz then v_skip:=v_skip+1;continue; end if;
   update public.ingested_events as e set needs_review=false,review_requested_at=null,review_changes='[]',reviewed_at=now(),reviewed_by=auth.uid(),updated_at=now() where e.id=v_item.id;
   v_n:=v_n+1;
  end loop;
  v_result:=jsonb_build_object('processed',v_n,'skipped',cardinality(v_ids)-v_n);
 else
  v_result:=poruch_private.published_batch_legacy(p_action::text,p_category::text,v_ids::uuid[],v_versions::jsonb,p_city::text,p_source::uuid,p_filter_category::text,p_search::text,null::uuid,v_snapshot::timestamptz);
 end if;
 return v_result||jsonb_build_object('cursor',v_after,'snapshot',v_snapshot,'done',p_ids is not null or not exists(
  select 1 from public.ingested_events e where e.status='approved' and e.id>v_after and e.collected_at<=v_snapshot
   and (p_city='' or e.city=p_city) and (p_source is null or e.source_id=p_source) and (p_filter_category='' or e.category=p_filter_category)
   and (p_needs_review is null or e.needs_review=p_needs_review) and (p_search='' or position(lower(p_search) in lower(e.title))>0)));
end $fn$;
create or replace function public.poruch_published_batch(
 p_action text,p_category text default null,p_ids uuid[] default null,p_versions jsonb default '{}',p_city text default '',p_source uuid default null,p_filter_category text default '',p_search text default '',p_after uuid default null,p_snapshot timestamptz default null,p_needs_review boolean default null
) returns jsonb language sql security invoker set search_path='' as $fn$
 select poruch_private.published_batch(p_action,p_category,p_ids,p_versions,p_city,p_source,p_filter_category,p_search,p_after,p_snapshot,p_needs_review);
$fn$;
revoke all on function poruch_private.published_batch_legacy(text,text,uuid[],jsonb,text,uuid,text,text,uuid,timestamptz) from public,anon,authenticated,service_role;
revoke all on function poruch_private.published_batch(text,text,uuid[],jsonb,text,uuid,text,text,uuid,timestamptz,boolean),public.poruch_published_batch(text,text,uuid[],jsonb,text,uuid,text,text,uuid,timestamptz,boolean) from public,anon,authenticated,service_role;
grant execute on function poruch_private.published_batch(text,text,uuid[],jsonb,text,uuid,text,text,uuid,timestamptz,boolean),public.poruch_published_batch(text,text,uuid[],jsonb,text,uuid,text,text,uuid,timestamptz,boolean) to authenticated;
create or replace function poruch_private.ingest_cities() returns jsonb
language sql stable security definer set search_path='' as $fn$
  with known(name,latitude,longitude) as (values
    ('Р’С–РЅРЅРёС†СЏ',49.2331,28.4682),
    ('Р”РЅС–РїСЂРѕ',48.4647,35.0462),
    ('Р”РѕРЅРµС†СЊРє',48.0159,37.8029),
    ('Р–РёС‚РѕРјРёСЂ',50.2547,28.6587),
    ('Р—Р°РїРѕСЂС–Р¶Р¶СЏ',47.8388,35.1396),
    ('Р†РІР°РЅРѕ-Р¤СЂР°РЅРєС–РІСЃСЊРє',48.9226,24.7111),
    ('РљРёС—РІ',50.4501,30.5234),
    ('РљСЂРѕРїРёРІРЅРёС†СЊРєРёР№',48.5079,32.2623),
    ('Р›СѓРіР°РЅСЃСЊРє',48.574,39.3078),
    ('Р›СѓС†СЊРє',50.7472,25.3254),
    ('Р›СЊРІС–РІ',49.8397,24.0297),
    ('РњРёРєРѕР»Р°С—РІ',46.975,31.9946),
    ('РћРґРµСЃР°',46.4825,30.7233),
    ('РџРѕР»С‚Р°РІР°',49.5883,34.5514),
    ('Р С–РІРЅРµ',50.6199,26.2516),
    ('РЎСѓРјРё',50.9077,34.7981),
    ('РўРµСЂРЅРѕРїС–Р»СЊ',49.5535,25.5948),
    ('РЈР¶РіРѕСЂРѕРґ',48.6208,22.2879),
    ('РҐР°СЂРєС–РІ',49.9935,36.2304),
    ('РҐРµСЂСЃРѕРЅ',46.6354,32.6169),
    ('РҐРјРµР»СЊРЅРёС†СЊРєРёР№',49.423,26.9871),
    ('Р§РµСЂРєР°СЃРё',49.4444,32.0598),
    ('Р§РµСЂРЅС–РІС†С–',48.2915,25.9403),
    ('Р§РµСЂРЅС–РіС–РІ',51.493,31.2945)
  ), active as (
    select e.city,avg(e.latitude) filter (where e.longitude is not null) as latitude,avg(e.longitude) filter (where e.latitude is not null) as longitude
    from public.ingested_events e join public.event_sources s on s.id=e.source_id
    where s.enabled and e.status='approved' and public.event_effective_end(e.starts_at,e.ends_at)>now()
    group by e.city
  ) select coalesce(jsonb_agg(jsonb_build_object('name',a.city,'latitude',coalesce(k.latitude,a.latitude),'longitude',coalesce(k.longitude,a.longitude)) order by a.city),'[]'::jsonb)
  from active a left join known k on lower(k.name)=lower(a.city);
$fn$;
revoke all on function poruch_private.ingest_normalized_text(text),poruch_private.ingest_material(jsonb),poruch_private.ingest_protect_publication(),poruch_private.ingest_item_legacy(uuid,uuid,jsonb),poruch_private.ingest_item_core(uuid,uuid,jsonb) from public,anon,authenticated,service_role;
revoke all on function poruch_private.ingest_prepare_publication(uuid,uuid,jsonb),public.poruch_ingest_prepare_publication(uuid,uuid,jsonb),poruch_private.ingest_publication_warnings(timestamptz),public.poruch_ingest_publication_warnings(timestamptz) from public,anon,authenticated,service_role;
grant execute on function poruch_private.ingest_prepare_publication(uuid,uuid,jsonb),public.poruch_ingest_prepare_publication(uuid,uuid,jsonb),poruch_private.ingest_publication_warnings(timestamptz),public.poruch_ingest_publication_warnings(timestamptz) to service_role;
notify pgrst,'reload schema';

-- Ordered fix extension: retain the admin's manually selected category.
create or replace function poruch_private.ingest_protect_publication() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare
 v_source uuid;
 v_token uuid;
 v_blocked boolean;
 v_changes jsonb;
 v_collector boolean;
begin
 v_source:=nullif(current_setting('poruch.ingest_source',true),'')::uuid;
 v_token:=nullif(current_setting('poruch.ingest_token',true),'')::uuid;
 v_collector:=v_source is not null or coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'role','')='service_role';
 if current_setting('poruch.expiring',true)='true' then v_collector:=false; end if;

 -- The category control in moderation/published admin is an editorial override.
 if TG_OP='UPDATE' and not v_collector and new.category is distinct from old.category then
  new.raw_data:=coalesce(new.raw_data,'{}'::jsonb)||jsonb_build_object('moderation_manual_category',true);
 end if;

 if v_collector then
  select r.blocked into v_blocked from poruch_private.ingest_publication_runs r
   where r.source_id=v_source and r.run_token=v_token and r.mode='collect';
  v_blocked:=coalesce(v_blocked,true);
  if TG_OP='UPDATE' then
   if new.raw_data->>'moderation_reason'='hidden' then
    new.status:='rejected';
   elsif old.status='approved' then
    new.status:='approved';
    new.reviewed_at:=old.reviewed_at;
    new.reviewed_by:=old.reviewed_by;
    new.ever_approved_at:=coalesce(old.ever_approved_at,old.reviewed_at,now());
    new.needs_review:=old.needs_review;
    new.review_requested_at:=old.review_requested_at;
    new.review_changes:=old.review_changes;
    if old.raw_data->>'moderation_manual_category'='true' then
     new.category:=old.category;
     new.raw_data:=coalesce(new.raw_data,'{}'::jsonb)||jsonb_build_object('moderation_manual_category',true);
    end if;
    if v_blocked then new.event_status:=old.event_status; end if;
    if not v_blocked and poruch_private.ingest_material(to_jsonb(old)) is distinct from poruch_private.ingest_material(to_jsonb(new)) then
     select coalesce(jsonb_agg(a.key),'[]'::jsonb) into v_changes
      from jsonb_each(poruch_private.ingest_material(to_jsonb(old))) as a(key,value)
      where a.value is distinct from poruch_private.ingest_material(to_jsonb(new))->a.key;
     new.needs_review:=true;
     new.review_requested_at:=clock_timestamp();
     new.review_changes:=v_changes;
    end if;
   elsif v_blocked then
    new.status:=old.status;
    new.needs_review:=old.needs_review;
    new.reviewed_at:=old.reviewed_at;
    new.reviewed_by:=old.reviewed_by;
    new.event_status:=old.event_status;
    new.review_requested_at:=old.review_requested_at;
    new.review_changes:=old.review_changes;
    new.ever_approved_at:=old.ever_approved_at;
   end if;
  elsif v_blocked and new.status='approved' then
   new.status:='pending';
  end if;
 end if;

 if new.status='approved' then new.ever_approved_at:=coalesce(new.ever_approved_at,clock_timestamp()); end if;
 if TG_OP='UPDATE' and (old.status is distinct from new.status or old.needs_review is distinct from new.needs_review) then
  insert into poruch_private.ingest_publication_audit(event_id,source_id,previous_status,next_status,previous_review,next_review,actor,origin)
  values(new.id,new.source_id,old.status,new.status,old.needs_review,new.needs_review,auth.uid(),
   case when current_setting('poruch.expiring',true)='true' then 'expire' when v_collector then 'collector' else 'moderator' end);
 end if;
 return new;
end $fn$;
commit;

-- Post-commit verification: each required object should be true.
select object_name, object_exists
from (values
 ('table poruch_private.ingest_publication_audit', to_regclass('poruch_private.ingest_publication_audit') is not null),
 ('table poruch_private.ingest_publication_runs', to_regclass('poruch_private.ingest_publication_runs') is not null),
 ('trigger poruch_ingest_publication_guard', exists(select 1 from pg_trigger where tgrelid=to_regclass('public.ingested_events') and tgname='poruch_ingest_publication_guard' and not tgisinternal)),
 ('function poruch_private.ingest_protect_publication()', to_regprocedure('poruch_private.ingest_protect_publication()') is not null),
 ('function poruch_private.ingest_item_core(uuid,uuid,jsonb)', to_regprocedure('poruch_private.ingest_item_core(uuid,uuid,jsonb)') is not null),
 ('function poruch_private.ingest_prepare_publication(uuid,uuid,jsonb)', to_regprocedure('poruch_private.ingest_prepare_publication(uuid,uuid,jsonb)') is not null),
 ('function public.poruch_ingest_prepare_publication(uuid,uuid,jsonb)', to_regprocedure('public.poruch_ingest_prepare_publication(uuid,uuid,jsonb)') is not null),
 ('function public.event_effective_end(timestamptz,timestamptz)', to_regprocedure('public.event_effective_end(timestamp with time zone,timestamp with time zone)') is not null),
 ('trigger poruch_ingest_effective_end', exists(select 1 from pg_trigger where tgrelid=to_regclass('public.ingested_events') and tgname='poruch_ingest_effective_end' and not tgisinternal)),
 ('function poruch_private.ingest_expire()', to_regprocedure('poruch_private.ingest_expire()') is not null),
 ('function poruch_private.ingest_feed(text,text,text,integer,integer)', to_regprocedure('poruch_private.ingest_feed(text,text,text,integer,integer)') is not null),
 ('function poruch_private.published_batch(text,text,uuid[],jsonb,text,uuid,text,text,uuid,timestamptz,boolean)', to_regprocedure('poruch_private.published_batch(text,text,uuid[],jsonb,text,uuid,text,text,uuid,timestamptz,boolean)') is not null),
 ('function poruch_private.ingest_publication_warnings(timestamptz)', to_regprocedure('poruch_private.ingest_publication_warnings(timestamptz)') is not null)
) as checks(object_name,object_exists)
order by object_name;
