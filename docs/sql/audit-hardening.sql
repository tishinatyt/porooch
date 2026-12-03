-- Аудит 03.12.2026: правила запису на сервері, захист чатів, скарги, журнал помилок сайту,
-- видалення акаунта, прибирання старого MeetNow. Безпечно запускати повторно.
begin;

-- ── 1. Правила запису на подію перевіряє база, а не лише браузер ──────────
-- Місця, вік, стать, дата й статус події. Організатора та службові виклики (без auth.uid()) не чіпаємо.
create or replace function poruch_private.guard_participant_join() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare
 e record;
 u record;
 v_joined integer;
begin
 if new.role<>'participant' or new.status not in ('joined','pending') then return new; end if;
 if tg_op='UPDATE' and old.status is not distinct from new.status then return new; end if;
 if auth.uid() is null or auth.uid()<>new.user_id then return new; end if;

 select ev.status,ev.event_datetime,ev.max_participants,ev.min_age,ev.max_age,ev.gender_filter,ev.organizer_id
 into e from public.events ev where ev.id=new.event_id for update;
 if not found then raise exception using errcode='P0002',message='event_not_found'; end if;
 if e.organizer_id=new.user_id then return new; end if;
 if e.status not in ('upcoming','active') or e.event_datetime<now()-interval '3 hours' then
  raise exception using errcode='P0001',message='event_unavailable';
 end if;

 select usr.age,usr.gender into u from public.users usr where usr.id=new.user_id;
 if u.age is not null and u.age>0 and (u.age<coalesce(e.min_age,0) or u.age>coalesce(e.max_age,200)) then
  raise exception using errcode='P0001',message='age_restricted';
 end if;
 if u.gender in ('male','female') and coalesce(e.gender_filter,'any')<>'any' and e.gender_filter<>u.gender then
  raise exception using errcode='P0001',message='gender_restricted';
 end if;

 if new.status='joined' and e.max_participants is not null then
  select count(*)::int into v_joined from public.event_participants p where p.event_id=new.event_id and p.status='joined';
  if v_joined>=e.max_participants then raise exception using errcode='P0001',message='event_full'; end if;
 end if;
 return new;
end $fn$;
revoke all on function poruch_private.guard_participant_join() from public,anon,authenticated;
drop trigger if exists trg_guard_participant_join on public.event_participants;
create trigger trg_guard_participant_join before insert or update of status on public.event_participants
for each row execute function poruch_private.guard_participant_join();

-- Після відмови повторна заявка неможлива (раніше rejected → pending скільки завгодно разів).
drop policy if exists ep_update_own on public.event_participants;
create policy ep_update_own on public.event_participants for update
 using (auth.uid()=user_id and status<>'rejected')
 with check (
  auth.uid()=user_id and role='participant' and (
   status='left' or status=(select case when e.join_mode='approval' then 'pending' else 'joined' end from public.events e where e.id=event_id)
  )
 );

-- ── 2. Хто адміністратор для сповіщень: запамʼятовується, коли адмін відкриває /admin ─
create table if not exists poruch_private.admin_users (
 user_id uuid primary key references public.users(id) on delete cascade,
 seen_at timestamptz not null default now()
);
alter table poruch_private.admin_users enable row level security;
revoke all on poruch_private.admin_users from public,anon,authenticated;

create or replace function poruch_private.admin_seen() returns boolean
language plpgsql volatile security definer set search_path='' as $fn$
begin
 if not poruch_private.is_admin() then return false; end if;
 insert into poruch_private.admin_users(user_id) select auth.uid() where exists (select 1 from public.users u where u.id=auth.uid())
 on conflict (user_id) do update set seen_at=now();
 return true;
end $fn$;
create or replace function public.poruch_admin_seen() returns boolean
language sql volatile security invoker set search_path='' as $fn$ select poruch_private.admin_seen(); $fn$;
revoke all on function poruch_private.admin_seen(),public.poruch_admin_seen() from public,anon,authenticated;
grant execute on function poruch_private.admin_seen(),public.poruch_admin_seen() to authenticated;

create or replace function poruch_private.admin_user_ids() returns setof uuid
language sql stable security definer set search_path='' as $fn$
 select a.user_id from poruch_private.admin_users a;
$fn$;
revoke all on function poruch_private.admin_user_ids() from public,anon,authenticated;

-- ── 3. Чати: ліміт частоти, видалення власних повідомлень і адміністратором ─
create or replace function poruch_private.guard_chat_rate() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare
 v_minute integer;
 v_hour integer;
begin
 if auth.uid() is null or poruch_private.is_admin() then return new; end if;
 if tg_table_name='event_chat_messages' then
  select count(*) filter (where m.created_at>now()-interval '1 minute'),count(*) into v_minute,v_hour
  from public.event_chat_messages m where m.sender_id=new.sender_id and m.created_at>now()-interval '1 hour';
 else
  select count(*) filter (where m.created_at>now()-interval '1 minute'),count(*) into v_minute,v_hour
  from public.ingested_event_chat_messages m where m.sender_id=new.sender_id and m.created_at>now()-interval '1 hour';
 end if;
 if v_minute>=6 or v_hour>=60 then raise exception using errcode='P0001',message='slow_down'; end if;
 return new;
end $fn$;
revoke all on function poruch_private.guard_chat_rate() from public,anon,authenticated;
create index if not exists idx_ecm_sender_time on public.event_chat_messages(sender_id,created_at);
create index if not exists idx_iecm_sender_time on public.ingested_event_chat_messages(sender_id,created_at);
drop trigger if exists trg_guard_chat_rate on public.event_chat_messages;
create trigger trg_guard_chat_rate before insert on public.event_chat_messages for each row execute function poruch_private.guard_chat_rate();
drop trigger if exists trg_guard_chat_rate on public.ingested_event_chat_messages;
create trigger trg_guard_chat_rate before insert on public.ingested_event_chat_messages for each row execute function poruch_private.guard_chat_rate();

grant delete on public.event_chat_messages to authenticated;
grant delete on public.ingested_event_chat_messages to authenticated;
drop policy if exists ecm_delete on public.event_chat_messages;
create policy ecm_delete on public.event_chat_messages for delete to authenticated
 using (auth.uid()=sender_id or poruch_private.is_admin());
drop policy if exists iecm_delete on public.ingested_event_chat_messages;
create policy iecm_delete on public.ingested_event_chat_messages for delete to authenticated
 using (auth.uid()=sender_id or poruch_private.is_admin());

-- ── 4. Скарги на повідомлення → адміністраторові в Telegram ─────────────
create table if not exists poruch_private.chat_reports (
 id bigserial primary key,
 kind text not null check (kind in ('event','afisha')),
 message_id uuid not null,
 reporter_id uuid not null references public.users(id) on delete cascade,
 reason text check (char_length(reason)<=300),
 created_at timestamptz not null default now(),
 unique (kind,message_id,reporter_id)
);
alter table poruch_private.chat_reports enable row level security;
revoke all on poruch_private.chat_reports from public,anon,authenticated;
revoke all on sequence poruch_private.chat_reports_id_seq from public,anon,authenticated;

create or replace function poruch_private.report_message(p_kind text,p_message uuid,p_reason text) returns void
language plpgsql security definer set search_path='' as $fn$
declare
 v_content text;
 v_sender text;
 v_title text;
 v_url text;
 v_inserted integer;
 a uuid;
begin
 if auth.uid() is null then raise exception using errcode='42501',message='not_authenticated'; end if;
 if p_kind='event' then
  select m.content,coalesce(s.name,'Учасник'),ev.title,'https://poruch.fun/event/'||ev.id||'/chat'
  into v_content,v_sender,v_title,v_url
  from public.event_chat_messages m join public.event_chats c on c.id=m.event_chat_id join public.events ev on ev.id=c.event_id
  left join public.users s on s.id=m.sender_id
  where m.id=p_message and public.is_event_participant(ev.id);
 elsif p_kind='afisha' then
  select m.content,coalesce(s.name,'Учасник'),ie.title,'https://poruch.fun/event/ingested/'||ie.id||'/chat'
  into v_content,v_sender,v_title,v_url
  from public.ingested_event_chat_messages m join public.ingested_events ie on ie.id=m.ingested_event_id
  left join public.users s on s.id=m.sender_id
  where m.id=p_message and poruch_private.ingest_chat_open(ie.id,false);
 else
  raise exception using errcode='22023',message='invalid_kind';
 end if;
 if v_content is null then raise exception using errcode='P0002',message='message_not_found'; end if;

 insert into poruch_private.chat_reports(kind,message_id,reporter_id,reason)
 values (p_kind,p_message,auth.uid(),nullif(left(btrim(coalesce(p_reason,'')),300),''))
 on conflict (kind,message_id,reporter_id) do nothing;
 get diagnostics v_inserted = row_count;
 if v_inserted=0 then return; end if;

 for a in select poruch_private.admin_user_ids() loop
  perform poruch_private.tg_enqueue(a,'report',null,
   '🚩 Скарга на повідомлення'||chr(10)||'<b>'||poruch_private.tg_html(v_title)||'</b>'||chr(10)||chr(10)
   ||'<b>'||poruch_private.tg_html(v_sender)||':</b> '||poruch_private.tg_html(left(v_content,300))
   ||case when nullif(btrim(coalesce(p_reason,'')),'') is not null then chr(10)||'Причина: '||poruch_private.tg_html(left(p_reason,200)) else '' end,
   'Відкрити чат',v_url,'report:'||p_kind||':'||p_message);
 end loop;
end $fn$;
create or replace function public.poruch_report_message(p_kind text,p_message uuid,p_reason text default null) returns void
language sql volatile security invoker set search_path='' as $fn$ select poruch_private.report_message(p_kind,p_message,p_reason); $fn$;
revoke all on function poruch_private.report_message(text,uuid,text),public.poruch_report_message(text,uuid,text) from public,anon,authenticated;
grant execute on function poruch_private.report_message(text,uuid,text),public.poruch_report_message(text,uuid,text) to authenticated;

-- ── 5. Журнал помилок сайту + підсумок адміністраторові раз на годину ──────
create table if not exists poruch_private.client_errors (
 id bigserial primary key,
 fingerprint text not null,
 day date not null default (now() at time zone 'Europe/Kiev')::date,
 message text not null,
 stack text,
 url text,
 build text,
 user_agent text,
 user_id uuid,
 hits integer not null default 1,
 first_at timestamptz not null default now(),
 last_at timestamptz not null default now(),
 unique (fingerprint,day)
);
alter table poruch_private.client_errors enable row level security;
revoke all on poruch_private.client_errors from public,anon,authenticated;
revoke all on sequence poruch_private.client_errors_id_seq from public,anon,authenticated;
alter table poruch_private.telegram_state add column if not exists error_digest_at timestamptz;

create or replace function poruch_private.log_client_error(p_message text,p_stack text,p_url text,p_build text,p_user_agent text) returns void
language plpgsql volatile security definer set search_path='' as $fn$
declare
 v_message text := left(btrim(coalesce(p_message,'')),500);
 v_stack text := left(coalesce(p_stack,''),4000);
begin
 if v_message='' then return; end if;
 -- Захист від флуду: не більше 500 нових записів за годину на весь сайт.
 if (select count(*) from poruch_private.client_errors where first_at>now()-interval '1 hour')>=500 then return; end if;
 insert into poruch_private.client_errors(fingerprint,message,stack,url,build,user_agent,user_id)
 values (md5(v_message||'|'||split_part(v_stack,chr(10),2)),v_message,nullif(v_stack,''),left(p_url,500),left(p_build,64),left(p_user_agent,300),auth.uid())
 on conflict (fingerprint,day) do update set hits=poruch_private.client_errors.hits+1,last_at=now(),url=excluded.url;
end $fn$;
create or replace function public.poruch_log_client_error(p_message text,p_stack text default null,p_url text default null,p_build text default null,p_user_agent text default null) returns void
language sql volatile security invoker set search_path='' as $fn$ select poruch_private.log_client_error(p_message,p_stack,p_url,p_build,p_user_agent); $fn$;
revoke all on function poruch_private.log_client_error(text,text,text,text,text),public.poruch_log_client_error(text,text,text,text,text) from public,anon,authenticated;
grant execute on function poruch_private.log_client_error(text,text,text,text,text),public.poruch_log_client_error(text,text,text,text,text) to anon,authenticated;

create or replace function poruch_private.tg_error_digest() returns void
language plpgsql security definer set search_path='' as $fn$
declare
 s record;
 v_since timestamptz;
 v_total integer;
 v_lines text;
 a uuid;
begin
 select * into s from poruch_private.telegram_state where id;
 if s.error_digest_at is not null and s.error_digest_at>now()-interval '1 hour' then return; end if;
 v_since := coalesce(s.error_digest_at,now()-interval '1 hour');
 update poruch_private.telegram_state set error_digest_at=now() where id;
 select coalesce(sum(hits),0)::int into v_total from poruch_private.client_errors where last_at>v_since;
 if v_total=0 then return; end if;
 select string_agg('• '||poruch_private.tg_html(left(message,120))||' ×'||hits,chr(10) order by hits desc)
 into v_lines from (select message,hits from poruch_private.client_errors where last_at>v_since order by hits desc limit 5) t;
 for a in select poruch_private.admin_user_ids() loop
  perform poruch_private.tg_enqueue(a,'errors',null,
   '⚠️ Помилки на poruch.fun за останню годину: '||v_total||chr(10)||chr(10)||v_lines,
   null,null,'errors:'||a||':'||to_char(now(),'YYYYMMDDHH24'));
 end loop;
end $fn$;
revoke all on function poruch_private.tg_error_digest() from public,anon,authenticated;

create or replace function poruch_private.telegram_tick() returns void
language plpgsql security definer set search_path='' as $fn$
begin
 begin perform poruch_private.tg_poll(); exception when others then raise warning 'tg_poll failed: %',sqlerrm; end;
 begin perform poruch_private.tg_enqueue_reminders(); exception when others then raise warning 'tg reminders failed: %',sqlerrm; end;
 begin perform poruch_private.tg_error_digest(); exception when others then raise warning 'tg error digest failed: %',sqlerrm; end;
 begin perform poruch_private.tg_deliver(); exception when others then raise warning 'tg_deliver failed: %',sqlerrm; end;
 begin delete from poruch_private.client_errors where last_at<now()-interval '30 days'; exception when others then null; end;
end $fn$;
revoke all on function poruch_private.telegram_tick() from public,anon,authenticated;

-- ── 6. Видалення акаунта самим користувачем ─────────────────────────────
-- Профіль, його події, участь і повідомлення зникають каскадом; учасники його
-- майбутніх подій отримають сповіщення про скасування (тригер на events).
create or replace function poruch_private.delete_my_account() returns void
language plpgsql volatile security definer set search_path='' as $fn$
declare
 v_uid uuid := auth.uid();
begin
 if v_uid is null then raise exception using errcode='42501',message='not_authenticated'; end if;
 delete from public.users where id=v_uid;
 delete from auth.users where id=v_uid;
end $fn$;
create or replace function public.poruch_delete_my_account() returns void
language sql volatile security invoker set search_path='' as $fn$ select poruch_private.delete_my_account(); $fn$;
revoke all on function poruch_private.delete_my_account(),public.poruch_delete_my_account() from public,anon,authenticated;
grant execute on function poruch_private.delete_my_account(),public.poruch_delete_my_account() to authenticated;

-- ── 7. Прибирання ─────────────────────────────────────────────────────
-- Старі функції й таблиці MeetNow є не в кожній базі, тому лише ті, що справді існують.
do $do$
declare r record;
begin
 for r in select p.oid::regprocedure as fn, p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname in ('check_and_create_match','add_organizer_as_participant','create_event_chat','event_chat_event_id')
 loop
  execute format('alter function %s set search_path=public,pg_temp', r.fn);
  -- Тригер мэтчів MeetNow: сайт його не викликає.
  if r.proname='check_and_create_match' then
   execute format('revoke all on function %s from public,anon,authenticated', r.fn);
  end if;
 end loop;
 -- Таблиці MeetNow сайт не використовує: закриваємо доступ через API (самі дані лишаються).
 for r in select c.oid::regclass as tbl from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind in ('r','p','v') and c.relname in ('activities','interests','matches','messages','ad_cards')
 loop
  execute format('revoke all on table %s from anon,authenticated', r.tbl);
 end loop;
end $do$;

-- Аватарки: у списку файлів кожен бачить лише свою папку. Публічні посилання на фото працюють як і раніше.
drop policy if exists "avatars_public_read" on storage.objects;
drop policy if exists avatars_owner_read on storage.objects;
create policy avatars_owner_read on storage.objects for select to authenticated
 using (bucket_id='avatars' and auth.uid()::text=(string_to_array(name,'/'))[1]);

notify pgrst,'reload schema';
commit;
