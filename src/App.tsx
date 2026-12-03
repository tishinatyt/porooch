import { lazy, Suspense, useEffect } from 'react'
import { AdminProvider } from '@/contexts/AdminContext'
import { BrowserRouter, Navigate, Routes, Route, useLocation } from 'react-router-dom'
import { DiscoveryCityProvider } from '@/contexts/DiscoveryCityContext'
import { AuthProvider } from '@/contexts/AuthContext'
import ProtectedRoute from '@/components/ProtectedRoute'
import BottomNav from '@/components/BottomNav'
import HomeScreen from '@/pages/HomeScreen'
import Profile from '@/pages/Profile'
import EventDetail from '@/pages/EventDetail'
import EventChat from '@/pages/EventChat'
import ExternalEventDetail from '@/pages/ExternalEventDetail'
import ExternalEventChat from '@/pages/ExternalEventChat'
import Chats from '@/pages/Chats'
import CreateEvent from '@/pages/CreateEvent'
import AppSidebar from '@/components/AppSidebar'
import MyEvents from '@/pages/MyEvents'
import { UnreadMessagesProvider } from '@/contexts/UnreadMessagesContext'
import { ProfilePreviewProvider } from '@/contexts/ProfilePreviewContext'
import { MyEventsProvider } from '@/contexts/MyEventsContext'
import PublicProfile from '@/pages/PublicProfile'
import { trackPageView } from '@/lib/analytics'
import AppErrorBoundary from '@/components/AppErrorBoundary'

const Admin = lazy(() => import('@/pages/Admin'))

// Routes with their own full-screen bottom CTA — BottomNav would cover them
const HIDE_NAV_PATTERNS = [/^\/event\//]

function RouteAnalytics() {
  const location = useLocation()

  useEffect(() => {
    trackPageView(`${window.location.pathname}${window.location.search}`)
  }, [location.pathname, location.search])

  return null
}

function AppLayout() {
  const { pathname } = useLocation()
  const isCreateEvent = pathname === '/create'
  const hideNav = isCreateEvent || HIDE_NAV_PATTERNS.some((re) => re.test(pathname))
  const isEventDetail = /^\/event\/(ingested\/)?[^/]+$/.test(pathname)
  const isEventChat = /^\/event\/(ingested\/)?[^/]+\/chat$/.test(pathname)
  const isEventEdit = /^\/event\/[^/]+\/edit$/.test(pathname)
  const showDesktopShell = !hideNav || isEventDetail || isEventChat || isEventEdit || isCreateEvent

  return (
    <>
      {showDesktopShell && <AppSidebar />}
      <main className={showDesktopShell ? 'lg:pl-56 xl:pl-60' : ''}>
        <Routes>
          <Route path="/" element={<HomeScreen />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/profile/:userId" element={<PublicProfile />} />
          <Route path="/chats" element={<Chats />} />
          <Route path="/event/:id" element={<EventDetail />} />
          <Route path="/event/:id/chat" element={<EventChat />} />
          <Route path="/event/ingested/:id" element={<ExternalEventDetail />} />
          <Route path="/event/ingested/:id/chat" element={<ExternalEventChat />} />
          <Route path="/create" element={<CreateEvent />} />
          <Route path="/event/:eventId/edit" element={<CreateEvent />} />
          <Route path="/my-events" element={<MyEvents />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      {!hideNav && <BottomNav />}
    </>
  )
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
                  <ProtectedRoute>
                    <UnreadMessagesProvider>
                      <MyEventsProvider>
                        <ProfilePreviewProvider>
                          <AppLayout />
                        </ProfilePreviewProvider>
                      </MyEventsProvider>
                    </UnreadMessagesProvider>
                  </ProtectedRoute>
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
