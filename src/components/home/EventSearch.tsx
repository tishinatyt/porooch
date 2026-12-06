import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Icon } from '@/components/icons'

const PLACEHOLDER = 'Подія, місце або категорія'

/**
 * Search kept behind a magnifier: people mostly browse the feed, so the field only opens when
 * someone looks for a particular concert or venue. It stays open while a query is active.
 */
export function useSearchToggle(value: string) {
  const [open, setOpen] = useState(value !== '')
  return { expanded: open || value !== '', open: () => setOpen(true), close: () => setOpen(false) }
}

interface FieldProps {
  value: string
  onChange: (value: string) => void
  onClose: () => void
  className?: string
}

function useAutoFocus() {
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { input.current?.focus() }, [])
  return input
}

function keys(value: string, onChange: (value: string) => void, onClose: () => void) {
  return (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    if (value) onChange('')
    else onClose()
  }
}

/** Phone and tablet header: the open field takes the whole row, «Скасувати» clears and closes it. */
export function BarSearchField({ value, onChange, onClose }: FieldProps) {
  const input = useAutoFocus()
  const close = () => { onChange(''); onClose() }
  return <div className="flex min-w-0 flex-1 items-center gap-1">
    <div className="relative min-w-0 flex-1">
      <Icon name="search" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-ink-muted" />
      <input
        ref={input}
        type="search"
        value={value}
        onChange={event => onChange(event.target.value)}
        onKeyDown={keys(value, onChange, close)}
        onBlur={() => { if (!value) onClose() }}
        placeholder={PLACEHOLDER}
        aria-label="Пошук подій"
        enterKeyHint="search"
        className="h-10 w-full rounded-xl border border-white/70 bg-white/90 pl-10 pr-3 text-[16px] font-medium text-brand-ink shadow-[inset_0_1px_2px_rgba(61,45,96,0.08)] outline-none transition placeholder:text-[13px] placeholder:text-brand-ink-muted/80 focus:border-brand-accent focus:bg-white focus:ring-2 focus:ring-brand-accent/15 sm:text-[13px]"
      />
    </div>
    <button type="button" onPointerDown={event => event.preventDefault()} onClick={close} className="h-10 flex-none rounded-xl px-2.5 text-[13px] font-bold text-brand-accent transition hover:bg-white/60 focus-visible:outline-2 focus-visible:outline-brand-accent">Скасувати</button>
  </div>
}

/** Desktop filter console: a compact field at the end of the categories row. */
export function ConsoleSearch({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const toggle = useSearchToggle(value)
  const button = useRef<HTMLButtonElement>(null)
  const wasExpanded = useRef(toggle.expanded)
  useEffect(() => {
    if (wasExpanded.current && !toggle.expanded) button.current?.focus()
    wasExpanded.current = toggle.expanded
  }, [toggle.expanded])
  if (!toggle.expanded) {
    return <button ref={button} type="button" onClick={toggle.open} aria-label="Пошук подій" aria-expanded={false} title="Пошук подій" className="console-search-toggle">
      <Icon name="search" className="h-4 w-4" />
    </button>
  }
  return <ConsoleSearchField value={value} onChange={onChange} onClose={toggle.close} />
}

function ConsoleSearchField({ value, onChange, onClose }: FieldProps) {
  const input = useAutoFocus()
  const close = () => { onChange(''); onClose() }
  return <div className="console-search">
    <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-accent" />
    <input
      ref={input}
      type="search"
      value={value}
      onChange={event => onChange(event.target.value)}
      onKeyDown={keys(value, onChange, close)}
      onBlur={() => { if (!value) onClose() }}
      placeholder={PLACEHOLDER}
      aria-label="Пошук подій"
    />
    <button type="button" onPointerDown={event => event.preventDefault()} onClick={close} aria-label="Закрити пошук" title="Закрити пошук" className="console-search-close">
      <Icon name="close" className="h-3.5 w-3.5" />
    </button>
  </div>
}
