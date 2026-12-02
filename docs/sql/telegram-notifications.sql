-- Сповіщення учасникам у Telegram.
-- Бот надсилає: нагадування за добу і за 2 години; організатору — нові заявки, нових учасників і тих, хто передумав;
-- учаснику — рішення по заявці; усім учасникам — зміну часу/місця, скасування, нові повідомлення в чаті події.
-- Усе працює всередині Supabase: pg_cron кожні 20 секунд викликає poruch_private.telegram_tick(),
-- pg_net робить запити до Telegram Bot API. Токен бота лежить у Vault під іменем poruch_telegram_bot_token (або poruch_bot_token).
-- Підключення: профіль → «Підключити Telegram» → t.me/<бот>?start=<одноразовий код> → бот звʼязує чат із профілем.
-- Збої сповіщень ніколи не ламають основну дію (запис на подію, чат, редагування): тригери ловлять помилки.
begin;

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

create table if not exists poruch_private.telegram_links (
  user_id uuid primary key references public.users(id) on delete cascade,
  chat_id bigint not null unique,
  username text,
  first_name text,
  enabled boolean not null default true,
  linked_at timestamptz not null default now()
);

create table if not exists poruch_private.telegram_link_codes (
  code text primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  expires_at timestamptz not null
);
create index if not exists idx_tg_codes_user on poruch_private.telegram_link_codes(user_id);

create table if not exists poruch_private.telegram_state (
  id boolean primary key default true check (id),
  last_update_id bigint not null default 0,
  request_id bigint,
  requested_at timestamptz
);
-- Імʼя бота (@…) база дізнається сама через getMe — нікуди вписувати його вручну не треба.
alter table poruch_private.telegram_state add column if not exists bot_username text;
alter table poruch_private.telegram_state add column if not exists me_request_id bigint;
alter table poruch_private.telegram_state add column if not exists me_requested_at timestamptz;
insert into poruch_private.telegram_state(id) values (true) on conflict (id) do nothing;

create table if not exists poruch_private.notification_queue (
  id bigserial primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  kind text not null,
  event_id uuid,
  event_chat_id uuid,
  body text not null,
  button_text text,
  button_url text,
  dedupe_key text unique,
  status text not null default 'queued' check (status in ('queued','sent','delivered','failed','skipped')),
  attempts integer not null default 0,
  send_after timestamptz not null default now(),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  request_id bigint,
  error text
);
create index if not exists idx_nq_queued on poruch_private.notification_queue(send_after) where status='queued';
create index if not exists idx_nq_sent on poruch_private.notification_queue(id) where status='sent';
create index if not exists idx_nq_chat on poruch_private.notification_queue(user_id,event_chat_id,created_at) where kind='chat';
create index if not exists idx_nq_created on poruch_private.notification_queue(created_at);

alter table poruch_private.telegram_links enable row level security;
alter table poruch_private.telegram_link_codes enable row level security;
alter table poruch_private.telegram_state enable row level security;
alter table poruch_private.notification_queue enable row level security;
revoke all on poruch_private.telegram_links,poruch_private.telegram_link_codes,poruch_private.telegram_state,poruch_private.notification_queue from public,anon,authenticated;
revoke all on sequence poruch_private.notification_queue_id_seq from public,anon,authenticated;

-- ── helpers ─────────────────────────────────────────────────────────────

-- Токен бота з Vault: імʼя poruch_telegram_bot_token (або poruch_bot_token); пробіли й переноси ігноруються.
create or replace function poruch_private.telegram_token() returns text
language sql stable security definer set search_path='' as $fn$
 select nullif(regexp_replace(s.decrypted_secret,'\s','','g'),'') from vault.decrypted_secrets s
 where s.name in ('poruch_telegram_bot_token','poruch_bot_token')
 order by (s.name='poruch_telegram_bot_token') desc,s.created_at desc limit 1;
$fn$;

create or replace function poruch_private.tg_html(p text) returns text
language sql immutable set search_path='' as $fn$
 select replace(replace(replace(coalesce(p,''),'&','&amp;'),'<','&lt;'),'>','&gt;');
$fn$;

-- «пт, 05.12 о 19:00» за київським часом.
create or replace function poruch_private.tg_when(p timestamptz) returns text
language sql stable set search_path='' as $fn$
 select (array['нд','пн','вт','ср','чт','пт','сб'])[extract(dow from p at time zone 'Europe/Kiev')::int+1]
  || ', ' || to_char(p at time zone 'Europe/Kiev','DD.MM') || ' о ' || to_char(p at time zone 'Europe/Kiev','HH24:MI');
$fn$;

create or replace function poruch_private.tg_send(p_chat bigint,p_text text,p_button_text text default null,p_button_url text default null) returns bigint
language plpgsql security definer set search_path='' as $fn$
declare
 v_token text := poruch_private.telegram_token();
 v_body jsonb;
begin
 if v_token is null or p_chat is null then return null; end if;
 v_body := jsonb_build_object('chat_id',p_chat,'text',left(p_text,4000),'parse_mode','HTML','disable_web_page_preview',true);
 if p_button_url is not null then
  v_body := v_body || jsonb_build_object('reply_markup',jsonb_build_object('inline_keyboard',
   jsonb_build_array(jsonb_build_array(jsonb_build_object('text',coalesce(p_button_text,'Відкрити'),'url',p_button_url)))));
 end if;
 return net.http_post(url := 'https://api.telegram.org/bot'||v_token||'/sendMessage', body := v_body, timeout_milliseconds := 10000);
end $fn$;

-- Ставить сповіщення в чергу лише тим, хто підключив Telegram і не вимкнув сповіщення.
create or replace function poruch_private.tg_enqueue(p_user uuid,p_kind text,p_event uuid,p_body text,p_button_text text,p_button_url text,p_dedupe text,p_send_after timestamptz default now(),p_chat uuid default null) returns void
language plpgsql security definer set search_path='' as $fn$
begin
 if p_user is null or not exists (select 1 from poruch_private.telegram_links l where l.user_id=p_user and l.enabled) then return; end if;
 insert into poruch_private.notification_queue(user_id,kind,event_id,event_chat_id,body,button_text,button_url,dedupe_key,send_after)
 values (p_user,p_kind,p_event,p_chat,p_body,p_button_text,p_button_url,p_dedupe,coalesce(p_send_after,now()))
 on conflict (dedupe_key) do nothing;
end $fn$;

-- ── triggers ────────────────────────────────────────────────────────────

create or replace function poruch_private.tg_on_participant() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare
 e record;
 v_name text;
 v_title text;
 v_url text;
 v_hour text := to_char(now(),'YYYYMMDDHH24');
begin
 if new.role<>'participant' then return null; end if;
 if tg_op='UPDATE' and old.status is not distinct from new.status then return null; end if;
 select ev.id,ev.title,ev.organizer_id,ev.event_datetime into e from public.events ev where ev.id=new.event_id;
 if not found or e.event_datetime<now() then return null; end if;
 select coalesce(nullif(btrim(u.name),''),'Учасник') into v_name from public.users u where u.id=new.user_id;
 v_title := '<b>'||poruch_private.tg_html(e.title)||'</b>';
 v_url := 'https://poruch.fun/event/'||e.id;
 if new.status='joined' then
  if tg_op='UPDATE' and old.status='pending' then
   perform poruch_private.tg_enqueue(new.user_id,'approved',e.id,
    '✅ Вашу заявку схвалено!'||chr(10)||v_title||chr(10)||'🕒 '||poruch_private.tg_when(e.event_datetime),
    'Відкрити подію',v_url,'approved:'||e.id||':'||new.user_id);
  end if;
  perform poruch_private.tg_enqueue(e.organizer_id,'joined',e.id,
   '🙌 <b>'||poruch_private.tg_html(v_name)||'</b> йде на вашу подію'||chr(10)||v_title,
   'Відкрити подію',v_url,'joined:'||e.id||':'||new.user_id||':'||v_hour);
 elsif new.status='pending' then
  perform poruch_private.tg_enqueue(e.organizer_id,'request',e.id,
   '📩 Нова заявка від <b>'||poruch_private.tg_html(v_name)||'</b>'||chr(10)||'на подію '||v_title||chr(10)||'Підтвердіть або відхиліть її на сторінці події.',
   'Переглянути заявку',v_url,'request:'||e.id||':'||new.user_id||':'||v_hour);
 elsif new.status='rejected' and tg_op='UPDATE' and old.status='pending' then
  perform poruch_private.tg_enqueue(new.user_id,'rejected',e.id,
   'Організатор не підтвердив вашу заявку на '||v_title||'.'||chr(10)||'Подивіться інші події поруч 👀',
   'Інші події','https://poruch.fun/','rejected:'||e.id||':'||new.user_id);
 elsif new.status='left' and tg_op='UPDATE' and old.status='joined' then
  perform poruch_private.tg_enqueue(e.organizer_id,'left',e.id,
   '<b>'||poruch_private.tg_html(v_name)||'</b> більше не йде на '||v_title,
   'Відкрити подію',v_url,'left:'||e.id||':'||new.user_id||':'||v_hour);
 end if;
 return null;
exception when others then
 raise warning 'telegram notify (participant) failed: %',sqlerrm;
 return null;
end $fn$;

drop trigger if exists trg_tg_participant on public.event_participants;
create trigger trg_tg_participant after insert or update of status on public.event_participants
for each row execute function poruch_private.tg_on_participant();

create or replace function poruch_private.tg_on_event_update() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare
 r record;
 v_url text := 'https://poruch.fun/event/'||new.id;
 v_title text := '<b>'||poruch_private.tg_html(new.title)||'</b>';
 v_text text;
 v_key text;
begin
 if new.status='cancelled' and old.status is distinct from 'cancelled' then
  if new.event_datetime<now() then return null; end if;
  v_text := '❌ Подію скасовано'||chr(10)||v_title||chr(10)||'🕒 '||poruch_private.tg_when(new.event_datetime);
  for r in select p.user_id from public.event_participants p where p.event_id=new.id and p.status='joined' and p.role='participant' loop
   perform poruch_private.tg_enqueue(r.user_id,'cancelled',new.id,v_text,'Інші події','https://poruch.fun/','cancelled:'||new.id||':'||r.user_id);
  end loop;
 elsif new.status<>'cancelled' and new.event_datetime>now()
   and (new.event_datetime is distinct from old.event_datetime or new.address_text is distinct from old.address_text) then
  v_text := '✏️ Організатор змінив подію'||chr(10)||v_title||chr(10)
   ||'🕒 '||case when new.event_datetime is distinct from old.event_datetime then '<b>Новий час:</b> ' else '' end||poruch_private.tg_when(new.event_datetime)
   ||case when btrim(coalesce(new.address_text,''))<>'' then chr(10)||'📍 '||case when new.address_text is distinct from old.address_text then '<b>Нове місце:</b> ' else '' end||poruch_private.tg_html(new.address_text) else '' end;
  v_key := 'changed:'||new.id||':'||extract(epoch from new.event_datetime)::bigint||':'||md5(coalesce(new.address_text,''));
  for r in select p.user_id from public.event_participants p where p.event_id=new.id and p.status='joined' and p.role='participant' loop
   perform poruch_private.tg_enqueue(r.user_id,'changed',new.id,v_text,'Відкрити подію',v_url,v_key||':'||r.user_id);
  end loop;
 end if;
 return null;
exception when others then
 raise warning 'telegram notify (event update) failed: %',sqlerrm;
 return null;
end $fn$;

drop trigger if exists trg_tg_event_update on public.events;
create trigger trg_tg_event_update after update of status,event_datetime,address_text on public.events
for each row execute function poruch_private.tg_on_event_update();

-- Організатор видаляє подію — для учасників це скасування.
create or replace function poruch_private.tg_on_event_delete() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare
 r record;
 v_text text;
begin
 if old.event_datetime>now() and old.status<>'cancelled' then
  v_text := '❌ Організатор скасував подію'||chr(10)||'<b>'||poruch_private.tg_html(old.title)||'</b>'||chr(10)||'🕒 '||poruch_private.tg_when(old.event_datetime);
  for r in select p.user_id from public.event_participants p where p.event_id=old.id and p.status='joined' and p.role='participant' loop
   perform poruch_private.tg_enqueue(r.user_id,'cancelled',old.id,v_text,'Інші події','https://poruch.fun/','cancelled:'||old.id||':'||r.user_id);
  end loop;
 end if;
 return old;
exception when others then
 raise warning 'telegram notify (event delete) failed: %',sqlerrm;
 return old;
end $fn$;

drop trigger if exists trg_tg_event_delete on public.events;
create trigger trg_tg_event_delete before delete on public.events
for each row execute function poruch_private.tg_on_event_delete();

-- Чат події: не частіше одного сповіщення на 15 хвилин для людини й чату;
-- надсилаємо через хвилину і пропускаємо, якщо людина вже прочитала чат у застосунку.
create or replace function poruch_private.tg_on_chat_message() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare
 e record;
 r record;
 v_name text;
 v_text text;
begin
 select ev.id,ev.title,ev.organizer_id,ev.event_datetime into e
 from public.event_chats c join public.events ev on ev.id=c.event_id where c.id=new.event_chat_id;
 if not found then return null; end if;
 select coalesce(nullif(btrim(u.name),''),'Учасник') into v_name from public.users u where u.id=new.sender_id;
 v_text := '💬 Нове повідомлення в чаті'||chr(10)||'<b>'||poruch_private.tg_html(e.title)||'</b>'||chr(10)||chr(10)
  ||'<b>'||poruch_private.tg_html(v_name)||':</b> '||poruch_private.tg_html(left(new.content,200))||case when length(new.content)>200 then '…' else '' end;
 for r in
  select m.uid from (
   select e.organizer_id as uid
   union select p.user_id from public.event_participants p where p.event_id=e.id and p.status='joined'
  ) m
  join poruch_private.telegram_links l on l.user_id=m.uid and l.enabled
  where m.uid<>new.sender_id
 loop
  if exists (select 1 from poruch_private.notification_queue q
    where q.user_id=r.uid and q.kind='chat' and q.event_chat_id=new.event_chat_id and q.created_at>now()-interval '15 minutes') then
   continue;
  end if;
  perform poruch_private.tg_enqueue(r.uid,'chat',e.id,v_text,'Відкрити чат','https://poruch.fun/event/'||e.id||'/chat',null,now()+interval '1 minute',new.event_chat_id);
 end loop;
 return null;
exception when others then
 raise warning 'telegram notify (chat) failed: %',sqlerrm;
 return null;
end $fn$;

drop trigger if exists trg_tg_chat_message on public.event_chat_messages;
create trigger trg_tg_chat_message after insert on public.event_chat_messages
for each row execute function poruch_private.tg_on_chat_message();

-- ── scheduled work ──────────────────────────────────────────────────────

-- Нагадування: за добу (вікно 20–24 год до початку) і за 2 години (вікно 30 хв – 2 год).
-- Хто записався пізніше за вікно або щойно, нагадування не отримує — ключ dedupe не дає дублів.
create or replace function poruch_private.tg_enqueue_reminders() returns void
language plpgsql security definer set search_path='' as $fn$
declare
 r record;
 v_text text;
begin
 for r in
  select ev.id,ev.title,ev.event_datetime,ev.address_text,p.user_id,p.role,
   case when ev.event_datetime<=now()+interval '2 hours' then '2h' else '24h' end as kind,
   (select count(*) from public.event_participants c where c.event_id=ev.id and c.status='joined' and c.role='participant') as joined
  from public.events ev
  join public.event_participants p on p.event_id=ev.id and p.status='joined'
  join poruch_private.telegram_links l on l.user_id=p.user_id and l.enabled
  where ev.status in ('upcoming','active')
   and ((ev.event_datetime>now()+interval '20 hours' and ev.event_datetime<=now()+interval '24 hours' and p.joined_at<now()-interval '1 hour')
     or (ev.event_datetime>now()+interval '30 minutes' and ev.event_datetime<=now()+interval '2 hours' and p.joined_at<now()-interval '30 minutes'))
   and not exists (select 1 from poruch_private.notification_queue q
    where q.dedupe_key=(case when ev.event_datetime<=now()+interval '2 hours' then 'remind2:' else 'remind24:' end)||ev.id||':'||p.user_id||':'||extract(epoch from ev.event_datetime)::bigint)
  limit 500
 loop
  v_text := case when r.kind='2h' then '⏰ Скоро початок' else '📅 Нагадуємо про подію' end
   ||case when r.role='organizer' then ' — ви організатор' else '' end||chr(10)
   ||'<b>'||poruch_private.tg_html(r.title)||'</b>'||chr(10)
   ||'🕒 '||poruch_private.tg_when(r.event_datetime)
   ||case when btrim(coalesce(r.address_text,''))<>'' then chr(10)||'📍 '||poruch_private.tg_html(r.address_text) else '' end
   ||case when r.role='organizer' then chr(10)||'👥 Учасників: '||r.joined else '' end;
  perform poruch_private.tg_enqueue(r.user_id,'remind'||r.kind,r.id,v_text,'Відкрити подію','https://poruch.fun/event/'||r.id,
   (case when r.kind='2h' then 'remind2:' else 'remind24:' end)||r.id||':'||r.user_id||':'||extract(epoch from r.event_datetime)::bigint);
 end loop;
end $fn$;

-- Відповіді бота на /start, /stop та інші повідомлення.
create or replace function poruch_private.tg_handle_update(u jsonb) returns void
language plpgsql security definer set search_path='' as $fn$
declare
 m jsonb := u->'message';
 v_chat bigint;
 v_text text;
 v_code text;
 v_user uuid;
 v_name text;
begin
 if m is null or coalesce(m->'chat'->>'type','')<>'private' then return; end if;
 v_chat := (m->'chat'->>'id')::bigint;
 v_text := btrim(coalesce(m->>'text',''));
 if v_text ~* '^/start(@[a-z0-9_]+)?\s+[a-z0-9_-]{16,64}$' then
  v_code := substring(v_text from '([A-Za-z0-9_-]{16,64})$');
  delete from poruch_private.telegram_link_codes c where c.code=v_code and c.expires_at>now() returning c.user_id into v_user;
  if v_user is null then
   perform poruch_private.tg_send(v_chat,'Посилання застаріло. Відкрийте профіль на poruch.fun і натисніть «Підключити Telegram» ще раз.','Відкрити профіль','https://poruch.fun/profile');
   return;
  end if;
  delete from poruch_private.telegram_links l where l.chat_id=v_chat and l.user_id<>v_user;
  insert into poruch_private.telegram_links(user_id,chat_id,username,first_name,enabled,linked_at)
  values (v_user,v_chat,m->'from'->>'username',m->'from'->>'first_name',true,now())
  on conflict (user_id) do update set chat_id=excluded.chat_id,username=excluded.username,first_name=excluded.first_name,enabled=true,linked_at=now();
  select u2.name into v_name from public.users u2 where u2.id=v_user;
  perform poruch_private.tg_send(v_chat,
   '✅ Готово'||coalesce(', '||poruch_private.tg_html(nullif(btrim(v_name),'')),'')||'! Сповіщення Поруч підключено.'||chr(10)||chr(10)
   ||'Нагадаємо про події за добу і за 2 години, повідомимо про заявки, зміни, скасування та нові повідомлення в чатах.'||chr(10)||chr(10)
   ||'Вимкнути: /stop','Відкрити Поруч','https://poruch.fun/');
 elsif v_text ~* '^/stop' then
  update poruch_private.telegram_links set enabled=false where chat_id=v_chat;
  perform poruch_private.tg_send(v_chat,'🔕 Сповіщення вимкнено. Увімкнути знову: /start або в профілі на poruch.fun.','Відкрити профіль','https://poruch.fun/profile');
 elsif v_text ~* '^/start' and exists (select 1 from poruch_private.telegram_links l where l.chat_id=v_chat) then
  update poruch_private.telegram_links set enabled=true where chat_id=v_chat;
  perform poruch_private.tg_send(v_chat,'🔔 Сповіщення Поруч увімкнено.'||chr(10)||'Вимкнути: /stop','Відкрити Поруч','https://poruch.fun/');
 elsif exists (select 1 from poruch_private.telegram_links l where l.chat_id=v_chat) then
  perform poruch_private.tg_send(v_chat,'Я надсилаю сповіщення Поруч. Відповісти учасникам можна в чаті події на сайті.'||chr(10)||'Вимкнути: /stop','Відкрити Поруч','https://poruch.fun/');
 else
  perform poruch_private.tg_send(v_chat,'👋 Це бот сповіщень Поруч.'||chr(10)||'Щоб підключити, відкрийте профіль на poruch.fun і натисніть «Підключити Telegram».','Відкрити профіль','https://poruch.fun/profile');
 end if;
end $fn$;

-- Забирає нові повідомлення боту. pg_net відповідає асинхронно, тож кожен виклик
-- спершу обробляє відповідь попереднього запиту, а тоді робить новий. Так само один раз дізнається імʼя бота (getMe).
create or replace function poruch_private.tg_poll() returns void
language plpgsql security definer set search_path='' as $fn$
declare
 v_token text := poruch_private.telegram_token();
 s record;
 v_resp record;
 v_max bigint;
 u jsonb;
 v_req bigint;
begin
 if v_token is null then return; end if;
 select * into s from poruch_private.telegram_state where id for update;
 if s.bot_username is null then
  if s.me_request_id is null then
   update poruch_private.telegram_state set me_request_id=net.http_get(url := 'https://api.telegram.org/bot'||v_token||'/getMe',timeout_milliseconds := 10000),me_requested_at=now() where id;
  else
   select r.status_code,r.content into v_resp from net._http_response r where r.id=s.me_request_id;
   if found then
    begin
     update poruch_private.telegram_state set me_request_id=null,
      bot_username=case when v_resp.status_code=200 then nullif(v_resp.content::jsonb->'result'->>'username','') end where id;
    exception when others then
     update poruch_private.telegram_state set me_request_id=null where id;
    end;
   elsif s.me_requested_at<now()-interval '2 minutes' then
    update poruch_private.telegram_state set me_request_id=null where id;
   end if;
  end if;
 end if;
 v_max := s.last_update_id;
 if s.request_id is not null then
  select r.status_code,r.content into v_resp from net._http_response r where r.id=s.request_id;
  if not found and s.requested_at>now()-interval '2 minutes' then return; end if;
  if found and v_resp.status_code=200 then
   begin
    for u in select value from jsonb_array_elements(coalesce(v_resp.content::jsonb->'result','[]'::jsonb)) loop
     if (u->>'update_id')::bigint>v_max then
      v_max := (u->>'update_id')::bigint;
      begin
       perform poruch_private.tg_handle_update(u);
      exception when others then
       raise warning 'telegram update % failed: %',v_max,sqlerrm;
      end;
     end if;
    end loop;
   exception when others then
    raise warning 'telegram getUpdates response unreadable: %',sqlerrm;
   end;
  end if;
  update poruch_private.telegram_state set last_update_id=v_max,request_id=null where id;
 end if;
 v_req := net.http_get(url := 'https://api.telegram.org/bot'||v_token||'/getUpdates',
  params := jsonb_build_object('offset',(v_max+1)::text,'timeout','0','allowed_updates','["message"]'),
  timeout_milliseconds := 10000);
 update poruch_private.telegram_state set request_id=v_req,requested_at=now() where id;
end $fn$;

-- Надсилає чергу (до 25 за раз) і розбирає відповіді Telegram на попередні відправки.
create or replace function poruch_private.tg_deliver() returns void
language plpgsql security definer set search_path='' as $fn$
declare
 r record;
 v_resp record;
 v_req bigint;
begin
 for r in select q.id,q.request_id,q.user_id,q.attempts,q.sent_at from poruch_private.notification_queue q where q.status='sent' order by q.id limit 200 loop
  select x.status_code,x.content,x.timed_out,x.error_msg into v_resp from net._http_response x where x.id=r.request_id;
  if not found then
   if r.sent_at<now()-interval '10 minutes' then
    update poruch_private.notification_queue set status='failed',error='no_response' where id=r.id;
   end if;
   continue;
  end if;
  if v_resp.status_code=200 then
   update poruch_private.notification_queue set status='delivered',error=null where id=r.id;
  elsif v_resp.status_code=403 or (v_resp.status_code=400 and coalesce(v_resp.content,'') ilike '%chat not found%') then
   update poruch_private.telegram_links set enabled=false where user_id=r.user_id;
   update poruch_private.notification_queue set status='failed',error=left(coalesce(v_resp.content,'blocked'),300) where id=r.id;
  elsif (v_resp.status_code is null or v_resp.status_code=429 or v_resp.status_code>=500 or coalesce(v_resp.timed_out,false)) and r.attempts<3 then
   update poruch_private.notification_queue set status='queued',request_id=null,send_after=now()+make_interval(mins => r.attempts+1) where id=r.id;
  else
   update poruch_private.notification_queue set status='failed',error=left(coalesce(v_resp.content,v_resp.error_msg,'error'),300) where id=r.id;
  end if;
 end loop;

 if poruch_private.telegram_token() is null then return; end if;

 update poruch_private.notification_queue q set status='skipped',error='not_linked'
 where q.status='queued' and not exists (select 1 from poruch_private.telegram_links l where l.user_id=q.user_id and l.enabled);
 update poruch_private.notification_queue set status='skipped',error='stale'
 where status='queued' and created_at<now()-interval '6 hours';

 for r in
  select q.id,q.kind,q.user_id,q.event_chat_id,q.created_at,q.body,q.button_text,q.button_url,l.chat_id
  from poruch_private.notification_queue q join poruch_private.telegram_links l on l.user_id=q.user_id and l.enabled
  where q.status='queued' and q.send_after<=now()
  order by q.id limit 25
  for update of q skip locked
 loop
  if r.kind='chat' and exists (select 1 from public.event_chat_read_state s
    where s.event_chat_id=r.event_chat_id and s.user_id=r.user_id and s.last_read_at>=r.created_at) then
   update poruch_private.notification_queue set status='skipped',error='read_in_app' where id=r.id;
   continue;
  end if;
  v_req := poruch_private.tg_send(r.chat_id,r.body,r.button_text,r.button_url);
  if v_req is null then return; end if;
  update poruch_private.notification_queue set status='sent',sent_at=now(),request_id=v_req,attempts=attempts+1 where id=r.id;
 end loop;

 delete from poruch_private.notification_queue where created_at<now()-interval '30 days';
 delete from poruch_private.telegram_link_codes where expires_at<now();
end $fn$;

create or replace function poruch_private.telegram_tick() returns void
language plpgsql security definer set search_path='' as $fn$
begin
 begin perform poruch_private.tg_poll(); exception when others then raise warning 'tg_poll failed: %',sqlerrm; end;
 begin perform poruch_private.tg_enqueue_reminders(); exception when others then raise warning 'tg reminders failed: %',sqlerrm; end;
 begin perform poruch_private.tg_deliver(); exception when others then raise warning 'tg_deliver failed: %',sqlerrm; end;
end $fn$;

-- ── API for the app ─────────────────────────────────────────────────────

create or replace function poruch_private.telegram_status() returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare
 l record;
 v_bot text;
 v_linked boolean;
begin
 if auth.uid() is null then raise exception 'not_authenticated'; end if;
 select t.enabled,t.username,t.first_name into l from poruch_private.telegram_links t where t.user_id=auth.uid();
 v_linked := found;
 select st.bot_username into v_bot from poruch_private.telegram_state st where st.id;
 return jsonb_build_object('ready',poruch_private.telegram_token() is not null and v_bot is not null,'bot',v_bot,'linked',v_linked,
  'enabled',coalesce(l.enabled,false),'username',l.username,'first_name',l.first_name);
end $fn$;

create or replace function poruch_private.telegram_link_code() returns text
language plpgsql volatile security definer set search_path='' as $fn$
declare
 v_code text := replace(gen_random_uuid()::text,'-','');
begin
 if auth.uid() is null then raise exception 'not_authenticated'; end if;
 if not exists (select 1 from public.users u where u.id=auth.uid()) then raise exception 'profile_required'; end if;
 delete from poruch_private.telegram_link_codes where user_id=auth.uid();
 insert into poruch_private.telegram_link_codes(code,user_id,expires_at) values (v_code,auth.uid(),now()+interval '30 minutes');
 return v_code;
end $fn$;

create or replace function poruch_private.telegram_set_enabled(p_enabled boolean) returns void
language plpgsql volatile security definer set search_path='' as $fn$
begin
 if auth.uid() is null then raise exception 'not_authenticated'; end if;
 update poruch_private.telegram_links set enabled=coalesce(p_enabled,false) where user_id=auth.uid();
end $fn$;

create or replace function poruch_private.telegram_unlink() returns void
language plpgsql volatile security definer set search_path='' as $fn$
declare
 v_chat bigint;
begin
 if auth.uid() is null then raise exception 'not_authenticated'; end if;
 delete from poruch_private.telegram_links where user_id=auth.uid() returning chat_id into v_chat;
 if v_chat is not null then
  perform poruch_private.tg_send(v_chat,'Профіль Поруч відключено від цього Telegram. Підключити знову можна в профілі на poruch.fun.');
 end if;
end $fn$;

create or replace function public.poruch_telegram_status() returns jsonb
language sql stable security invoker set search_path='' as $fn$ select poruch_private.telegram_status(); $fn$;
create or replace function public.poruch_telegram_link_code() returns text
language sql volatile security invoker set search_path='' as $fn$ select poruch_private.telegram_link_code(); $fn$;
create or replace function public.poruch_telegram_set_enabled(p_enabled boolean) returns void
language sql volatile security invoker set search_path='' as $fn$ select poruch_private.telegram_set_enabled(p_enabled); $fn$;
create or replace function public.poruch_telegram_unlink() returns void
language sql volatile security invoker set search_path='' as $fn$ select poruch_private.telegram_unlink(); $fn$;

revoke all on function
 poruch_private.telegram_token(),poruch_private.tg_html(text),poruch_private.tg_when(timestamptz),
 poruch_private.tg_send(bigint,text,text,text),poruch_private.tg_enqueue(uuid,text,uuid,text,text,text,text,timestamptz,uuid),
 poruch_private.tg_on_participant(),poruch_private.tg_on_event_update(),poruch_private.tg_on_event_delete(),poruch_private.tg_on_chat_message(),
 poruch_private.tg_enqueue_reminders(),poruch_private.tg_handle_update(jsonb),poruch_private.tg_poll(),poruch_private.tg_deliver(),poruch_private.telegram_tick(),
 poruch_private.telegram_status(),poruch_private.telegram_link_code(),poruch_private.telegram_set_enabled(boolean),poruch_private.telegram_unlink(),
 public.poruch_telegram_status(),public.poruch_telegram_link_code(),public.poruch_telegram_set_enabled(boolean),public.poruch_telegram_unlink()
from public,anon,authenticated;
grant execute on function
 poruch_private.telegram_status(),poruch_private.telegram_link_code(),poruch_private.telegram_set_enabled(boolean),poruch_private.telegram_unlink(),
 public.poruch_telegram_status(),public.poruch_telegram_link_code(),public.poruch_telegram_set_enabled(boolean),public.poruch_telegram_unlink()
to authenticated;

do $fn$
begin
 if exists (select 1 from cron.job where jobname='poruch-telegram') then
  perform cron.unschedule('poruch-telegram');
 end if;
 begin
  perform cron.schedule('poruch-telegram','20 seconds','select poruch_private.telegram_tick()');
 exception when others then
  perform cron.schedule('poruch-telegram','* * * * *','select poruch_private.telegram_tick()');
 end;
end $fn$;

notify pgrst,'reload schema';
commit;
