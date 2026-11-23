export type Language = 'en' | 'de'

export type Localized = Record<Language, string>

/**
 * localStorage key that keeps the language hint hidden. Set when the hint is
 * dismissed and when a language is chosen explicitly: an explicit choice
 * outranks the browser language the hint is based on.
 */
export const LANG_HINT_DISMISSED_KEY = 'lang-hint-dismissed'

export function isGermanPath(pathname: string): boolean {
  return pathname === '/de' || pathname.startsWith('/de/')
}

export function languageFromPath(pathname: string): Language {
  return isGermanPath(pathname) ? 'de' : 'en'
}

export function withLocale(lang: Language, path: string): string {
  if (lang === 'en') return path
  return path === '/' ? '/de' : `/de${path}`
}

/** Pages whose slug differs between the languages, as [English, German]. */
const translatedPaths = [['/privacy', '/de/datenschutz']] as const

function switchLocalePrefix(path: string): string {
  if (isGermanPath(path)) {
    return path === '/de' ? '/' : path.replace(/^\/de\//, '/')
  }
  return path === '/' ? '/de' : `/de${path}`
}

function translatedPath(path: string): string | undefined {
  for (const [en, de] of translatedPaths) {
    if (path === en) return de
    if (path === de) return en
  }
  return undefined
}

export function switchLocalePath(pathname: string): string {
  const trailingSlash = pathname.length > 1 && pathname.endsWith('/')
  const path = trailingSlash ? pathname.slice(0, -1) : pathname
  const other = translatedPath(path) ?? switchLocalePrefix(path)
  return trailingSlash && other !== '/' ? `${other}/` : other
}
