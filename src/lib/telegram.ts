/** Bot that delivers Poruch notifications (username without @). */
export const TELEGRAM_BOT = '__BOT__'

export type TelegramStatus = { ready: boolean; linked: boolean; enabled: boolean; username: string | null; firstName: string | null }

export function telegramStartLink(code: string, bot = TELEGRAM_BOT) {
  return `https://t.me/${bot}?start=${encodeURIComponent(code)}`
}

export function telegramChatLink(bot = TELEGRAM_BOT) {
  return `https://t.me/${bot}`
}

/** Status from `poruch_telegram_status`; null when the server does not support it yet. */
export function parseTelegramStatus(data: unknown): TelegramStatus | null {
  if (!data || typeof data !== 'object') return null
  const row = data as Record<string, unknown>
  if (typeof row.ready !== 'boolean' || typeof row.linked !== 'boolean') return null
  const text = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : null
  return { ready: row.ready, linked: row.linked, enabled: row.enabled === true, username: text(row.username), firstName: text(row.first_name) }
}

/** «@olya» when Telegram has a username, otherwise the first name. */
export function telegramAccountLabel(status: TelegramStatus) {
  return status.username ? `@${status.username}` : status.firstName ?? 'ваш Telegram'
}
