import { Link } from 'react-router-dom'
import DiscoveryCityPicker from '@/components/DiscoveryCityPicker'
import { useAuth } from '@/contexts/AuthContext'
import { Icon } from '@/components/icons'
import BrandLogo from '@/components/BrandLogo'

interface Props {
  title?: string
  searchQuery?: string
  onSearchChange?: (value: string) => void
}

export default function TopBar({ title, searchQuery = '', onSearchChange }: Props) {
  const { profile, supaUser, loading } = useAuth()
  const isGuest = !loading && !supaUser

  return (
    <header className={`${title ? 'hidden lg:block' : ''} top-bar-surface sticky top-0 z-30 border-b backdrop-blur-xl lg:flex-none`}>
      <div className="mx-auto grid max-w-[1440px] grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-0.5 px-4 py-1 sm:px-6 lg:flex lg:h-12 lg:items-center lg:gap-4 lg:px-7 lg:py-0 xl:px-10">
        <div className="col-span-2 flex min-h-6 items-center justify-between lg:w-[190px] lg:flex-shrink-0">
          <DiscoveryCityPicker />
          <BrandLogo className="w-24 lg:hidden" />
        </div>

        {title ? <div className="min-w-0 flex-1 text-sm font-bold text-brand-ink">{title}</div> : <div id="search" className="top-search relative col-span-2 min-w-0 sm:col-span-1 lg:max-w-[560px] lg:flex-1">
          <Icon name="search" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-ink-muted" />
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => onSearchChange?.(event.target.value)}
            placeholder="Пошук події, місця або категорії"
            aria-label="Пошук подій"
            className="h-10 w-full rounded-xl border border-white/70 bg-white/85 pl-10 pr-3 text-[13px] font-medium text-brand-ink shadow-[inset_0_1px_2px_rgba(61,45,96,0.08)] outline-none transition placeholder:text-brand-ink-muted/80 focus:border-brand-accent focus:bg-white focus:ring-2 focus:ring-brand-accent/15"
          />
        </div>}

        <div className="hidden items-center gap-2 sm:flex lg:ml-auto">
          <button type="button" disabled title="Сповіщення з’являться незабаром" className="hidden h-9 w-9 cursor-not-allowed place-items-center rounded-xl text-brand-ink-muted opacity-55 sm:grid lg:h-11 lg:w-11" aria-label="Сповіщення — незабаром">
            <Icon name="bell" className="h-4.5 w-4.5" />
          </button>
          {isGuest ? <Link to="/welcome" className="hidden h-9 items-center rounded-xl bg-brand-accent px-3.5 text-xs font-extrabold text-white transition hover:bg-brand-accent-hover sm:inline-flex">Увійти</Link> : <Link to="/profile" aria-label="Мій профіль" title="Мій профіль" className="hidden h-9 w-9 overflow-hidden rounded-full bg-brand-accent-soft ring-2 ring-transparent transition hover:ring-brand-accent/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-accent sm:block">
            {profile?.avatar_url ? <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" /> : <span className="grid h-full w-full place-items-center text-xs font-bold text-brand-accent">{profile?.name?.charAt(0).toUpperCase() ?? 'П'}</span>}
          </Link>}
        </div>
      </div>
    </header>
  )
}
