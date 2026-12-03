import { useMessageModeration } from '@/hooks/useMessageModeration'
import { useAdmin } from '@/contexts/AdminContext'
import { chatSendErrorText } from '@/lib/chatDelivery'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import TopBar from '@/components/TopBar'
import { EventContextCard, formatMessageDay, MessageBubble, MessageComposer, MessageDateSeparator, type ChatMessage } from '@/components/chat/ChatComponents'
import { useIngestedEvent } from '@/hooks/useIngestedEvent'
import { ingestText as t } from '@/lib/ingestText'
import { formatIngestedCardDate } from '@/lib/ingestedPresentation'
import { effectiveEventEndMs } from '@/lib/eventEffectiveEnd'

const MESSAGE_LIMIT = 2000
const TABLE = 'ingested_event_chat_messages'
const SELECT = 'id, ingested_event_id, sender_id, content, created_at, sender:users!ingested_event_chat_messages_sender_id_fkey(id, name, avatar_url)'

export function normalizeIngestedMessage(row: Record<string, unknown>): ChatMessage {
  const sender = row.sender
  return { id: row.id as string, event_chat_id: row.ingested_event_id as string, sender_id: row.sender_id as string, content: row.content as string, created_at: row.created_at as string, sender: Array.isArray(sender) ? sender[0] ?? null : (sender as ChatMessage['sender'] ?? null) }
}

export function mergeChatMessages(current: ChatMessage[], incoming: ChatMessage[]) {
  const byId = new Map(current.map(message => [message.id, message]))
  incoming.forEach(message => byId.set(message.id, message))
  return [...byId.values()].sort((left, right) => left.created_at.localeCompare(right.created_at) || left.id.localeCompare(right.id))
}

/** Таблиці чату ще немає (SQL не застосовано) — показуємо зрозуміле повідомлення, а не помилку. */
export function chatTableMissing(error: { code?: string; message?: string } | null) {
  return Boolean(error && (['42P01', 'PGRST205', 'PGRST200'].includes(error.code ?? '') || /ingested_event_chat_messages/.test(error.message ?? '') && /does not exist|schema cache/.test(error.message ?? '')))
}

export default function ExternalEventChat() {
  const { id } = useParams<{ id: string }>()
  const { supaUser } = useAuth()
  return <ExternalEventChatScreen key={`${supaUser?.id ?? ''}:${id ?? ''}`} />
}

function ExternalEventChatScreen() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { supaUser } = useAuth()
  const { uuid, event } = useIngestedEvent(id)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const moderation = useMessageModeration('afisha', setMessages)
  const { isAdmin } = useAdmin()
  const [loading, setLoading] = useState(true)
  const [unavailable, setUnavailable] = useState(false)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const [hasNewMessages, setHasNewMessages] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)
  const nearBottomRef = useRef(true)
  const initialScrollRef = useRef(true)
  const ended = event ? !(effectiveEventEndMs(event.event_datetime, event.external?.endsAt) > Date.now()) : false
  const detailsPath = uuid ? `/event/ingested/${uuid}` : '/'
  const openDetails = () => navigate(detailsPath, { state: event ? { event } : undefined })

  const load = useCallback(async () => {
    if (!uuid) { setLoading(false); return }
    const { data, error } = await supabase.from(TABLE).select(SELECT).eq('ingested_event_id', uuid).order('created_at', { ascending: true }).order('id', { ascending: true }).limit(500)
    if (error) { setUnavailable(true); setLoading(false); return }
    setUnavailable(false)
    setMessages(current => mergeChatMessages(current, (data ?? []).map(row => normalizeIngestedMessage(row as unknown as Record<string, unknown>))))
    setLoading(false)
  }, [uuid])

  useEffect(() => { void load() }, [load])

  useEffect(() => {
    if (!uuid || !supaUser || unavailable) return
    let cancelled = false
    const channel = supabase.channel(`ingested-chat:${uuid}`).on('postgres_changes', { event: 'INSERT', schema: 'public', table: TABLE, filter: `ingested_event_id=eq.${uuid}` }, async payload => {
      const { data } = await supabase.from(TABLE).select(SELECT).eq('id', (payload.new as { id: string }).id).maybeSingle()
      if (cancelled || !data) return
      const message = normalizeIngestedMessage(data as unknown as Record<string, unknown>)
      if (message.sender_id === supaUser.id) nearBottomRef.current = true
      else if (!nearBottomRef.current) setHasNewMessages(true)
      setMessages(current => mergeChatMessages(current, [message]))
    }).subscribe()
    return () => { cancelled = true; void supabase.removeChannel(channel) }
  }, [uuid, supaUser, unavailable])

  useEffect(() => {
    if (initialScrollRef.current || nearBottomRef.current) {
      bottomRef.current?.scrollIntoView?.({ behavior: initialScrollRef.current ? 'auto' : 'smooth' })
      initialScrollRef.current = false
      setHasNewMessages(false)
    }
  }, [messages])

  async function handleSend() {
    const content = draft.trim()
    if (!uuid || !supaUser || !content || sending || ended || unavailable) return
    setSending(true); setSendError(null); nearBottomRef.current = true
    const { data, error } = await supabase.from(TABLE).insert({ ingested_event_id: uuid, sender_id: supaUser.id, content: content.slice(0, MESSAGE_LIMIT) }).select(SELECT).single()
    setSending(false)
    if (error) { setSendError(chatTableMissing(error) ? t.chatUnavailable : String(error.message ?? '').includes('slow_down') ? chatSendErrorText(error) : t.chatSendFailed); return }
    setDraft('')
    if (data) setMessages(current => mergeChatMessages(current, [normalizeIngestedMessage(data as unknown as Record<string, unknown>)]))
  }

  const title = event?.title ?? t.chatTitle
  if (loading) return <div className="min-h-screen bg-brand-bg"><TopBar title={t.chatTitle} /><div className="mx-auto max-w-5xl space-y-3 px-4 py-6">{[1, 2, 3].map(item => <div key={item} className="h-16 animate-pulse rounded-2xl border border-brand-border bg-white" />)}</div></div>

  return (
    <div className="flex h-[100dvh] min-h-0 flex-col overflow-hidden bg-brand-bg text-brand-ink">
      <title>{`Чат: ${event?.title ?? 'подія'} — Poruch`}</title>
      <TopBar title={title} />
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-brand-border bg-white/95 px-2.5 backdrop-blur-xl lg:hidden">
        <button type="button" onClick={openDetails} aria-label="Назад" className="grid h-11 w-11 flex-shrink-0 place-items-center rounded-xl text-xl hover:bg-brand-surface-muted focus-visible:outline-2 focus-visible:outline-brand-accent">←</button>
        <div className="min-w-0 flex-1"><h1 className="truncate text-sm font-extrabold">{title}</h1><p className="mt-0.5 truncate text-xs text-brand-ink-muted">{t.chatParticipantsNote}</p></div>
        <button type="button" onClick={openDetails} className="h-9 rounded-xl px-2 text-xs font-bold text-brand-accent hover:bg-brand-accent-soft">Деталі</button>
      </header>
      <div className="mx-auto flex min-h-0 w-full max-w-[960px] flex-1 flex-col lg:px-6 lg:pb-6">
        <div onScroll={scrollEvent => { const element = scrollEvent.currentTarget; nearBottomRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 120; if (nearBottomRef.current) setHasNewMessages(false) }} className="relative min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6 lg:rounded-t-2xl lg:border-x lg:border-t lg:border-brand-border lg:bg-white/50">
          {event && <EventContextCard title={event.title} date={formatIngestedCardDate(event.event_datetime)} address={event.external?.venueName || event.address_text} participantCount={new Set(messages.map(message => message.sender_id)).size} onDetails={openDetails} />}
          {unavailable ? <div className="grid min-h-56 place-items-center text-center"><div><div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-brand-accent-soft text-xl">⏳</div><p className="max-w-sm text-sm leading-6 text-brand-ink-muted">{t.chatUnavailable}</p></div></div>
            : messages.length === 0 ? <div className="grid min-h-56 place-items-center text-center"><div><div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-brand-accent-soft text-xl">💬</div><h2 className="font-extrabold">{t.chatEmptyTitle}</h2><p className="mt-1 max-w-sm text-sm leading-6 text-brand-ink-muted">{t.chatEmptyText}</p></div></div>
            : messages.map((message, index) => {
              const day = formatMessageDay(message.created_at)
              const showDay = !messages[index - 1] || formatMessageDay(messages[index - 1].created_at) !== day
              const showSender = showDay || messages[index - 1].sender_id !== message.sender_id
              return <div key={message.id}>{showDay && <MessageDateSeparator date={day} />}<div className={showSender ? 'mb-2.5' : 'mb-1'}><MessageBubble message={message} isMine={message.sender_id === supaUser?.id} showSender={showSender} onDelete={supaUser && (message.sender_id === supaUser.id || isAdmin) ? () => { void moderation.deleteMessage(message) } : undefined} onReport={supaUser && message.sender_id !== supaUser.id ? () => { void moderation.reportMessage(message) } : undefined} /></div></div>
            })}
          <div ref={bottomRef} />
          {hasNewMessages && <button type="button" onClick={() => { nearBottomRef.current = true; setHasNewMessages(false); bottomRef.current?.scrollIntoView({ behavior: 'smooth' }) }} className="sticky bottom-3 mx-auto block rounded-full bg-brand-accent px-4 py-2 text-xs font-bold text-white shadow-lg">Нові повідомлення</button>}
        </div>
        <div className="sticky bottom-0 z-20 flex-shrink-0 lg:static">
          {ended && !unavailable && <p className="border-t border-brand-border bg-white px-4 py-2 text-center text-xs text-brand-ink-muted">{t.chatReadOnly}</p>}
{moderation.notice && <p role="status" className="border-t border-brand-border bg-white px-4 py-2 text-center text-xs font-bold text-brand-ink-soft">{moderation.notice}</p>}
          <MessageComposer value={draft} sending={sending} disabled={!supaUser || ended || unavailable || !uuid} error={sendError} maxLength={MESSAGE_LIMIT} onChange={setDraft} onSend={() => { void handleSend() }} />
        </div>
      </div>
    </div>
  )
}
