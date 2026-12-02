/** Telegram bot usernames: 5–32 letters, digits or underscores (no @). */
const BOT_USERNAME = /^[A-Za-z][A-Za-z0-9_]{4,31}$/

export type TelegramStatus = { ready: boolean; bot: string | null; linked: boolean; enabled: boolean; username: string | null; firstName: string | null }

export function telegramStartLink(bot: string, code: string) {
  return `https://t.me/${bot}?start=${encodeURIComponent(code)}`
}

export function telegramChatLink(bot: string) {
  return `https://t.me/${bot}`
}

/**
 * Status from `poruch_telegram_status`; null when the server does not support it yet.
 * The bot username comes from the server (it asks Telegram itself), so renaming the bot needs no deploy.
 */
export function parseTelegramStatus(data: unknown): TelegramStatus | null {
  if (!data || typeof data !== 'object') return null
  const row = data as Record<string, unknown>
  if (typeof row.ready !== 'boolean' || typeof row.linked !== 'boolean') return null
  const text = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : null
  const bot = text(row.bot)?.replace(/^@/, '') ?? null
  const validBot = bot && BOT_USERNAME.test(bot) ? bot : null
  return { ready: row.ready && validBot !== null, bot: validBot, linked: row.linked, enabled: row.enabled === true, username: text(row.username), firstName: text(row.first_name) }
}

/** «@olya» when Telegram has a username, otherwise the first name. */
export function telegramAccountLabel(status: TelegramStatus) {
  return status.username ? `@${status.username}` : status.firstName ?? 'ваш Telegram'
}
