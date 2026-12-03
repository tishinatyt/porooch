import { useCallback, useEffect, useRef, useState } from 'react'
import { WHEN_ALL, WHEN_OPTIONS, pickedDayLabel, todayInKyiv, type WhenFilter } from '@/lib/whenFilter'

const ClockIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
const CalendarIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="5" width="17" height="15" rx="3" /><path d="M8 3v4M16 3v4M3.5 10h17" /></svg>

const chipClass = (selected: boolean) => `inline-flex h-9 flex-none items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-xs transition max-[380px]:px-2 sm:px-3 ${selected
  ? 'bg-brand-ink text-white shadow-[0_4px_12px_-4px_rgba(23,23,28,0.55)]'
  : 'text-brand-ink-soft hover:bg-brand-accent-soft hover:text-brand-accent'}`

const canShowPicker = typeof HTMLInputElement !== 'undefined' && 'showPicker' in HTMLInputElement.prototype

/**
 * «Коли» — period for every feed on the home screen and the map.
 * The day picker is the phone's own calendar (a native date input), opened from the «Дата» chip.
 */
export default function WhenFilterBar({ value, onChange }: { value: WhenFilter; onChange: (next: WhenFilter) => void }) {
  const dateInput = useRef<HTMLInputElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ start: false, end: false })
  const pickedDay = value.key === 'date'

  // Fade the edge that hides more chips, so it is clear the row scrolls (narrow phones, a picked date).
  const measure = useCallback(() => {
    const element = track.current
    if (!element) return
    const max = element.scrollWidth - element.clientWidth
    setEdges({ start: element.scrollLeft > 2, end: max - element.scrollLeft > 2 })
  }, [])
  useEffect(() => {
    track.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [value.key, value.date, measure])
  const mask = edges.start && edges.end ? 'when-fade-both' : edges.end ? 'when-fade-end' : edges.start ? 'when-fade-start' : ''

  function openPicker() {
    const input = dateInput.current
    if (!input) return
    try { input.showPicker() } catch { input.focus() }
  }

  return (
    <div className="home-when-strip" role="group" aria-label="Коли">
      <div ref={track} onScroll={measure} className={`scrollbar-hide flex max-w-full items-center gap-0.5 overflow-x-auto rounded-2xl ${mask} max-[380px]:gap-0 border border-white/80 bg-white/85 p-1 shadow-[0_6px_18px_-10px_rgba(61,45,96,0.35)] backdrop-blur sm:inline-flex`}>
        <span className="hidden h-9 w-8 flex-none place-items-center text-brand-ink-muted sm:grid" title="Коли"><ClockIcon /></span>
        {WHEN_OPTIONS.map(option => (
          <button key={option.key} type="button" aria-pressed={value.key === option.key} onClick={() => onChange(option.key === 'all' ? WHEN_ALL : { key: option.key })} className={chipClass(value.key === option.key)}>
            {option.key === 'week'
              ? <><span className="text-xs font-extrabold sm:hidden">Тиждень</span><span className="hidden text-xs font-extrabold sm:inline">{option.label}</span></>
              : <span className="text-xs font-extrabold">{option.label}</span>}
          </button>
        ))}
        <span className="relative flex-none">
          <button type="button" aria-pressed={pickedDay} aria-label={pickedDay ? `Обрана дата: ${pickedDayLabel(value.date)}. Змінити дату` : 'Обрати дату'} onClick={openPicker} className={chipClass(pickedDay)}>
            <CalendarIcon />{pickedDay ? <span className="text-xs font-extrabold">{pickedDayLabel(value.date)}</span> : <span className="hidden text-xs font-extrabold sm:inline">Дата</span>}
          </button>
          <input ref={dateInput} type="date" tabIndex={-1} aria-hidden="true" min={todayInKyiv()} value={pickedDay ? value.date : ''}
            onChange={event => onChange(event.target.value ? { key: 'date', date: event.target.value } : WHEN_ALL)}
            className={`absolute inset-0 h-full w-full cursor-pointer opacity-0 ${canShowPicker ? 'pointer-events-none' : ''}`} />
        </span>
      </div>
    </div>
  )
}
