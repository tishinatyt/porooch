-- Афіша з джерел (Karabas тощо): окрема сторінка події та загальний чат.
-- 1) poruch_ingest_event(id) — одна опублікована подія для сторінки /event/ingested/:id (прямі посилання).
-- 2) ingested_event_chat_messages — чат події з афіші: читати й писати може будь-який користувач,
--    що увійшов, лише для опублікованих (approved) подій; писати — поки подія не завершилась.
begin;

create or replace function poruch_private.ingest_event(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
begin
 if p_id is null then raise exception 'invalid_event_id'; end if;
 return (select to_jsonb(v) from (
  select e.id,e.title,e.starts_at,e.ends_at,e.place,e.address,e.latitude,e.longitude,e.city,e.category,e.price_from,e.currency,e.source_url,e.event_status,
   case when coalesce((to_jsonb(s)->>'use_source_images')::boolean,false) then e.cover_url else null end as cover_url,e.description,
   s.name as source_name,s.partner_params,coalesce((to_jsonb(s)->>'use_source_images')::boolean,false) as use_source_images
  from public.ingested_events e join public.event_sources s on s.id=e.source_id
  where e.id=p_id and e.status='approved'
 ) v);
end $fn$;

create or replace function public.poruch_ingest_event(p_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $fn$ select poruch_private.ingest_event(p_id); $fn$;

revoke all on function poruch_private.ingest_event(uuid),public.poruch_ingest_event(uuid) from public,anon,authenticated;
grant execute on function poruch_private.ingest_event(uuid),public.poruch_ingest_event(uuid) to anon,authenticated;

create or replace function poruch_private.ingest_chat_open(p_id uuid, p_for_write boolean) returns boolean
language sql stable security definer set search_path='' as $fn$
 select exists(
  select 1 from public.ingested_events e
  where e.id=p_id and e.status='approved'
   and (not p_for_write or public.event_effective_end(e.starts_at,e.ends_at)>now())
 );
$fn$;
revoke all on function poruch_private.ingest_chat_open(uuid,boolean) from public,anon,authenticated;
grant execute on function poruch_private.ingest_chat_open(uuid,boolean) to authenticated;

create table if not exists public.ingested_event_chat_messages (
  id uuid primary key default gen_random_uuid(),
  ingested_event_id uuid not null references public.ingested_events(id) on delete cascade,
  sender_id uuid not null references public.users(id) on delete cascade,
  content text not null check (char_length(btrim(content)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists idx_iecm_event on public.ingested_event_chat_messages(ingested_event_id, created_at);
create index if not exists idx_iecm_sender on public.ingested_event_chat_messages(sender_id);

alter table public.ingested_event_chat_messages enable row level security;
revoke all on public.ingested_event_chat_messages from public,anon,authenticated;
grant select,insert on public.ingested_event_chat_messages to authenticated;
grant all on public.ingested_event_chat_messages to service_role;

drop policy if exists iecm_select on public.ingested_event_chat_messages;
create policy iecm_select on public.ingested_event_chat_messages for select to authenticated
  using (auth.uid() is not null and poruch_private.ingest_chat_open(ingested_event_id,false));

drop policy if exists iecm_insert on public.ingested_event_chat_messages;
create policy iecm_insert on public.ingested_event_chat_messages for insert to authenticated
  with check (auth.uid() = sender_id and poruch_private.ingest_chat_open(ingested_event_id,true));

do $fn$
begin
 if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='ingested_event_chat_messages') then
  alter publication supabase_realtime add table public.ingested_event_chat_messages;
 end if;
end $fn$;

notify pgrst,'reload schema';
commit;
