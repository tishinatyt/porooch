// Only explicit local destinations may survive onboarding.
export function eventReturnPath(pathname: string): string {
  if (pathname === '/create') return '/create'
  return /^\/event\/[a-zA-Z0-9_-]+\/?$/.test(pathname) ? pathname.replace(/\/$/, '') : '/'
}

export function eventAuthRedirect(pathname: string, base: string, origin: string): string {
  const appBase = `${base.replace(/\/$/, '')}/`
  const route = pathname.startsWith(appBase) ? `/${pathname.slice(appBase.length)}` : '/'
  return new URL(`${appBase}${eventReturnPath(route).slice(1)}`, origin).toString()
}

/** After onboarding, stay on the page the person came for (a shared event, chat, create…); the welcome page leads to the feed. */
export function onboardingReturnPath(pathname: string, search = '') {
  return !pathname || pathname === '/' || /^\/welcome\/?$/.test(pathname) ? '/' : `${pathname}${search}`
}
