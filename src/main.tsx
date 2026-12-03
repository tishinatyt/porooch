import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerPwaUpdates } from '@/lib/pwaUpdates'
import './index.css'
import App from './App'
import { initializeAnalytics } from '@/lib/analytics'
import { initializePwaInstallPrompt } from '@/lib/pwaInstallPrompt'
import { reloadForNewRelease } from '@/components/AppErrorBoundary'
import { initErrorReporting } from '@/lib/errorReporting'
import { supabase } from '@/lib/supabase'

// Older builds cached authenticated Supabase GET responses. Remove that cache
// before rendering so sessions on shared devices cannot receive stale data.
if ('caches' in window) void window.caches.delete('supabase-cache')

initializeAnalytics()
if (import.meta.env.PROD) initErrorReporting(supabase)

// After a deploy the previous release's lazy files are gone; an open tab reloads once to pick up the new one.
window.addEventListener('vite:preloadError', event => { if (reloadForNewRelease()) event.preventDefault() })
initializePwaInstallPrompt()

if (import.meta.env.PROD) void registerPwaUpdates(__APP_BUILD_ID__, import.meta.env.BASE_URL)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
