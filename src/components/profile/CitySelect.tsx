import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { ALL_CITIES, cityLabel, findCity, rankCities, type UkrainianCity } from '@/lib/cities'

interface CitySelectProps {
  /** Selected city label (as stored in profiles) or id. */
  value: string
  onChange: (value: string) => void
  /** Classes for the text field. */
  className?: string
  required?: boolean
  cities?: UkrainianCity[]
  /** Always-open list under the field (city picker popover); otherwise the list opens while typing. */
  inline?: boolean
  autoFocus?: boolean
}

const VISIBLE_LIMIT = 60

/**
 * One field: type a few letters (Ukrainian or Russian), pick from suggestions.
 * Replaces the old «search box + native select» pair that needed two taps on phones.
 */
export function CitySelect({ value, onChange, className, required = false, cities = ALL_CITIES, inline = false, autoFocus = false }: CitySelectProps) {
  const listId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const selected = findCity(value, cities)
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState(inline)
  const [active, setActive] = useState(0)
  // Highlight a row only after typing or arrow keys; otherwise the top row looks like a second selection.
  const [navigated, setNavigated] = useState(false)
  const open = inline || editing

  const ranked = useMemo(() => rankCities(cities, query), [cities, query])
  const shown = ranked.slice(0, VISIBLE_LIMIT)
  const activeIndex = Math.min(active, Math.max(shown.length - 1, 0))

  useEffect(() => { if (autoFocus) inputRef.current?.focus() }, [autoFocus])
  useEffect(() => {
    if (!open) return
    listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)?.scrollIntoView?.({ block: 'nearest' })
  }, [activeIndex, open])

  function choose(city: UkrainianCity) {
    onChange(cityLabel(city))
    setQuery('')
    setActive(0)
    setNavigated(false)
    if (!inline) { setEditing(false); inputRef.current?.blur() }
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') { event.preventDefault(); setEditing(true); setActive(navigated ? Math.min(activeIndex + 1, shown.length - 1) : 0); setNavigated(true) }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActive(Math.max(activeIndex - 1, 0)); setNavigated(true) }
    else if (event.key === 'Enter') { if (open && navigated && shown[activeIndex]) { event.preventDefault(); choose(shown[activeIndex]) } }
    else if (event.key === 'Escape' && !inline) { setEditing(false); setQuery(''); setNavigated(false) }
  }

  const inputClass = className ?? 'h-11 w-full rounded-xl border border-brand-border bg-white px-3 text-sm outline-none focus:border-brand-accent'
  const displayValue = editing ? query : selected ? cityLabel(selected) : value
  const emptyRequired = required && !selected && !value

  const list = <ul ref={listRef} id={listId} role="listbox" aria-label="Міста" className={inline
    ? 'mt-2 max-h-72 overflow-y-auto overscroll-contain rounded-xl border border-brand-border bg-white p-1'
    : 'absolute inset-x-0 top-full z-50 mt-1 max-h-72 overflow-y-auto overscroll-contain rounded-xl border border-brand-border bg-white p-1 shadow-xl'}>
    {shown.length === 0 && <li className="px-3 py-4 text-center text-sm font-normal text-brand-ink-muted">Місто не знайдено. Спробуйте іншу назву.</li>}
    {shown.map((city, index) => {
      const isSelected = selected?.id === city.id
      return <li key={city.id} id={`${listId}-${index}`} data-index={index} role="option" aria-selected={isSelected}
        onMouseDown={event => event.preventDefault()} onClick={() => choose(city)} onMouseEnter={() => { setActive(index); setNavigated(true) }}
        className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 py-1.5 text-left ${navigated && index === activeIndex ? 'bg-brand-accent-soft' : ''}`}>
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-sm ${isSelected ? 'font-extrabold text-brand-accent' : 'font-semibold text-brand-ink'}`}>{city.name}</span>
          {city.region && city.region !== city.name && <span className="block truncate text-[11px] font-normal text-brand-ink-muted">{city.region === 'АР Крим' ? 'АР Крим' : `${city.region} обл.`}</span>}
        </span>
        {city.hasEvents && <span className="flex-none rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-700">є події</span>}
        {isSelected && <span aria-hidden="true" className="flex-none text-sm font-extrabold text-brand-accent">✓</span>}
      </li>
    })}
    {ranked.length > shown.length && <li className="px-3 py-2 text-center text-[11px] font-normal text-brand-ink-muted">Ще {ranked.length - shown.length} — уточніть назву</li>}
  </ul>

  return (
    // font-normal here: the global `input { font: inherit }` rule beats utility classes, so the field takes the weight from its wrapper, not from a bold label.
    <div className="relative min-w-0 font-normal">
      <input ref={inputRef} type="text" role="combobox" aria-label="Місто" aria-autocomplete="list" aria-expanded={open} aria-controls={listId}
        aria-activedescendant={open && navigated && shown.length ? `${listId}-${activeIndex}` : undefined} autoComplete="off" spellCheck={false}
        required={emptyRequired} value={displayValue} placeholder={selected ? cityLabel(selected) : 'Почніть вводити назву міста'}
        onFocus={event => { if (!inline) { setEditing(true); setQuery('') } event.currentTarget.select() }}
        onBlur={() => { if (!inline) { setEditing(false); setQuery(''); setNavigated(false) } }}
        onChange={event => { setEditing(true); setQuery(event.target.value); setActive(0); setNavigated(event.target.value.trim() !== '') }}
        onKeyDown={onKeyDown}
        className={inputClass} />
      {open && list}
      <span className="sr-only" role="status">{open && query ? (shown.length ? `Знайдено міст: ${ranked.length}` : 'Місто не знайдено') : ''}</span>
    </div>
  )
}
