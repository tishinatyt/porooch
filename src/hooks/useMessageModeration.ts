import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import { supabase } from '@/lib/supabase'
import type { ChatMessage } from '@/components/chat/ChatComponents'

type Kind = 'event' | 'afisha'
const TABLE: Record<Kind, string> = { event: 'event_chat_messages', afisha: 'ingested_event_chat_messages' }

/**
 * Delete (own messages; any message for the admin) and report (others' messages → admin in Telegram).
 * `notice` is a short confirmation or error line for the chat footer; it fades after a few seconds.
 */
export function useMessageModeration(kind: Kind, setMessages: Dispatch<SetStateAction<ChatMessage[]>>) {
  const [notice, setNotice] = useState<string | null>(null)
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 4000)
    return () => window.clearTimeout(timer)
  }, [notice])

  const deleteMessage = useCallback(async (message: ChatMessage) => {
    const { error } = await supabase.from(TABLE[kind]).delete().eq('id', message.id)
    if (error) { setNotice('Не вдалося видалити повідомлення. Спробуйте ще раз.'); return }
    setMessages(current => current.filter(item => item.id !== message.id))
    setNotice('Повідомлення видалено')
  }, [kind, setMessages])

  const reportMessage = useCallback(async (message: ChatMessage) => {
    const { error } = await supabase.rpc('poruch_report_message', { p_kind: kind, p_message: message.id })
    setNotice(error ? 'Не вдалося надіслати скаргу. Спробуйте ще раз.' : 'Скаргу надіслано. Дякуємо — ми перевіримо.')
  }, [kind])

  return { deleteMessage, reportMessage, notice }
}
