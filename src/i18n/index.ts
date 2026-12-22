import dayjs from 'dayjs'
import i18n, { BackendModule, LanguageDetectorModule } from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from './locales/en'

// English is the fallback and always bundled; other languages load when used.
const languages = {
  ar: { load: () => import('./locales/ar'), name: 'العربية' },
  de: { load: () => import('./locales/de'), name: 'Deutsch' },
  en: { load: async () => ({ default: en }), name: 'English' },
  es: { load: () => import('./locales/es'), name: 'Español' },
  fa: { load: () => import('./locales/fa'), name: 'فارسی' },
  fr: { load: () => import('./locales/fr'), name: 'Français' },
  hi: { load: () => import('./locales/hi'), name: 'हिन्दी' },
  hu: { load: () => import('./locales/hu'), name: 'Magyar' },
  it: { load: () => import('./locales/it'), name: 'Italiano' },
  ja: { load: () => import('./locales/ja'), name: '日本語' },
  ko: { load: () => import('./locales/ko'), name: '한국어' },
  pl: { load: () => import('./locales/pl'), name: 'Polski' },
  'pt-BR': { load: () => import('./locales/pt-BR'), name: 'Português (Brasil)' },
  'pt-PT': { load: () => import('./locales/pt-PT'), name: 'Português (Portugal)' },
  ru: { load: () => import('./locales/ru'), name: 'Русский' },
  th: { load: () => import('./locales/th'), name: 'ไทย' },
  tr: { load: () => import('./locales/tr'), name: 'Türkçe' },
  zh: { load: () => import('./locales/zh'), name: '简体中文' },
  'zh-TW': { load: () => import('./locales/zh-TW'), name: '繁體中文' }
} as const

export type TLanguage = keyof typeof languages
const supportedLanguages = Object.keys(languages) as TLanguage[]
export const LocalizedLanguageNames: { [key in TLanguage]?: string } = Object.fromEntries(
  supportedLanguages.map((lang) => [lang, languages[lang].name])
)

const localeBackend: BackendModule = {
  type: 'backend',
  init: () => {},
  read: (lang, _namespace, callback) => {
    const language = languages[lang as TLanguage]
    if (!language) {
      callback(new Error(`Unsupported language: ${lang}`), false)
      return
    }
    language.load().then(
      ({ default: locale }) => callback(null, locale.translation),
      (error) => callback(error, false)
    )
  }
}

const RTL_LANGUAGES: readonly TLanguage[] = ['ar', 'fa']

export function isRTL(lang: string | undefined | null): boolean {
  if (!lang) return false
  const base = lang.split('-')[0]
  return (RTL_LANGUAGES as readonly string[]).includes(base)
}

function applyDocumentDirection(lang: string | undefined) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.dir = isRTL(lang) ? 'rtl' : 'ltr'
  if (lang) root.lang = lang
}

const LANGUAGE_STORAGE_KEY = 'i18nextLng'

function readStoredLanguage() {
  try {
    return window.localStorage.getItem(LANGUAGE_STORAGE_KEY)
  } catch {
    return null
  }
}

function toSupportedLanguage(lng: string): TLanguage {
  if (lng.startsWith('zh')) {
    return ['zh', 'zh-CN', 'zh-SG'].includes(lng) ? 'zh' : 'zh-TW'
  }
  return supportedLanguages.find((supported) => lng.startsWith(supported)) ?? 'en'
}

/** An explicit `?lng=`, then the language used last, then the browser's. */
const languageDetector: LanguageDetectorModule = {
  type: 'languageDetector',
  detect: () => {
    if (typeof window === 'undefined') return 'en'
    const lng =
      new URLSearchParams(window.location.search).get('lng') ||
      readStoredLanguage() ||
      window.navigator.language
    return toSupportedLanguage(lng || 'en')
  },
  cacheUserLanguage: (lng) => {
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lng)
    } catch {
      // Storage is full or blocked; the language still applies to this session.
    }
  }
}

export const i18nReady = i18n
  .use(languageDetector)
  .use(localeBackend)
  .use(initReactI18next)
  .init({
    fallbackLng: 'en',
    resources: { en },
    partialBundledLanguages: true,
    // Otherwise pt-BR would also request a "pt" locale that doesn't exist.
    load: 'currentOnly',
    initAsync: false,
    react: { useSuspense: false },
    interpolation: {
      escapeValue: false // react already safes from xss
    }
  })
  .then(() => applyDocumentDirection(i18n.resolvedLanguage ?? i18n.language))

i18n.on('languageChanged', (lang) => applyDocumentDirection(lang))

i18n.services.formatter?.add('date', (timestamp, lng) => {
  switch (lng) {
    case 'zh':
    case 'zh-TW':
    case 'ja':
      return dayjs(timestamp).format('YYYY年MM月DD日')
    case 'pl':
    case 'de':
    case 'ru':
    case 'tr':
      return dayjs(timestamp).format('DD.MM.YYYY')
    case 'fa':
    case 'hu':
      return dayjs(timestamp).format('YYYY/MM/DD')
    case 'it':
    case 'es':
    case 'fr':
    case 'pt-BR':
    case 'pt-PT':
    case 'ar':
    case 'hi':
    case 'th':
      return dayjs(timestamp).format('DD/MM/YYYY')
    case 'ko':
      return dayjs(timestamp).format('YYYY년 MM월 DD일')
    default:
      return dayjs(timestamp).format('MMM D, YYYY')
  }
})

i18n.services.formatter?.add('date_short', (timestamp, lng) => {
  switch (lng) {
    case 'zh':
    case 'zh-TW':
    case 'ja':
      return dayjs(timestamp).format('MM月DD日')
    case 'pl':
    case 'de':
    case 'ru':
    case 'tr':
      return dayjs(timestamp).format('DD.MM')
    case 'fa':
    case 'hu':
      return dayjs(timestamp).format('MM/DD')
    case 'it':
    case 'es':
    case 'fr':
    case 'pt-BR':
    case 'pt-PT':
    case 'ar':
    case 'hi':
    case 'th':
      return dayjs(timestamp).format('DD/MM')
    case 'ko':
      return dayjs(timestamp).format('MM월 DD일')
    default:
      return dayjs(timestamp).format('MMM D')
  }
})

export default i18n
