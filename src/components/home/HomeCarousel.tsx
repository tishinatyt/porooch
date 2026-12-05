import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from '@/components/icons'

interface HomeCarouselProps {
  id: string
  label: string
  children: ReactNode
  className?: string
  showScrollControls?: boolean
  onReachEnd?: () => void
  resetKey?: string
}

export default function HomeCarousel({ id, label, children, className = '', showScrollControls = false, onReachEnd, resetKey }: HomeCarouselProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [canScrollUp, setCanScrollUp] = useState(false)
  const [canScrollDown, setCanScrollDown] = useState(false)
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(false)
  const requestedCountRef = useRef(-1)

  useLayoutEffect(() => {
    const element = scrollRef.current
    if (!element) return
    // Reset after the initial demo→server transition too: native scroll-snap
    // otherwise keeps the same demo element after real cards are prepended.
    // Page appends/realtime refreshes deliberately do not change resetKey.
    element.style.scrollSnapType = 'none'
    element.scrollLeft = 0
    element.scrollTop = 0
    requestedCountRef.current = -1
    const frame = window.requestAnimationFrame(() => {
      element.scrollLeft = 0
      element.scrollTop = 0
      element.style.scrollSnapType = ''
    })
    return () => { window.cancelAnimationFrame(frame); element.style.scrollSnapType = '' }
  }, [resetKey])

  const handleScroll = () => {
    const element = scrollRef.current
    if (!element || !onReachEnd) return
    const vertical = window.innerWidth >= 1024
    const viewport = vertical ? element.clientHeight : element.clientWidth
    const offset = vertical ? element.scrollTop : element.scrollLeft
    const extent = vertical ? element.scrollHeight : element.scrollWidth
    const count = element.children.length
    // One request per rendered page, even if several scroll events arrive
    // before React commits the next batch. Ignore zero-sized/hidden rails.
    if (viewport > 0 && offset > 0 && extent - offset - viewport <= 100 && requestedCountRef.current !== count) {
      requestedCountRef.current = count
      onReachEnd()
    }
  }

  // Load the next batch once the last card comes into view. Phones stack the cards and the page
  // scrolls, so the rail never reaches its own end; on desktop a short first page may not scroll
  // at all. The rail clips the card, so it only counts as visible inside the rail.
  useEffect(() => {
    const element = scrollRef.current
    const last = element?.lastElementChild
    if (!element || !last || !onReachEnd || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some(entry => entry.isIntersecting)) return
      const count = element.children.length
      if (requestedCountRef.current === count) return
      requestedCountRef.current = count
      onReachEnd()
    }, { rootMargin: '0px 0px 400px 0px' })
    observer.observe(last)
    return () => observer.disconnect()
  }, [children, onReachEnd])

  const updateScrollState = useCallback(() => {
    const element = scrollRef.current
    if (!element) return
    setCanScrollUp(element.scrollTop > 1)
    setCanScrollDown(element.scrollTop + element.clientHeight < element.scrollHeight - 1)
    // Mobile/tablet rail scrolls horizontally: show where the next cards are.
    setCanScrollLeft(element.scrollLeft > 8)
    setCanScrollRight(element.scrollLeft + element.clientWidth < element.scrollWidth - 8)
  }, [])

  useEffect(() => {
    const element = scrollRef.current
    if (!element || !showScrollControls) return
    updateScrollState()
    const observer = new ResizeObserver(updateScrollState)
    observer.observe(element)
    for (const child of Array.from(element.children)) observer.observe(child)
    element.addEventListener('scroll', updateScrollState, { passive: true })
    window.addEventListener('resize', updateScrollState)
    return () => {
      observer.disconnect()
      element.removeEventListener('scroll', updateScrollState)
      window.removeEventListener('resize', updateScrollState)
    }
  }, [children, showScrollControls, updateScrollState])

  const scrollOneCard = (direction: -1 | 1) => {
    const element = scrollRef.current
    const firstCard = element?.querySelector<HTMLElement>('[role="listitem"]')
    if (!element) return
    const gap = Number.parseFloat(getComputedStyle(element).rowGap) || 0
    const distance = firstCard ? firstCard.getBoundingClientRect().height + gap : element.clientHeight * 0.8
    element.scrollBy({ top: direction * distance, behavior: 'smooth' })
  }

  const scrollOneCardSideways = (direction: -1 | 1) => {
    const element = scrollRef.current
    if (!element) return
    const firstCard = element.querySelector<HTMLElement>('[role="listitem"]')
    const gap = Number.parseFloat(getComputedStyle(element).columnGap) || 0
    const distance = firstCard ? firstCard.getBoundingClientRect().width + gap : element.clientWidth * 0.85
    element.scrollBy({ left: direction * distance, behavior: 'smooth' })
  }

  return (
    <div className="relative min-w-0 max-w-full lg:min-h-0 lg:flex-1">
      <div
        ref={scrollRef}
        id={id}
        role="list"
        dir="ltr"
        aria-label={label}
        onScroll={handleScroll}
        data-home-carousel={id}
        className={`scrollbar-hide desktop-feed-scrollbar isolate flex min-w-0 max-w-full snap-x snap-mandatory items-stretch gap-3 overflow-x-auto overflow-y-hidden overscroll-x-contain pb-2 pr-4 [scroll-padding-inline:1px] [touch-action:pan-x_pan-y] [-webkit-overflow-scrolling:touch] lg:block lg:h-full lg:min-h-0 lg:snap-none lg:overflow-x-hidden lg:overflow-y-auto lg:overscroll-x-auto lg:overscroll-y-contain lg:pb-0 lg:pr-2 ${className}`}
      >
        {children}
      </div>
      {showScrollControls && canScrollRight && <div aria-hidden="true" data-scroll-hint="right" className="pointer-events-none absolute inset-y-0 right-0 z-10 w-14 bg-gradient-to-l from-[var(--carousel-fade,#ECE9F4)] to-transparent lg:hidden" />}
      {showScrollControls && canScrollRight && <button type="button" onClick={() => scrollOneCardSideways(1)} aria-label={`Гортати ${label} далі`} className="carousel-hint-next absolute right-1.5 top-1/2 z-20 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full border border-white/80 bg-white/95 text-brand-accent shadow-[0_6px_18px_rgba(62,44,105,0.22)] transition active:scale-95 lg:hidden"><Icon name="chevron" className="h-5 w-5" /></button>}
      {showScrollControls && canScrollLeft && <button type="button" onClick={() => scrollOneCardSideways(-1)} aria-label={`Гортати ${label} назад`} className="absolute left-1 top-1/2 z-20 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full border border-white/80 bg-white/80 text-brand-ink-soft shadow-[0_6px_18px_rgba(62,44,105,0.18)] transition active:scale-95 lg:hidden"><Icon name="chevron" className="h-5 w-5 rotate-180" /></button>}
      {/* Desktop: up/down sit in the feed's title row above the rail, clear of the cards. */}
      {showScrollControls && (canScrollUp || canScrollDown) && <div className="absolute -top-[27px] right-1 z-10 hidden gap-1 lg:flex">
        <button type="button" onClick={() => scrollOneCard(-1)} disabled={!canScrollUp} aria-label={`Прокрутити ${label} вгору`} className="grid h-6 w-6 place-items-center rounded-full border border-white/70 bg-white/75 text-brand-ink-soft shadow-sm transition hover:bg-white hover:text-brand-accent disabled:pointer-events-none disabled:opacity-35"><Icon name="chevron" className="h-3.5 w-3.5 -rotate-90" /></button>
        <button type="button" onClick={() => scrollOneCard(1)} disabled={!canScrollDown} aria-label={`Прокрутити ${label} вниз`} className="grid h-6 w-6 place-items-center rounded-full border border-white/70 bg-white/75 text-brand-ink-soft shadow-sm transition hover:bg-white hover:text-brand-accent disabled:pointer-events-none disabled:opacity-35"><Icon name="chevron" className="h-3.5 w-3.5 rotate-90" /></button>
      </div>}
    </div>
  )
}
