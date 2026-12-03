# Резервні копії бази Poruch

Безкоштовний тариф Supabase не робить резервних копій. Тому щопонеділка о 02:23 UTC
GitHub Actions (`.github/workflows/backup.yml`) вивантажує базу, шифрує її паролем
і зберігає 90 днів у розділі **Actions → Database backup → Artifacts**.

Що входить: схеми `public` (профілі, події, учасники, чати), `poruch_private`
(Telegram-привʼязки, черга сповіщень, скарги, журнал помилок), `auth` (облікові записи),
`storage` (лише список файлів; самі фото лежать у Supabase Storage окремо).

## Налаштування (один раз)

1. Supabase → проєкт **meet** → **Connect** → вкладка **Session pooler** → скопіювати рядок
   `postgresql://postgres.<ref>:[YOUR-PASSWORD]@aws-…pooler.supabase.com:5432/postgres`
   і вставити замість `[YOUR-PASSWORD]` пароль бази (якщо забули — **Project Settings → Database → Reset database password**;
   сайт і збір афіші цей пароль не використовують).
2. GitHub → репозиторій **porooch** → **Settings → Secrets and variables → Actions → New repository secret**:
   - `SUPABASE_DB_URL` — рядок із кроку 1;
   - `BACKUP_PASSPHRASE` — пароль для шифрування (від 6 символів; що довший, то надійніше — файли копій публічного репозиторію може скачати будь-хто). **Збережіть його окремо**:
     без нього копію не розшифрувати.
3. **Actions → Database backup → Run workflow** — перевірити, що перша копія зʼявилась.

## Відновлення

```bash
gpg --decrypt poruch-2026-12-07.dump.gpg > poruch.dump      # попросить BACKUP_PASSPHRASE
pg_restore --list poruch.dump | head                         # подивитися вміст
# Відновити окрему таблицю в чисту базу або тимчасову схему:
pg_restore --no-owner --no-privileges --data-only --table=events -d "<connection string>" poruch.dump
```

Повне відновлення в живий проєкт робити лише після перевірки на копії: таблиці `auth`
належать службовим ролям Supabase.
