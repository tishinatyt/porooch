import { useEffect, useId, useRef, useState } from 'react'
import { useDiscoveryCity } from '@/contexts/DiscoveryCityContext'
import { cityLabel } from '@/lib/cities'
import { CitySelect } from '@/components/profile/CitySelect'
import { Icon } from '@/components/icons'

/** `bar`: plain text in a header; `pill`: a filter-console control next to the radius. */
export default function DiscoveryCityPicker({ variant = 'bar' }: { variant?: 'bar' | 'pill' }) {
  const { city, cities, selectCity } = useDiscoveryCity()
  const [open, setOpen] = useState(false)
  const wrapper = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const id = useId()
  useEffect(() => {
    if (!open) return
    function outside(event: PointerEvent) { if (!wrapper.current?.contains(event.target as Node)) setOpen(false) }
    function escape(event: KeyboardEvent) { if (event.key === 'Escape') { setOpen(false); button.current?.focus() } }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    // On phones the keyboard would cover the list, so focus the search only with a mouse/trackpad.
    if (window.matchMedia?.('(pointer: fine)').matches) wrapper.current?.querySelector('input')?.focus()
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape) }
  }, [open])
  const pill = variant === 'pill'
  return <div ref={wrapper} className={pill ? 'home-city relative min-w-0' : 'relative min-w-0 flex-1'}>
    <button ref={button} type="button" aria-expanded={open} aria-controls={id} aria-label={`Обрати місто: ${cityLabel(city)}`} onClick={() => setOpen(!open)} className={pill ? 'city-pill' : 'flex min-h-9 max-w-full items-center gap-1.5 rounded-lg pr-2 text-xs font-semibold text-brand-ink-soft focus-visible:outline-2 focus-visible:outline-brand-accent'}>
      <Icon name="pin" className="h-4 w-4 flex-shrink-0 text-brand-accent" /><span className="truncate">{city.name}</span>{pill ? <Icon name="chevron" className="h-3.5 w-3.5 flex-none rotate-90 text-brand-ink-muted" strokeWidth={2.2} /> : <span aria-hidden="true">⌄</span>}
    </button>
    {open && <div id={id} className="absolute left-0 top-full z-50 mt-2 w-[min(340px,calc(100vw-32px))] rounded-2xl border border-brand-border bg-white p-3 shadow-xl">
      <p className="mb-2 px-1 text-sm font-extrabold">Оберіть місто</p>
      <CitySelect inline cities={cities} value={cityLabel(city)} onChange={value => { selectCity(value); setOpen(false); button.current?.focus() }} />
      <p className="mt-2 px-1 text-[10px] leading-4 text-brand-ink-muted">{cities.length} міст. Радіус рахується від центру вибраного міста.</p>
    </div>}
  </div>
}
