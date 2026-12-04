import { useRef } from 'react'
import { Icon } from '@/components/icons'
import { WHEN_ALL, WHEN_OPTIONS, pickedDayLabel, todayInKyiv, type WhenFilter } from '@/lib/whenFilter'
import { useScrollEdges, useSegmentThumb } from '@/components/home/HomeControls'

const canShowPicker = typeof HTMLInputElement !== 'undefined' && 'showPicker' in HTMLInputElement.prototype

/**
 * «Коли» — period for every feed on the home screen and the map, as one segmented control.
 * The day picker is the phone's own calendar (a native date input), opened from the «Дата» option.
 */
export default function WhenFilterBar({ value, onChange }: { value: WhenFilter; onChange: (next: WhenFilter) => void }) {
  const dateInput = useRef<HTMLInputElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const pickedDay = value.key === 'date'
  const selected = pickedDay ? `date:${value.date}` : value.key
  const thumb = useSegmentThumb(track, selected)
  const fade = useScrollEdges(track, [selected])

  function openPicker() {
    const input = dateInput.current
    if (!input) return
    try { input.showPicker() } catch { input.focus() }
  }

  return (
    <div className="home-when-strip min-w-0 flex-1" role="group" aria-label="Коли">
      <div ref={track} className={`scrollbar-hide seg-track seg-track-scroll ${fade}`}>
        <span className="seg-thumb" style={thumb} aria-hidden="true" />
        {WHEN_OPTIONS.map(option => (
          <button key={option.key} type="button" aria-pressed={value.key === option.key} onClick={() => onChange(option.key === 'all' ? WHEN_ALL : { key: option.key })} className="seg-option">
            {option.key === 'week'
              ? <><span className="sm:hidden">Тиждень</span><span className="hidden sm:inline">{option.label}</span></>
              : option.label}
          </button>
        ))}
        <span className="relative z-[1] flex flex-none">
          <button type="button" aria-pressed={pickedDay} aria-label={pickedDay ? `Обрана дата: ${pickedDayLabel(value.date)}. Змінити дату` : 'Обрати дату'} onClick={openPicker} className="seg-option">
            <Icon name="calendar" className="h-3.5 w-3.5" strokeWidth={2.1} />{pickedDay ? pickedDayLabel(value.date) : 'Дата'}
          </button>
          <input ref={dateInput} type="date" tabIndex={-1} aria-hidden="true" min={todayInKyiv()} value={pickedDay ? value.date : ''}
            onChange={event => onChange(event.target.value ? { key: 'date', date: event.target.value } : WHEN_ALL)}
            className={`absolute inset-0 h-full w-full cursor-pointer opacity-0 ${canShowPicker ? 'pointer-events-none' : ''}`} />
        </span>
      </div>
    </div>
  )
}
