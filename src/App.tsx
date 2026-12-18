import { lazy, Suspense, useEffect } from 'react'
import { AdminProvider } from '@/contexts/AdminContext'
import { BrowserRouter, Navigate, Routes, Route, useLocation, useParams } from 'react-router-dom'
import { DiscoveryCityProvider } from '@/contexts/DiscoveryCityContext'
import { AuthProvider, useAuth } from '@/contexts/AuthContext'
import { markLandingSeen, showsGuestLanding, useLandingSeen } from '@/lib/landingSeen'
import ProtectedRoute from '@/components/ProtectedRoute'
import BottomNav from '@/components/BottomNav'
import HomeScreen from '@/pages/HomeScreen'
import ExternalEventDetail from '@/pages/ExternalEventDetail'
import AppSidebar from '@/components/AppSidebar'
import { UnreadMessagesProvider } from '@/contexts/UnreadMessagesContext'
import { ProfilePreviewProvider } from '@/contexts/ProfilePreviewContext'
import { MyEventsProvider } from '@/contexts/MyEventsContext'
import { trackPageView } from '@/lib/analytics'
import AppErrorBoundary from '@/components/AppErrorBoundary'

const Admin = lazy(() => import('@/pages/Admin'))
// Screens people reach after the feed load on demand, so the first visit downloads less.
const Profile = lazy(() => import('@/pages/Profile'))
const PublicProfile = lazy(() => import('@/pages/PublicProfile'))
const EventDetail = lazy(() => import('@/pages/EventDetail'))
const EventChat = lazy(() => import('@/pages/EventChat'))
const ExternalEventChat = lazy(() => import('@/pages/ExternalEventChat'))
const Chats = lazy(() => import('@/pages/Chats'))
const CreateEvent = lazy(() => import('@/pages/CreateEvent'))
const MyEvents = lazy(() => import('@/pages/MyEvents'))
const LegalPage = lazy(() => import('@/pages/LegalPage'))

// Open to everyone: the feed, afisha event pages and legal pages. Everything else asks to sign in first.
const PUBLIC_PATHS = [/^\/$/, /^\/event\/ingested\/[^/]+\/?$/, /^\/(privacy|terms)\/?$/]
export const isPublicPath = (pathname: string) => PUBLIC_PATHS.some(pattern => pattern.test(pathname))

function PageFallback() {
  return <div role="status" aria-label="Завантажуємо" className="flex min-h-[60vh] items-center justify-center"><span className="h-8 w-8 animate-spin rounded-full border-2 border-brand-accent border-t-transparent" /></div>
}

// Routes with their own full-screen bottom CTA — BottomNav would cover them
const HIDE_NAV_PATTERNS = [/^\/event\//]

/** «Шукаю компанію» для гостя: цей шлях просить увійти, а після входу повертає до списку на сторінці події. */
function AfishaCompanyRedirect() {
  const { id } = useParams<{ id: string }>()
  return <Navigate to={`/event/ingested/${id ?? ''}#company`} replace />
}

function RouteAnalytics() {
  const location = useLocation()

  useEffect(() => {
    trackPageView(`${window.location.pathname}${window.location.search}`)
  }, [location.pathname, location.search])

  return null
}

function AppLayout() {
  const { pathname, search } = useLocation()
  const { session, supaUser, profile, loading } = useAuth()
  const landingSeen = useLandingSeen()
  // Members with a finished profile go straight to the feed; a first-time visitor at the root gets the landing,
  // shown through onboarding so «Почати» carries on into sign-up without leaving the page.
  const memberReady = Boolean(session && (profile?.name?.trim().length ?? 0) >= 2 && profile?.avatar_url && profile.city?.trim() && supaUser?.user_metadata?.poruch_onboarding !== 'interests')
  const gateRoot = showsGuestLanding(pathname, search, landingSeen) && !memberReady
  useEffect(() => {
    if (pathname !== '/' || landingSeen || loading) return
    if (memberReady || new URLSearchParams(search).has('when')) markLandingSeen()
  }, [pathname, search, landingSeen, loading, memberReady])
  const isCreateEvent = pathname === '/create'
  const hideNav = isCreateEvent || HIDE_NAV_PATTERNS.some((re) => re.test(pathname))
  const isEventDetail = /^\/event\/(ingested\/)?[^/]+\/?$/.test(pathname)
  const isEventChat = /^\/event\/(ingested\/)?[^/]+\/chat\/?$/.test(pathname)
  const isEventEdit = /^\/event\/[^/]+\/edit$/.test(pathname)
  const showDesktopShell = !hideNav || isEventDetail || isEventChat || isEventEdit || isCreateEvent

  const shell = (
    <>
      {showDesktopShell && <AppSidebar />}
      <main className={showDesktopShell ? 'lg:pl-56 xl:pl-60' : ''}>
        <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route path="/" element={<HomeScreen />} />
          <Route path="/welcome" element={<Navigate to="/" replace />} />
          <Route path="/privacy" element={<LegalPage kind="privacy" />} />
          <Route path="/terms" element={<LegalPage kind="terms" />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/profile/:userId" element={<PublicProfile />} />
          <Route path="/chats" element={<Chats />} />
          <Route path="/event/:id" element={<EventDetail />} />
          <Route path="/event/:id/chat" element={<EventChat />} />
          <Route path="/event/ingested/:id" element={<ExternalEventDetail />} />
          <Route path="/event/ingested/:id/chat" element={<ExternalEventChat />} />
          <Route path="/event/ingested/:id/company" element={<AfishaCompanyRedirect />} />
          <Route path="/create" element={<CreateEvent />} />
          <Route path="/event/:eventId/edit" element={<CreateEvent />} />
          <Route path="/my-events" element={<MyEvents />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>
      </main>
      {!hideNav && <BottomNav />}
    </>
  )
  return isPublicPath(pathname) && !gateRoot ? shell : <ProtectedRoute>{shell}</ProtectedRoute>
}

export default function App() {
  return (
    <>
      <div className="app-fixed-background" aria-hidden="true" />
      <AppErrorBoundary>
      <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}>
        <RouteAnalytics />
        <AuthProvider>
          <AdminProvider>
            <Routes>
              <Route path="/admin" element={
                <Suspense fallback={<p role="status" className="p-8">Завантажуємо…</p>}>
                  <Admin />
                </Suspense>
              } />
              <Route path="*" element={
                <DiscoveryCityProvider>
                  <UnreadMessagesProvider>
                    <MyEventsProvider>
                      <ProfilePreviewProvider>
                        <AppLayout />
                      </ProfilePreviewProvider>
                    </MyEventsProvider>
                  </UnreadMessagesProvider>
                </DiscoveryCityProvider>
              } />
            </Routes>
          </AdminProvider>
        </AuthProvider>
      </BrowserRouter>
      </AppErrorBoundary>
    </>
  )
}
