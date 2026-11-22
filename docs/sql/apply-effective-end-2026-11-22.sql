-- Apply after docs/sql/apply-2026-11-22.sql and the existing ingest schema.
-- Effective end: explicit ends_at, otherwise 23:59:59 on the starts_at Kyiv date.
begin;

create or replace function public.event_effective_end(p_starts_at timestamptz,p_ends_at timestamptz)
returns timestamptz
language sql stable set search_path='' as $fn$
 select case
  when p_ends_at is not null then p_ends_at
  when p_starts_at is null then null
  else (((p_starts_at at time zone 'Europe/Kyiv')::date + time '23:59:59') at time zone 'Europe/Kyiv')
 end;
$fn$;

create or replace function poruch_private.moderation_reason(p_item jsonb,p_now timestamptz) returns text
language sql stable set search_path='' as $fn$
 select case
  when public.event_effective_end((p_item->>'starts_at')::timestamptz,(p_item->>'ends_at')::timestamptz) is null
    or public.event_effective_end((p_item->>'starts_at')::timestamptz,(p_item->>'ends_at')::timestamptz)<=p_now then 'date'
  when char_length(btrim(coalesce(p_item->>'title','')))<3 then 'title'
  when poruch_private.moderation_venue(p_item)='' then 'venue'
  when p_item->>'event_status' in ('EventCancelled','EventPostponed') then 'event_status' else null end;
$fn$;

-- Legacy moderation RPC: keep its approval decision on the same effective-end rule.
create or replace function poruch_private.ingest_moderate(p_ids uuid[],p_status text,p_versions jsonb) returns integer
language plpgsql security definer set search_path='' as $fn$
declare item public.ingested_events; v_id uuid; n integer:=0;
begin
 if not poruch_private.is_admin() then raise exception using errcode='42501',message='admin_required'; end if;
 if p_status is null or p_ids is null or p_versions is null or p_status not in ('approved','rejected') or cardinality(p_ids) not between 1 and 100 then raise exception 'invalid_moderation'; end if;
 perform pg_catalog.pg_advisory_xact_lock(1760916000);
 foreach v_id in array p_ids loop
  select * into item from public.ingested_events where id=v_id for update;
  if item.id is null or item.status<>'pending' or item.fingerprint is distinct from (p_versions->>item.id::text) then raise exception 'event_changed'; end if;
  if p_status='approved' and (public.event_effective_end(item.starts_at,item.ends_at)<=now() or item.event_status in ('EventCancelled','EventPostponed')) then raise exception 'event_unpublishable'; end if;
  update public.ingested_events set status=p_status,reviewed_at=now(),reviewed_by=auth.uid(),updated_at=now() where id=item.id;
  n:=n+1;
 end loop;
 return n;
end $fn$;

create or replace function poruch_private.ingest_apply_effective_end() returns trigger
language plpgsql security definer set search_path='' as $fn$
begin
 -- The legacy upsert/earlier expire may have used starts_at as the fallback end.
 -- Re-evaluate only those expired rows; retain any provable prior approval.
 if new.status='expired' and public.event_effective_end(new.starts_at,new.ends_at)>clock_timestamp()
    and (TG_OP='INSERT' or old.status in ('expired','approved')) then
  if TG_OP='UPDATE' and (old.status='approved' or old.ever_approved_at is not null) then new.status:='approved';
  else new.status:='pending'; end if;
 end if;
 return new;
end $fn$;
drop trigger if exists poruch_ingest_effective_end on public.ingested_events;
create trigger poruch_ingest_effective_end before insert or update on public.ingested_events
for each row execute function poruch_private.ingest_apply_effective_end();
revoke all on function poruch_private.ingest_apply_effective_end() from public,anon,authenticated,service_role;

create or replace function poruch_private.ingest_expire() returns void
language plpgsql security definer set search_path='' as $fn$
declare v_source record;v_service boolean:=coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'role','')='service_role';
begin
 perform pg_catalog.pg_advisory_xact_lock(1760916000);
 for v_source in
  select e.source_id,count(*) as total,
    count(*) filter(where public.event_effective_end(e.starts_at,e.ends_at)<=now()) as affected
  from public.ingested_events e where e.status in ('pending','approved') group by e.source_id
 loop
  if v_service and v_source.affected::bigint*5>v_source.total then
   insert into poruch_private.ingest_publication_runs(source_id,run_token,mode,total,affected,blocked)
   values(v_source.source_id,gen_random_uuid(),'expire',v_source.total,v_source.affected,true);
   update public.event_sources set last_result='warning_publication_guard_expire' where id=v_source.source_id;
  else
   perform set_config('poruch.expiring','true',true);
   update public.ingested_events as e set status='expired',updated_at=now()
   where e.source_id=v_source.source_id and e.status in ('pending','approved')
    and public.event_effective_end(e.starts_at,e.ends_at)<=now();
   perform set_config('poruch.expiring','',true);
  end if;
 end loop;
end $fn$;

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

create or replace function poruch_private.ingest_cities() returns jsonb
language sql stable security definer set search_path='' as $fn$
 with known(name,latitude,longitude) as (values
  ('Вінниця',49.2331,28.4682),('Дніпро',48.4647,35.0462),('Донецьк',48.0159,37.8029),('Житомир',50.2547,28.6587),
  ('Запоріжжя',47.8388,35.1396),('Івано-Франківськ',48.9226,24.7111),('Київ',50.4501,30.5234),('Кропивницький',48.5079,32.2623),
  ('Луганськ',48.574,39.3078),('Луцьк',50.7472,25.3254),('Львів',49.8397,24.0297),('Миколаїв',46.975,31.9946),
  ('Одеса',46.4825,30.7233),('Полтава',49.5883,34.5514),('Рівне',50.6199,26.2514),('Суми',50.9077,34.7981),
  ('Тернопіль',49.5535,25.5948),('Ужгород',48.6208,22.2879),('Харків',49.9935,36.2304),('Херсон',46.6354,32.6169),
  ('Хмельницький',49.423,26.9871),('Черкаси',49.4444,32.0598),('Чернівці',48.2915,25.9403),('Чернігів',51.493,31.2945)
 ), active as (
  select e.city,avg(e.latitude) filter(where e.longitude is not null) as latitude,avg(e.longitude) filter(where e.latitude is not null) as longitude
  from public.ingested_events e join public.event_sources s on s.id=e.source_id
  where s.enabled and e.status='approved' and public.event_effective_end(e.starts_at,e.ends_at)>now()
  group by e.city
 )
 select coalesce(jsonb_agg(jsonb_build_object('name',a.city,'latitude',coalesce(k.latitude,a.latitude),'longitude',coalesce(k.longitude,a.longitude)) order by a.city),'[]'::jsonb)
 from active a left join known k on lower(k.name)=lower(a.city);
$fn$;

notify pgrst,'reload schema';
commit;

-- Verification and an event starting at 19:00 today in Kyiv.
with sample as (
 select (((now() at time zone 'Europe/Kyiv')::date+time '19:00') at time zone 'Europe/Kyiv') as starts_at,
        null::timestamptz as ends_at,now() as checked_at
)
select to_regprocedure('public.event_effective_end(timestamp with time zone,timestamp with time zone)') is not null as function_exists,
       starts_at,public.event_effective_end(starts_at,ends_at) as effective_end,
       public.event_effective_end(starts_at,ends_at) at time zone 'Europe/Kyiv' as effective_end_kyiv,
       public.event_effective_end(starts_at,ends_at)>checked_at as visible_now_until_effective_end,
       (public.event_effective_end(starts_at,ends_at) at time zone 'Europe/Kyiv')::time=time '23:59:59' as ends_at_kyiv_day_end
from sample;
