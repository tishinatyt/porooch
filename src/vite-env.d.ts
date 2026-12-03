/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />
declare const __APP_BUILD_ID__: string

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string
  readonly VITE_SUPABASE_ANON_KEY: string
  readonly VITE_APP_URL: string
  readonly VITE_SHOW_DEMO_EVENTS?: string
  readonly VITE_GA_MEASUREMENT_ID?: string
  /** Public contact for data requests on /privacy and /terms. */
  readonly VITE_CONTACT_EMAIL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
