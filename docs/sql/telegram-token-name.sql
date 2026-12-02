-- Сповіщення в Telegram: знаходити токен у Vault і під іменем poruch_bot_token.
-- Токен бота з Vault: імʼя poruch_telegram_bot_token (або poruch_bot_token); пробіли й переноси ігноруються.
create or replace function poruch_private.telegram_token() returns text
language sql stable security definer set search_path='' as $fn$
 select nullif(regexp_replace(s.decrypted_secret,'\s','','g'),'') from vault.decrypted_secrets s
 where s.name in ('poruch_telegram_bot_token','poruch_bot_token')
 order by (s.name='poruch_telegram_bot_token') desc,s.created_at desc limit 1;
$fn$;
