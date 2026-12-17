import { hasMapCoordinates } from '@/lib/mapVenues'
import { distanceFrom } from '@/lib/ingestedEvents'
import { useIngestedFeed } from '@/hooks/useIngestedFeed'
import { ingestText } from '@/lib/ingestText'
import { eventFeedText } from '@/lib/eventFeedText'
import { lazy, Suspense, useMemo, useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { useDiscoveryCity } from '@/contexts/DiscoveryCityContext'
import TopBar from '@/components/TopBar'
import DiscoveryCityPicker from '@/components/DiscoveryCityPicker'
import { ConsoleSearch } from '@/components/home/EventSearch'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { PersonalEventCard, PublicEventCard } from '@/components/home/HomeEventCards'
import { CategoryChips, FeedSwitch, RadiusPill, ResetFilters, ViewSwitch, type HomeFeedKind } from '@/components/home/HomeControls'
import HomeCarousel from '@/components/home/HomeCarousel'
import HomeBackgroundDecorations from '@/components/home/HomeBackgroundDecorations'
import type { PersonalEventData, PublicEventData } from '@/components/home/types'
import { getCityDemoEvents } from '@/components/home/demoEvents'
import { demoEventsEnabled } from '@/lib/demoEventsConfig'
import { useMyEventsContext } from '@/contexts/MyEventsContext'
import { eventCategoryLabel } from '@/components/home/eventLabels'
import { HomeInstallBanner } from '@/components/PwaInstall'
import WhenFilterBar from '@/components/home/WhenFilterBar'
import { WHEN_ALL, filterByWhen, parseWhenParam, whenEmptyLabel, whenParamValue, type WhenFilter } from '@/lib/whenFilter'
import { Link, useSearchParams } from 'react-router-dom'
import { afishaWeekCount, eventsLabel } from '@/lib/afishaCompany'

const DiscoveryMap = lazy(() => import('@/components/home/DiscoveryMap'))

// ── Constants ────────────────────────────────────────────────────────────────

const TABS = [
  { key: 'all',     label: 'Усі' },
  { key: 'cinema',  label: 'Кіно' },
  { key: 'theatre', label: 'Театр' },
  { key: 'bar',     label: 'Бар' },
  { key: 'sport',   label: 'Спорт' },
  { key: 'music',   label: 'Музика' },
  { key: 'food',    label: 'Їжа' },
  { key: 'games',   label: 'Ігри' },
  { key: 'walk',    label: 'Прогулянка' },
  { key: 'art',     label: 'Мистецтво' },
  { key: 'other',   label: 'Інше' },
]

const PAGE_SIZE = 10

const DEFAULT_RADIUS_KM = 5
const FEED_STORAGE_KEY = 'poruch:home-feed'

/** The feed a phone shows first: the viewer's last choice, otherwise the afisha. */
function storedFeed(): HomeFeedKind {
  try { return window.localStorage.getItem(FEED_STORAGE_KEY) === 'personal' ? 'personal' : 'public' } catch { return 'public' }
}
const RADIUS_OPTIONS = [
  { value: 1,  label: '1 км' },
  { value: 3,  label: '3 км' },
  { value: 5,  label: '5 км' },
  { value: 10, label: '10 км' },
  { value: 50, label: '50 км' },
]

// ── Helpers ───────────────────────────────────────────────────────────────────

function matchesSearch(event: Pick<PublicEventData, 'title' | 'category' | 'address_text' | 'organizer'>, query: string) {
  const normalized = query.trim().toLocaleLowerCase('uk-UA')
  if (!normalized) return true
  const category = eventCategoryLabel(event.category)
  return [event.title, category, event.address_text, event.organizer?.name ?? '']
    .some((value) => value.toLocaleLowerCase('uk-UA').includes(normalized))
}

function isEligible(event: PublicEventData, age: number | undefined, gender: string | undefined, viewerId: string | undefined) {
  // Audience restrictions apply to guests, never to the event organizer.
  if (viewerId && (event.organizer_id ?? event.organizer?.id) === viewerId) return true
  const ageMatches = !age || age < 1 || (age >= event.min_age && age <= event.max_age)
  const genderMatches = !gender || gender === 'any' || event.gender_filter === 'any' || event.gender_filter === gender
  return ageMatches && genderMatches
}

function sortDiscovery(left: PublicEventData, right: PublicEventData) {
  if (left.distance_km !== null && right.distance_km !== null && left.distance_km !== right.distance_km) {
    return left.distance_km - right.distance_km
  }
  if (left.distance_km !== null && right.distance_km === null) return -1
  if (left.distance_km === null && right.distance_km !== null) return 1
  return new Date(left.event_datetime).getTime() - new Date(right.event_datetime).getTime()
}

function asPersonalEvent(event: PublicEventData): PersonalEventData {
  return {
    video_path: event.video_path, video_poster_path: event.video_poster_path, video_duration_ms: event.video_duration_ms, video_updated_at: event.video_updated_at,
    eventId: event.id,
    organizer_id: event.organizer_id,
    title: event.title,
    category: event.category,
    address_text: event.address_text,
    event_datetime: event.event_datetime,
    created_at: event.created_at ?? event.event_datetime,
    min_age: event.min_age,
    max_age: event.max_age,
    gender_filter: event.gender_filter,
    cover_photo_url: event.cover_photo_url,
    max_participants: event.max_participants,
    organizer: event.organizer,
    participants: (event.participants ?? []).map((person) => ({ user_id: person.id, user: person })),
    participant_count: event.participant_count,
    distance_km: event.distance_km,
    join_mode: event.join_mode,
    is_public: event.is_public,
    description: event.description,
    isDemo: event.isDemo,
    participationStatus: event.participationStatus,
    pending_request_count: event.pending_request_count,
    bank_enabled: event.bank_enabled,
  }
}

/** First screen for someone without an account: what Poruch is, and one tap to join. The feed stays right below. */
/** Live «pulse» of the afisha: how many events this week; one tap filters the feeds to this week. */
function WeekPulse({ count, onPick, className = '' }: { count: number; onPick: () => void; className?: string }) {
  return <button type="button" onClick={onPick} title="Показати події цього тижня" className={`home-week-pulse inline-flex min-h-8 items-center gap-2 rounded-full border border-white/80 bg-white/80 px-3 text-[11px] font-extrabold text-brand-ink-soft shadow-[0_2px_8px_rgba(48,35,72,0.06)] transition hover:border-brand-accent/40 hover:text-brand-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-accent ${className}`}>
    <span aria-hidden="true" className="relative flex h-2 w-2 flex-none"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-50 motion-reduce:animate-none" /><span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" /></span>
    <span className="whitespace-nowrap">{eventsLabel(count)} в афіші цього тижня</span>
  </button>
}

function GuestWelcome({ cityName, weekCount }: { cityName: string; weekCount: number | null }) {
  const { signInWithGoogle } = useAuth()
  return <section aria-labelledby="guest-welcome-title" className="relative z-10 mx-4 mt-3 overflow-hidden rounded-[22px] bg-gradient-to-br from-brand-accent to-[#8b5cf6] px-4 py-3.5 text-white shadow-[0_18px_40px_-22px_rgba(104,70,255,0.9)] sm:mx-6 sm:px-5 sm:py-4 lg:mx-4 lg:mt-2.5 lg:py-2.5">
    <svg aria-hidden="true" viewBox="0 0 200 120" className="pointer-events-none absolute -right-6 -top-6 h-36 w-56 opacity-20"><circle cx="150" cy="40" r="46" fill="none" stroke="white" strokeWidth="2" strokeDasharray="5 8" /><circle cx="150" cy="40" r="18" fill="white" /></svg>
    <div className="relative flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <h2 id="guest-welcome-title" className="text-lg font-extrabold lg:text-base leading-tight tracking-[-0.02em]">Події та зустрічі поруч</h2>
        <p className="mt-1 max-w-xl text-[13px] leading-5 text-white/85 sm:text-sm lg:mt-0.5 lg:text-[13px]">{weekCount ? <><span className="font-extrabold text-white">{cityName}: {eventsLabel(weekCount)} в афіші цього тижня.</span> </> : 'Афіша — нижче. '}Профіль за хвилину — і можна шукати компанію на будь-яку подію.</p>
      </div>
      <div className="flex flex-none gap-2">
        <Link to="/welcome" className="inline-flex h-10 items-center rounded-xl bg-white px-4 text-[13px] font-extrabold text-brand-accent transition hover:bg-white/90 sm:h-11 sm:text-sm lg:h-9 lg:text-[13px]">Створити профіль</Link>
        <button type="button" onClick={() => { void signInWithGoogle() }} className="inline-flex h-10 items-center rounded-xl border border-white/40 px-4 text-white transition hover:bg-white/10 sm:h-11 lg:h-9"><span className="text-[13px] font-extrabold sm:text-sm lg:text-[13px]">Увійти з Google</span></button>
      </div>
    </div>
  </section>
}

/** Personal meetups are members-only; guests get an invitation instead of an empty rail. */
function GuestMeetupsInvite() {
  return <div className="rounded-2xl border border-dashed border-brand-border-strong bg-white px-4 py-6 text-center lg:flex-1">
    <p className="text-sm font-bold text-brand-ink">Зустрічі від людей поруч бачать учасники Poruch</p>
    <p className="mx-auto mt-1.5 max-w-xs text-xs leading-5 text-brand-ink-muted">Кава, прогулянки, настолки, спорт — з тими, хто поруч і вам підходить.</p>
    <Link to="/welcome" className="mt-3 inline-flex min-h-10 items-center rounded-xl bg-brand-accent px-4 text-xs font-extrabold text-white transition hover:bg-brand-accent-hover">Приєднатися</Link>
  </div>
}

/** Empty feed under a category, radius or search → one tap back to everything nearby. */
function FiltersReset({ onReset }: { onReset: () => void }) {
  return <><p className="mt-1.5 text-xs text-brand-ink-muted">Спробуйте іншу категорію або більший радіус.</p><button type="button" onClick={onReset} className="mt-3 inline-flex min-h-10 items-center rounded-xl border border-brand-border bg-white px-4 text-xs font-extrabold text-brand-accent transition hover:border-brand-accent/40 hover:bg-brand-accent-soft">Скинути фільтри</button></>
}

/** Empty period → one tap back to every date (the nearest events come first). */
function WhenReset({ onReset }: { onReset: () => void }) {
  return <button type="button" onClick={onReset} className="mt-3 inline-flex min-h-10 items-center rounded-xl border border-brand-border bg-white px-4 text-xs text-brand-accent transition hover:border-brand-accent/40 hover:bg-brand-accent-soft"><span className="text-xs font-extrabold">Показати найближчі події</span></button>
}

// ── HomeScreen ────────────────────────────────────────────────────────────────

export default function HomeScreen() {
  const { supaUser, profile, loading: authLoading } = useAuth()
  // Guests see the afisha and the map; personal meetups need an account (their data is members-only).
  const isGuest = !authLoading && !supaUser
  const { city } = useDiscoveryCity()
  const cityDemos = useMemo(() => demoEventsEnabled() ? getCityDemoEvents(city) : [], [city])
  const { pendingRequestCountByEvent } = useMyEventsContext()

  const [searchQuery, setSearchQuery] = useState('')
  const isDesktop = useMediaQuery('(min-width: 1024px)')
  const [selectedCategory, setSelectedCategory] = useState('all')
  const [publicPage, setPublicPage] = useState(1)
  const [personalPage, setPersonalPage] = useState(1)
  const [radiusKm, setRadiusKm] = useState(DEFAULT_RADIUS_KM)
  const [mobileFeed, setMobileFeedState] = useState<HomeFeedKind>(storedFeed)
  const setMobileFeed = (next: HomeFeedKind) => {
    setMobileFeedState(next)
    try { window.localStorage.setItem(FEED_STORAGE_KEY, next) } catch { /* private mode: keep it for this visit only */ }
  }
  const [viewMode, setViewMode] = useState<'feed' | 'map'>('feed')
  // Period lives in the address (?when=weekend), so a filtered feed can be shared as a link.
  const [searchParams, setSearchParams] = useSearchParams()
  const whenParam = searchParams.get('when')
  const when = useMemo(() => parseWhenParam(whenParam), [whenParam])
  const whenKey = whenParamValue(when) ?? 'all'
  const setWhen = useCallback((next: WhenFilter) => {
    setSearchParams(previous => {
      const params = new URLSearchParams(previous)
      const value = whenParamValue(next)
      if (value) params.set('when', value); else params.delete('when')
      return params
    }, { replace: true })
    setPublicPage(1); setPersonalPage(1)
  }, [setSearchParams])
  const byWhen = <T extends PublicEventData>(events: T[]) => filterByWhen(events, when)
  const externalFeed = useIngestedFeed(city.name, selectedCategory, searchQuery, viewMode === 'map' ? Infinity : publicPage * PAGE_SIZE)
  // The selected city controls the UI immediately, independently of network latency.
  const discoveryCenter = useMemo(() => ({ lat: city.lat, lng: city.lng }), [city.lat, city.lng])

  const [allDiscoveryEvents, setAllDiscoveryEvents] = useState<PublicEventData[]>([])
  const [membershipsReady, setMembershipsReady] = useState(false)
  const [loadedCityId, setLoadedCityId] = useState<string | null>(null)
  const discoveryRequestId = useRef(0)

  const [loadingDiscovery, setLoadingDiscovery] = useState(true)
  const [discoveryError, setDiscoveryError] = useState(false)
  const [newEventId, setNewEventId] = useState<string | null>(null)

  const fetchDiscoveryEvents = useCallback(async () => {
    if (!supaUser) {
      if (authLoading) return
      setAllDiscoveryEvents([]); setMembershipsReady(true); setLoadedCityId(city.id); setLoadingDiscovery(false); setDiscoveryError(false)
      return
    }
    if (city.centerAvailable === false) { setAllDiscoveryEvents([]); setMembershipsReady(true); setLoadedCityId(city.id); setLoadingDiscovery(false); setDiscoveryError(false); return }
    const requestId = ++discoveryRequestId.current
    setLoadingDiscovery(true)
    // Keep the last complete snapshot visible during same-city realtime refreshes.
    // loadedCityId still prevents displaying it in another city.
    setDiscoveryError(false)

    const geo = { lat: city.lat, lng: city.lng }
    const [nearbyResult, participationResult] = await Promise.all([
      supabase.rpc('events_nearby', { user_lat: geo.lat, user_lng: geo.lng, radius_km: 100 }),
      supabase.from('event_participants').select('event_id, status, role').eq('user_id', supaUser.id).in('status', ['joined', 'pending', 'rejected']),
    ])

    if (requestId !== discoveryRequestId.current) return

    if (nearbyResult.error || participationResult.error) {
      if (nearbyResult.error) {
        console.error('[fetchDiscoveryEvents] nearby error:', {
          code: nearbyResult.error.code,
          message: nearbyResult.error.message,
          details: nearbyResult.error.details,
          hint: nearbyResult.error.hint,
        })
      }
      if (participationResult.error) {
        console.error('[fetchDiscoveryEvents] participation error:', {
          code: participationResult.error.code,
          message: participationResult.error.message,
          details: participationResult.error.details,
          hint: participationResult.error.hint,
        })
      }
      setAllDiscoveryEvents([])
      setDiscoveryError(true)
      setLoadingDiscovery(false)
      return
    }

    const nearbyRows = (nearbyResult.data ?? []) as Record<string, unknown>[]
    const ids = nearbyRows.map((row) => row.id as string)
    if (import.meta.env?.DEV) {
      console.info('[Home discovery diagnostic] RPC returned', {
        count: nearbyRows.length,
        events: nearbyRows.map((row) => ({ id: row.id, title: row.title })),
      })
    }
    const typeById = new Map<string, { event_type: 'personal' | 'public'; join_mode: 'open' | 'approval'; is_public: boolean; bank_enabled: boolean; description?: string; video_path?: string; video_poster_path?: string; video_duration_ms?: number; video_updated_at?: string }>()

    if (ids.length > 0) {
      const { data: typeRows, error: typeError } = await supabase
        .from('events')
        .select('*')
        .in('id', ids)
      if (requestId !== discoveryRequestId.current) return
      if (typeError) {
        console.error('[fetchDiscoveryEvents] event type error:', {
          code: typeError.code,
          message: typeError.message,
          details: typeError.details,
          hint: typeError.hint,
        })
        setAllDiscoveryEvents([])
        setDiscoveryError(true)
        setLoadingDiscovery(false)
        return
      }
      for (const row of typeRows ?? []) {
        typeById.set(row.id, {
          event_type: (row.event_type ?? 'public') as 'personal' | 'public',
          join_mode: (row.join_mode ?? 'open') as 'open' | 'approval',
          is_public: row.is_public ?? true,
          bank_enabled: row.bank_enabled ?? false,
          description: row.description ?? undefined,
          video_path: row.video_path, video_poster_path: row.video_poster_path, video_duration_ms: row.video_duration_ms, video_updated_at: row.video_updated_at,
        })
      }
      if (import.meta.env?.DEV) {
        console.info('[Home discovery diagnostic] Metadata returned', {
          count: typeRows?.length ?? 0,
          events: (typeRows ?? []).map((row) => ({ id: row.id, event_type: row.event_type })),
        })
      }
    }

    const participantMembershipById = new Map(
      (participationResult.data ?? [])
        .filter((row) => row.role === 'participant')
        .map((row) => [row.event_id, row.status as 'pending' | 'joined' | 'rejected']),
    )
    setMembershipsReady(true)

    const events: PublicEventData[] = nearbyRows.map((row) => {
      const e = row as Record<string, unknown>
      const metadata = typeById.get(e.id as string)
      return {
        id: e.id,
        organizer_id: e.organizer_id,
        title: e.title,
        category: e.category,
        address_text: e.address_text,
        event_datetime: e.event_datetime,
        created_at: e.created_at,
        min_age: e.min_age,
        max_age: e.max_age,
        gender_filter: e.gender_filter,
        cover_photo_url: e.cover_photo_url,
        max_participants: e.max_participants,
        participant_count: e.participant_count ?? 0,
        distance_km: e.distance_km ?? null,
        location_lat: typeof e.location_lat === 'number' ? e.location_lat : null,
        location_lng: typeof e.location_lng === 'number' ? e.location_lng : null,
        organizer: (e.organizer ?? null) as PublicEventData['organizer'],
        event_type: metadata?.event_type ?? 'public',
        join_mode: metadata?.join_mode ?? 'open',
        is_public: metadata?.is_public ?? (e.is_public as boolean | undefined) ?? true,
        bank_enabled: metadata?.bank_enabled ?? false,
        description: metadata?.description ?? (e.description as string | undefined) ?? '',
        video_path: metadata?.video_path, video_poster_path: metadata?.video_poster_path, video_duration_ms: metadata?.video_duration_ms, video_updated_at: metadata?.video_updated_at,
        participationStatus: participantMembershipById.get(e.id as string),
      } as PublicEventData
    })
    events.sort(sortDiscovery)
    setAllDiscoveryEvents(events)
    setLoadedCityId(city.id)
    setLoadingDiscovery(false)
  }, [city.id, city.lat, city.lng, supaUser?.id, authLoading])

  useEffect(() => {
    setPublicPage(1)
    setPersonalPage(1)
    void fetchDiscoveryEvents()
    return () => { discoveryRequestId.current += 1 }
  }, [fetchDiscoveryEvents])

  // Re-fetch authoritative discovery data for inserts, edits/cancellation, and deletes.

  useEffect(() => {
    const channel = supabase
      .channel('events-discovery-feed')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'events' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const insertedId = (payload.new as { id?: string }).id
            if (insertedId) {
              setNewEventId(insertedId)
              setTimeout(() => setNewEventId(null), 3000)
            }
          }
          void fetchDiscoveryEvents()
        },
      )
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [fetchDiscoveryEvents])

  // ── Realtime: participant count changes ───────────────────────────────────

  useEffect(() => {
    const participantsChannel = supabase
      .channel('event-participants-feed')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'event_participants' },
        () => { void fetchDiscoveryEvents() },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'event_participants' },
        () => {
          void fetchDiscoveryEvents()
        },
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'event_participants' },
        () => {
          void fetchDiscoveryEvents()
        },
      )
      .subscribe()

    return () => { supabase.removeChannel(participantsChannel) }
  }, [fetchDiscoveryEvents])

  // ── Derived / filtered lists ───────────────────────────────────────────────

  const eligibleDiscovery = membershipsReady && loadedCityId === city.id ? byWhen(allDiscoveryEvents)
    .filter((event) => isEligible(event, profile?.age ?? undefined, profile?.gender ?? undefined, supaUser?.id))
    .filter((event) => event.distance_km === null || event.distance_km <= radiusKm)
    .filter((event) => matchesSearch(event, searchQuery)) : []

  // One category choice narrows every feed and the map, so the chips mean the same thing everywhere.
  const inCategory = (event: Pick<PublicEventData, 'category'>) => selectedCategory === 'all' || event.category === selectedCategory
  const realPersonalEvents = eligibleDiscovery
    .filter((event) => event.event_type === 'personal')
    .filter(inCategory)

  const whenDemos = byWhen(cityDemos)
  const personalDemoFallbacks = whenDemos.filter(event => event.event_type === 'personal' && inCategory(event) && matchesSearch(event, searchQuery))
  const personalEvents = [...realPersonalEvents, ...personalDemoFallbacks]
    .map((event) => ({ ...event, pending_request_count: pendingRequestCountByEvent[event.id] ?? 0 }))
    .map(asPersonalEvent)

  // The «this week» pulse counts what the week filter would show in the afisha: same city, category, search and radius.
  const weekCount = externalFeed.loaded && !externalFeed.error
    ? afishaWeekCount(externalFeed.all.map(event => ({ ...event, distance_km: city.centerAvailable === false ? null : distanceFrom(event, city.lat, city.lng) })).filter(event => event.distance_km === null || event.distance_km <= radiusKm))
    : null
  const showWeekPulse = Boolean(weekCount && when.key !== 'week' && viewMode === 'feed')
  const pickWeek = () => setWhen({ key: 'week' })

  const externalEvents = byWhen(externalFeed.rows).map(event => ({ ...event, distance_km: city.centerAvailable === false ? null : distanceFrom(event, city.lat, city.lng) })).filter(event => event.distance_km === null || event.distance_km <= radiusKm)

  const realPublic = eligibleDiscovery
    .filter((event) => event.event_type === 'public')
    .filter(inCategory)

  const mapEvents = [...externalEvents, ...eligibleDiscovery, ...whenDemos.filter(event => matchesSearch(event, searchQuery))].filter(inCategory)

  const demoFallbacks = whenDemos.filter(event => event.event_type === 'public' && inCategory(event) && matchesSearch(event, searchQuery))
  const filteredPublic = [...realPublic, ...externalEvents, ...demoFallbacks].sort(sortDiscovery)
    .map((event) => ({ ...event, pending_request_count: pendingRequestCountByEvent[event.id] ?? 0 }))

  useEffect(() => { setPublicPage(1); setPersonalPage(1) }, [radiusKm, searchQuery, whenKey, selectedCategory])

  const filtersActive = when.key !== 'all' || selectedCategory !== 'all' || radiusKm !== DEFAULT_RADIUS_KM || searchQuery.trim() !== ''
  const resetFilters = () => { setWhen(WHEN_ALL); setSelectedCategory('all'); setRadiusKm(DEFAULT_RADIUS_KM); setSearchQuery('') }

  const shownPersonal = personalEvents.slice(0, personalPage * PAGE_SIZE)
  const hasMorePersonal = personalEvents.length > personalPage * PAGE_SIZE
  const shownPublic = filteredPublic.slice(0, publicPage * PAGE_SIZE)
  const hasMorePublic = filteredPublic.length > publicPage * PAGE_SIZE || externalFeed.more

  useEffect(() => {
    if (!import.meta.env?.DEV || loadingDiscovery) return
    const afterEligibility = allDiscoveryEvents.filter((event) => isEligible(event, profile?.age ?? undefined, profile?.gender ?? undefined, supaUser?.id))
    const afterRadius = afterEligibility.filter((event) => event.distance_km === null || event.distance_km <= radiusKm)
    const afterSearch = afterRadius.filter((event) => matchesSearch(event, searchQuery))
    const summarize = (events: PublicEventData[]) => events.map(({ id, title }) => ({ id, title }))

    console.info('[Home discovery diagnostic] Filter counts', {
      rpcMapped: { count: allDiscoveryEvents.length, events: summarize(allDiscoveryEvents) },
      afterEligibility: { count: afterEligibility.length, events: summarize(afterEligibility) },
      afterRadius: { count: afterRadius.length, events: summarize(afterRadius) },
      afterSearch: { count: afterSearch.length, events: summarize(afterSearch) },
      finalPersonal: { count: realPersonalEvents.length, events: summarize(realPersonalEvents) },
      finalPublic: { count: realPublic.length, events: summarize(realPublic) },
    })
  }, [allDiscoveryEvents, loadingDiscovery, profile?.age, profile?.gender, radiusKm, realPersonalEvents, realPublic, searchQuery, supaUser?.id])

  // ── Render ─────────────────────────────────────────────────────────────────

  const radiusPill = <RadiusPill value={radiusKm} options={RADIUS_OPTIONS} onChange={setRadiusKm} />

  return (
    <>
      <title>{`Poruch — події та зустрічі: ${city.name}`}</title>
    <div className="home-screen relative isolate min-h-screen overflow-x-clip bg-home-bg pb-24 text-brand-ink lg:flex lg:overflow-hidden lg:h-screen lg:min-h-0 lg:flex-col lg:pb-0">
      <HomeBackgroundDecorations />
      {!isDesktop && <TopBar searchQuery={searchQuery} onSearchChange={setSearchQuery} />}
      {isGuest && <GuestWelcome cityName={city.name} weekCount={weekCount} />}
      {(!isGuest || isDesktop) && <HomeInstallBanner />}

      <div className="home-feeds-content relative z-10 mx-auto flex w-full max-w-[1440px] flex-col px-4 py-3 sm:px-6 sm:py-4 lg:min-h-0 lg:max-w-none lg:flex-1 lg:overflow-hidden lg:px-4 lg:pb-3 lg:pt-3 xl:px-4">
        {/* Filters read left to right as a sentence: when → how far → what, then how to look at the result.
            Desktop has no header: the city and the search move in here (where → when → what). */}
        <section className="home-filter-console home-toolbar" aria-label="Фільтри подій">
          {isDesktop && <DiscoveryCityPicker variant="pill" />}
          {isDesktop && radiusPill}
          <WhenFilterBar value={when} onChange={setWhen} />
          {filtersActive && <ResetFilters onReset={resetFilters} />}
          {!isDesktop && radiusPill}
          <ViewSwitch value={viewMode} onChange={setViewMode} />
          {isDesktop
            ? <div className="home-cats-row"><CategoryChips items={TABS} selected={selectedCategory} onSelect={setSelectedCategory} /><ConsoleSearch value={searchQuery} onChange={setSearchQuery} /></div>
            : <CategoryChips items={TABS} selected={selectedCategory} onSelect={setSelectedCategory} />}
        </section>
        {externalFeed.error && <p className="mb-2 text-xs text-brand-ink-muted">{ingestText.externalError} <button type="button" className="min-h-11 px-2 underline" onClick={externalFeed.retry}>{ingestText.refresh}</button></p>}
        {loadingDiscovery && <p role="status" className="mb-2 text-xs text-brand-ink-muted">Оновлюємо події: {city.name}…</p>}
        {discoveryError && <p role="alert" className="mb-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">Не вдалося завантажити події. Спробуйте ще раз. <button type="button" onClick={() => void fetchDiscoveryEvents()} className="font-bold underline">Повторити</button></p>}

        {viewMode === 'feed' && <FeedSwitch value={mobileFeed} onChange={setMobileFeed} counts={{ public: loadingDiscovery ? null : filteredPublic.length, personal: loadingDiscovery ? null : personalEvents.length }} />}
        {viewMode === 'feed' ? <div className="home-feeds-grid grid min-w-0 flex-1 grid-cols-1 items-start gap-6 sm:gap-7 lg:min-h-0 lg:grid-cols-[minmax(0,0.6fr)_minmax(280px,0.4fr)] lg:items-stretch lg:gap-2 xl:grid-cols-[minmax(0,0.6fr)_minmax(340px,0.4fr)] xl:gap-2.5">
          <section aria-labelledby="public-feed-title" data-mobile-active={mobileFeed === 'public'} className="home-feed-section min-w-0 rounded-[24px] border border-[#dcc7bb] bg-[#f4e6de] [--carousel-fade:#f4e6de] p-2 shadow-[0_10px_30px_rgba(91,61,44,0.08)] sm:p-3 sm:pb-1 lg:flex lg:min-h-0 lg:flex-col lg:rounded-[20px] lg:p-2 lg:pt-1.5">
            <div className="home-feed-heading mb-2 flex flex-none items-center gap-1.5 px-1 lg:mb-1.5">
              <h2 id="public-feed-title" className="whitespace-nowrap text-sm font-extrabold tracking-[-0.02em] text-brand-ink lg:text-[13px]">{eventFeedText.public.title}</h2>
              {!loadingDiscovery && <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full border border-white/70 bg-white/75 px-1.5 text-[10px] font-bold tabular-nums text-brand-ink-muted" aria-label={`${filteredPublic.length} подій у стрічці «${eventFeedText.public.title}»`}>{filteredPublic.length}</span>}
              {showWeekPulse && <WeekPulse count={weekCount!} onPick={pickWeek} className="ml-auto min-h-6 px-2.5 text-[10px] lg:mr-[58px]" />}
            </div>
            {showWeekPulse && <div className="mb-2 sm:hidden"><WeekPulse count={weekCount!} onPick={pickWeek} /></div>}
            {loadingDiscovery && shownPublic.length === 0 && <HomeCarousel id="public-events-loading" label={eventFeedText.public.loading} className="lg:space-y-2">{[1, 2, 3, 4].map((item) => <div role="listitem" key={item} className="h-72 w-[88%] flex-none snap-start animate-pulse rounded-2xl border border-brand-border bg-white min-[420px]:w-[86%] sm:w-[46%] md:w-[44%] lg:h-36 lg:w-auto" />)}</HomeCarousel>}
            {!loadingDiscovery && shownPublic.length === 0 && <div className="rounded-2xl border border-dashed border-brand-border-strong bg-white px-4 py-6 text-center lg:flex-1"><p className="text-sm font-bold text-brand-ink">{discoveryError ? 'Не вдалося завантажити події.' : when.key !== 'all' ? `Поки нічого ${whenEmptyLabel(when)}` : eventFeedText.public.empty}</p>{!discoveryError && when.key !== 'all' && <WhenReset onReset={() => setWhen(WHEN_ALL)} />}{!discoveryError && when.key === 'all' && filtersActive && <FiltersReset onReset={resetFilters} />}</div>}
            {shownPublic.length > 0 && <HomeCarousel key={`${city.id}:${selectedCategory}:${radiusKm}:${searchQuery}:${whenKey}`} resetKey={loadedCityId === city.id ? 'loaded' : 'pending'} id="public-events-carousel" label={eventFeedText.public.title} showScrollControls onReachEnd={hasMorePublic ? () => setPublicPage(page => page + 1) : undefined} className="gap-3.5 lg:space-y-2">{shownPublic.map((event) => <div role="listitem" key={event.id} className="w-[88%] flex-none snap-start [scroll-snap-stop:always] min-[420px]:w-[86%] sm:w-[46%] md:w-[44%] lg:w-auto"><PublicEventCard event={event} isNew={event.id === newEventId} isOrganizer={Boolean(supaUser?.id && (event.organizer_id ?? event.organizer?.id) === supaUser.id)} /></div>)}</HomeCarousel>}

            {hasMorePublic && <button type="button" onClick={() => setPublicPage((page) => page + 1)} className="home-feed-more mt-4 w-full lg:hidden rounded-xl border border-brand-border bg-white py-3 text-sm font-bold text-brand-ink-soft transition hover:border-brand-border-strong hover:bg-brand-surface-muted">{eventFeedText.public.more} {externalFeed.more ? '' : `(${filteredPublic.length - shownPublic.length})`}</button>}
          </section>

          <section aria-labelledby="personal-feed-title" data-mobile-active={mobileFeed === 'personal'} className="home-feed-section min-w-0 rounded-[24px] border border-[#c5badc] bg-[#e4def1] [--carousel-fade:#e4def1] p-2 shadow-[0_10px_30px_rgba(61,45,96,0.09)] sm:p-3 sm:pb-1 lg:flex lg:min-h-0 lg:flex-col lg:rounded-[20px] lg:p-2 lg:pt-1.5">
            <div className="home-feed-heading mb-2 flex flex-none items-center gap-1.5 px-1 lg:mb-1.5">
              <h1 id="personal-feed-title" className="whitespace-nowrap text-sm font-extrabold tracking-[-0.02em] text-brand-ink lg:text-[13px]">{eventFeedText.personal.title}</h1>
              {!loadingDiscovery && <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full border border-white/70 bg-white/75 px-1.5 text-[10px] font-bold tabular-nums text-brand-ink-muted" aria-label={`${personalEvents.length} подій у стрічці «${eventFeedText.personal.title}»`}>{personalEvents.length}</span>}
            </div>
            {loadingDiscovery && personalEvents.length === 0 && <HomeCarousel id="personal-events-loading" label={eventFeedText.personal.loading} className="lg:space-y-2">{[1, 2, 3].map((item) => <div role="listitem" key={item} className="h-56 w-[88%] flex-none snap-start animate-pulse rounded-2xl border border-brand-border bg-white min-[420px]:w-[86%] sm:w-[46%] md:w-[44%] lg:h-44 lg:w-auto" />)}</HomeCarousel>}
            {!loadingDiscovery && personalEvents.length === 0 && isGuest && <GuestMeetupsInvite />}
            {!loadingDiscovery && personalEvents.length === 0 && !isGuest && (
              <div className="rounded-2xl border border-dashed border-brand-border-strong bg-white px-4 py-6 text-center lg:flex-1"><p className="text-sm font-bold text-brand-ink">{discoveryError ? 'Не вдалося завантажити події.' : when.key !== 'all' ? `Поки нічого ${whenEmptyLabel(when)}` : eventFeedText.personal.empty}</p>{!discoveryError && when.key !== 'all' && <WhenReset onReset={() => setWhen(WHEN_ALL)} />}{!discoveryError && when.key === 'all' && filtersActive && <FiltersReset onReset={resetFilters} />}</div>
            )}
            {personalEvents.length > 0 && <HomeCarousel key={`${city.id}:${selectedCategory}:${radiusKm}:${searchQuery}:${whenKey}`} resetKey={loadedCityId === city.id ? 'loaded' : 'pending'} id="personal-events-carousel" label={eventFeedText.personal.title} showScrollControls onReachEnd={hasMorePersonal ? () => setPersonalPage(page => page + 1) : undefined} className="gap-3.5 lg:space-y-2">{shownPersonal.map((event) => <div role="listitem" key={event.eventId} className="w-[88%] flex-none snap-start [scroll-snap-stop:always] min-[420px]:w-[86%] sm:w-[46%] md:w-[44%] lg:w-auto"><PersonalEventCard event={event} isOrganizer={Boolean(supaUser?.id && (event.organizer_id ?? event.organizer?.id) === supaUser.id)} /></div>)}</HomeCarousel>}

            {hasMorePersonal && <button type="button" onClick={() => setPersonalPage(page => page + 1)} className="home-feed-more mt-2 min-h-10 w-full lg:hidden rounded-xl border border-brand-border bg-white px-3 text-xs font-bold text-brand-ink-soft">{eventFeedText.personal.more} ({personalEvents.length - shownPersonal.length})</button>}
          </section>

        </div> : <section className="flex min-h-[520px] min-w-0 flex-1 flex-col rounded-[24px] border border-brand-border bg-white/75 p-2 shadow-[0_10px_30px_rgba(61,45,96,0.09)] sm:p-3 lg:min-h-0">
          <div className="mb-2 flex flex-none flex-col gap-2 px-1 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-extrabold tracking-[-0.02em] text-brand-ink">Події на карті</h1>
              {!loadingDiscovery && <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-accent-soft px-1.5 text-[10px] font-bold tabular-nums text-brand-accent">{mapEvents.filter(hasMapCoordinates).length}</span>}
            </div>
          </div>
          {city.centerAvailable === false ? <p className="p-4 text-sm">{ingestText.centerUnavailable}</p> : <Suspense fallback={<div className="min-h-[430px] flex-1 animate-pulse rounded-2xl bg-brand-surface-muted lg:min-h-0" />}><DiscoveryMap events={mapEvents} center={discoveryCenter} /></Suspense>}
        </section>}
      </div>
    </div>
    </>
  )
}
