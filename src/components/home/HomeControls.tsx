import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { Icon, type IconName } from '@/components/icons'

/** Icon and tint of each category chip; the tint matches the category's card cover. */
const CATEGORY_LOOK: Record<string, { icon: IconName; tint: string }> = {
  all: { icon: 'grid', tint: '#4E4E58' },
  cinema: { icon: 'film', tint: '#5132A9' },
  theatre: { icon: 'theatre', tint: '#842F68' },
  bar: { icon: 'martini', tint: '#B45357' },
  sport: { icon: 'dumbbell', tint: '#4F46E5' },
  music: { icon: 'music', tint: '#9333A8' },
  food: { icon: 'utensils', tint: '#C75A2C' },
  games: { icon: 'gamepad', tint: '#2563EB' },
  walk: { icon: 'route', tint: '#2F8F78' },
  art: { icon: 'palette', tint: '#C2457F' },
  other: { icon: 'sparkles', tint: '#6846FF' },
}

/** Fades the edge of a scrolling row that hides more options, so it is clear the row scrolls. */
export function useScrollEdges(track: RefObject<HTMLElement | null>, deps: unknown[] = []) {
  const [edges, setEdges] = useState({ start: false, end: false })
  const measure = useCallback(() => {
    const element = track.current
    if (!element) return
    const max = element.scrollWidth - element.clientWidth
    setEdges(previous => {
      const next = { start: element.scrollLeft > 2, end: max - element.scrollLeft > 2 }
      return previous.start === next.start && previous.end === next.end ? previous : next
    })
  }, [track])
  useEffect(() => {
    const element = track.current
    measure()
    element?.addEventListener('scroll', measure, { passive: true })
    window.addEventListener('resize', measure)
    return () => { element?.removeEventListener('scroll', measure); window.removeEventListener('resize', measure) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measure, ...deps])
  return edges.start && edges.end ? 'when-fade-both' : edges.end ? 'when-fade-end' : edges.start ? 'when-fade-start' : ''
}

/** Places the white thumb of a segmented control under the pressed option and keeps it in view. */
export function useSegmentThumb(track: RefObject<HTMLElement | null>, selected: string) {
  const [thumb, setThumb] = useState<CSSProperties>({ opacity: 0 })
  const place = useCallback(() => {
    const element = track.current
    const option = element?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!element || !option) { setThumb({ opacity: 0 }); return }
    // Measured against the track, so an option wrapped in its own box (the date picker) lines up too.
    const left = option.getBoundingClientRect().left - element.getBoundingClientRect().left + element.scrollLeft - element.clientLeft
    setThumb({ opacity: 1, width: option.offsetWidth, transform: `translateX(${left}px)` })
  }, [track])
  useLayoutEffect(() => {
    place()
    track.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [place, selected, track])
  useEffect(() => {
    window.addEventListener('resize', place)
    // Web fonts change option widths after the first paint.
    void document.fonts?.ready.then(place)
    return () => window.removeEventListener('resize', place)
  }, [place])
  return thumb
}

export function CategoryChips({ items, selected, onSelect }: { items: { key: string; label: string }[]; selected: string; onSelect: (key: string) => void }) {
  const track = useRef<HTMLDivElement>(null)
  const fade = useScrollEdges(track, [items.length])
  useEffect(() => { track.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }) }, [selected])
  return (
    <div role="group" aria-label="Категорії подій" className="home-category-strip min-w-0 flex-1">
      <div ref={track} className={`scrollbar-hide filter-scroll flex gap-1.5 overflow-x-auto ${fade}`}>
        {items.map((item) => {
          const look = CATEGORY_LOOK[item.key] ?? CATEGORY_LOOK.other
          return (
            <button key={item.key} type="button" aria-pressed={selected === item.key} onClick={() => onSelect(item.key)} className="cat-pill" style={{ '--tint': look.tint } as CSSProperties}>
              <span className="cat-pill-icon" aria-hidden="true"><Icon name={look.icon} className="h-3.5 w-3.5" strokeWidth={2} /></span>
              {item.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function ViewSwitch({ value, onChange }: { value: 'feed' | 'map'; onChange: (next: 'feed' | 'map') => void }) {
  const track = useRef<HTMLDivElement>(null)
  const thumb = useSegmentThumb(track, value)
  const options = [{ key: 'feed', label: 'Стрічка', icon: 'list' }, { key: 'map', label: 'Карта', icon: 'map' }] as const
  return (
    <div ref={track} className="home-view-switcher seg-track flex-none" role="group" aria-label="Режим перегляду подій">
      <span className="seg-thumb" style={thumb} aria-hidden="true" />
      {options.map(option => (
        <button key={option.key} type="button" aria-pressed={value === option.key} aria-label={option.label} title={option.label} onClick={() => onChange(option.key)} className="seg-option seg-option-icon">
          <Icon name={option.icon} className="h-4 w-4" strokeWidth={2} /><span className="seg-option-text">{option.label}</span>
        </button>
      ))}
    </div>
  )
}

export type HomeFeedKind = 'public' | 'personal'

/** Phones show one feed at a time: this switch picks it and shows how many events each one holds. */
export function FeedSwitch({ value, onChange, counts }: { value: HomeFeedKind; onChange: (next: HomeFeedKind) => void; counts: Record<HomeFeedKind, number | null> }) {
  const track = useRef<HTMLDivElement>(null)
  const thumb = useSegmentThumb(track, value)
  const options = [{ key: 'public', label: 'Публічні' }, { key: 'personal', label: 'Особисті' }] as const
  return (
    <div ref={track} className="home-feed-switch seg-track sm:hidden" role="group" aria-label="Яку стрічку показати">
      <span className="seg-thumb" style={thumb} aria-hidden="true" />
      {options.map(option => (
        <button key={option.key} type="button" aria-pressed={value === option.key} onClick={() => onChange(option.key)} className="seg-option feed-switch-option">
          {option.label}
          {counts[option.key] !== null && <span className="feed-switch-count" aria-label={`${counts[option.key]} подій`}>{counts[option.key]}</span>}
        </button>
      ))}
    </div>
  )
}

export function RadiusPill({ value, options, onChange }: { value: number; options: { value: number; label: string }[]; onChange: (next: number) => void }) {
  const current = options.find(option => option.value === value)?.label ?? `${value} км`
  return (
    <label className="radius-pill flex-none" title="Наскільки далеко від центру міста шукати">
      <Icon name="radius" className="h-4 w-4 text-brand-accent" strokeWidth={2} />
      <span className="radius-pill-text">{current}</span>
      <Icon name="chevron" className="h-3.5 w-3.5 rotate-90 text-brand-ink-muted" strokeWidth={2.2} />
      <select value={value} onChange={(event) => onChange(Number(event.target.value))} aria-label="Радіус пошуку">
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  )
}

export function ResetFilters({ onReset }: { onReset: () => void }) {
  return (
    <button type="button" onClick={onReset} className="filter-reset flex-none" aria-label="Скинути фільтри" title="Скинути фільтри">
      <Icon name="close" className="h-3.5 w-3.5" strokeWidth={2.4} /><span className="filter-reset-text">Скинути</span>
    </button>
  )
}

export function EmptyState({ title, description, action }: { title: string; description: string; action?: React.ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-brand-border-strong bg-white px-6 py-10 text-center"><div className="mx-auto mb-4 h-10 w-10 rounded-full bg-brand-accent-soft"/><h3 className="text-sm font-bold text-brand-ink">{title}</h3><p className="mx-auto mt-1.5 max-w-sm text-xs leading-5 text-brand-ink-muted">{description}</p>{action && <div className="mt-5">{action}</div>}</div>
}
