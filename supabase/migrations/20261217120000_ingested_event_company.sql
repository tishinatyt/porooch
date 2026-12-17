-- «Шукаю компанію» на подіях з афіші (Karabas тощо).
-- Людина позначає, що шукає компанію на конкретну дату події, і чи є в неї квиток:
--   have — квиток уже є, not_yet — ще ні, spare — є зайвий.
-- Список людей бачать лише ті, хто увійшов (як і профілі). Гостям — тільки кількість для карток.
-- Безпечно запускати повторно.
begin;

create table if not exists public.ingested_event_company (
  ingested_event_id uuid not null references public.ingested_events(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  ticket text not null check (ticket in ('have','not_yet','spare')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (ingested_event_id, user_id)
);
create index if not exists idx_iec_user on public.ingested_event_company(user_id);

create or replace function poruch_private.iec_touch() returns trigger
language plpgsql set search_path='' as $fn$
begin
 new.updated_at := now();
 if tg_op='UPDATE' then
  new.created_at := old.created_at;
  new.ingested_event_id := old.ingested_event_id;
  new.user_id := old.user_id;
 end if;
 return new;
end $fn$;
revoke all on function poruch_private.iec_touch() from public,anon,authenticated;
drop trigger if exists trg_iec_touch on public.ingested_event_company;
create trigger trg_iec_touch before insert or update on public.ingested_event_company
for each row execute function poruch_private.iec_touch();

alter table public.ingested_event_company enable row level security;
revoke all on public.ingested_event_company from public,anon,authenticated;
grant select,insert,update,delete on public.ingested_event_company to authenticated;
grant all on public.ingested_event_company to service_role;

-- Читати: будь-хто, хто увійшов, для опублікованих подій.
drop policy if exists iec_select on public.ingested_event_company;
create policy iec_select on public.ingested_event_company for select to authenticated
  using (auth.uid() is not null and poruch_private.ingest_chat_open(ingested_event_id,false));

-- Позначитись / змінити статус квитка: лише за себе і поки подія не завершилась.
drop policy if exists iec_insert on public.ingested_event_company;
create policy iec_insert on public.ingested_event_company for insert to authenticated
  with check (auth.uid()=user_id and poruch_private.ingest_chat_open(ingested_event_id,true));

drop policy if exists iec_update on public.ingested_event_company;
create policy iec_update on public.ingested_event_company for update to authenticated
  using (auth.uid()=user_id)
  with check (auth.uid()=user_id and poruch_private.ingest_chat_open(ingested_event_id,true));

-- Прибрати себе зі списку можна завжди.
drop policy if exists iec_delete on public.ingested_event_company;
create policy iec_delete on public.ingested_event_company for delete to authenticated
  using (auth.uid()=user_id);

-- Кількість для карток афіші (і для гостей): лише числа, без імен.
create or replace function poruch_private.ingest_company_counts(p_ids uuid[])
returns table(ingested_event_id uuid, seekers integer, spare integer)
language plpgsql stable security definer set search_path='' as $fn$
begin
 if p_ids is null or cardinality(p_ids)=0 then return; end if;
 if cardinality(p_ids)>500 then raise exception using errcode='P0001',message='too_many_ids'; end if;
 return query
  select c.ingested_event_id, count(*)::integer, (count(*) filter (where c.ticket='spare'))::integer
  from public.ingested_event_company c
  join public.ingested_events e on e.id=c.ingested_event_id and e.status='approved'
  where c.ingested_event_id = any(p_ids)
  group by c.ingested_event_id;
end $fn$;

create or replace function public.poruch_ingest_company_counts(p_ids uuid[])
returns table(ingested_event_id uuid, seekers integer, spare integer)
language sql stable security invoker set search_path='' as $fn$
 select * from poruch_private.ingest_company_counts(p_ids);
$fn$;

revoke all on function poruch_private.ingest_company_counts(uuid[]),public.poruch_ingest_company_counts(uuid[]) from public,anon,authenticated;
grant execute on function poruch_private.ingest_company_counts(uuid[]),public.poruch_ingest_company_counts(uuid[]) to anon,authenticated;

do $fn$
begin
 if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='ingested_event_company') then
  alter publication supabase_realtime add table public.ingested_event_company;
 end if;
end $fn$;

notify pgrst,'reload schema';
commit;
