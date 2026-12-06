import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import DiscoveryCityPicker from '@/components/DiscoveryCityPicker'
import { useAuth } from '@/contexts/AuthContext'
import { Icon } from '@/components/icons'
import BrandLogo from '@/components/BrandLogo'
import { BarSearchField, useSearchToggle } from '@/components/home/EventSearch'

interface Props {
  title?: string
  searchQuery?: string
  onSearchChange?: (value: string) => void
}

export default function TopBar({ title, searchQuery = '', onSearchChange }: Props) {
  const { profile, supaUser, loading } = useAuth()
  const isGuest = !loading && !supaUser
  const search = useSearchToggle(searchQuery)
  const searching = !title && search.expanded
  const searchButton = useRef<HTMLButtonElement>(null)
  const wasSearching = useRef(searching)
  useEffect(() => {
    if (wasSearching.current && !searching) searchButton.current?.focus()
    wasSearching.current = searching
  }, [searching])

  const account = isGuest
    ? <Link to="/welcome" className="hidden h-9 flex-none items-center rounded-xl bg-brand-accent px-3.5 text-xs font-extrabold text-white transition hover:bg-brand-accent-hover sm:inline-flex">Увійти</Link>
    : <Link to="/profile" aria-label="Мій профіль" title="Мій профіль" className="hidden h-9 w-9 flex-none overflow-hidden rounded-full bg-brand-accent-soft ring-2 ring-transparent transition hover:ring-brand-accent/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-accent sm:block">
      {profile?.avatar_url ? <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" /> : <span className="grid h-full w-full place-items-center text-xs font-bold text-brand-accent">{profile?.name?.charAt(0).toUpperCase() ?? 'П'}</span>}
    </Link>

  // Pages with a title show the header on desktop only. The home feed shows it on phones and
  // tablets as one slim row; on desktop the city and the search live in the filter console.
  if (title) {
    return <header className="top-bar-surface sticky top-0 z-30 hidden border-b backdrop-blur-xl lg:block lg:flex-none">
      <div className="mx-auto flex h-12 max-w-[1440px] items-center gap-4 px-7 xl:px-10">
        <div className="w-[190px] flex-shrink-0"><DiscoveryCityPicker /></div>
        <div className="min-w-0 flex-1 truncate text-sm font-bold text-brand-ink">{title}</div>
        {account}
      </div>
    </header>
  }

  return <header className="top-bar-surface sticky top-0 z-30 border-b backdrop-blur-xl">
    <div className="mx-auto flex h-12 max-w-[1440px] items-center gap-2 px-4 sm:px-6">
      {searching ? <BarSearchField value={searchQuery} onChange={value => onSearchChange?.(value)} onClose={search.close} /> : <>
        <DiscoveryCityPicker />
        <BrandLogo className="w-24 flex-none" />
        <button ref={searchButton} type="button" onClick={search.open} aria-label="Пошук подій" aria-expanded={false} title="Пошук подій" className="grid h-10 w-10 flex-none place-items-center rounded-xl text-brand-ink-soft transition hover:bg-white/60 hover:text-brand-ink focus-visible:outline-2 focus-visible:outline-brand-accent">
          <Icon name="search" className="h-5 w-5" />
        </button>
      </>}
      {account}
    </div>
  </header>
}
