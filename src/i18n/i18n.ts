import cs from './cs.json'
import en from './en.json'

export type Locale = 'en' | 'cs'
export type TextKey = keyof typeof en

const TABLES: Record<Locale, Record<TextKey, string>> = { en, cs }
let locale: Locale = 'en'

export function setLocale(next: Locale): void {
  locale = next
  document.documentElement.lang = next
}

export function currentLocale(): Locale {
  return locale
}

/** Czech for Czech and Slovak browsers, English otherwise; `?lang=` wins. */
export function detectLocale(): Locale {
  const asked = new URLSearchParams(location.search).get('lang')
  if (asked === 'cs' || asked === 'en') return asked
  return /^(cs|sk)\b/i.test(navigator.language) ? 'cs' : 'en'
}

export function t(key: TextKey, values: Record<string, string | number> = {}): string {
  return TABLES[locale][key].replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ''))
}
