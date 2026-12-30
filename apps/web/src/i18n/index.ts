import { createInstance } from 'i18next'
import { initReactI18next } from 'react-i18next'
import { en } from './en.js'
import { zh } from './zh.js'

const resources = { zh: { translation: zh }, en: { translation: en } }
type Language = keyof typeof resources
export const languages: Record<Language, string> = { zh: '中文', en: 'English' }
const preferenceKey = 'traceroom:language'

function isLanguage(value: string): value is Language {
  return Object.hasOwn(resources, value)
}

export function resolveLanguage(saved: string | null, browser: readonly string[]): Language {
  if (saved && isLanguage(saved)) return saved
  for (const tag of browser) {
    const code = tag.toLowerCase().split('-')[0]
    if (code && isLanguage(code)) return code
  }
  return 'zh'
}

function initialLanguage(): Language {
  if (typeof window === 'undefined') return 'zh'
  let saved: string | null = null
  try {
    saved = window.localStorage.getItem(preferenceKey)
  } catch (error) {
    console.warn('Cannot read language preference', error)
  }
  return resolveLanguage(saved, window.navigator.languages)
}

export const i18n = createInstance()
i18n.on('languageChanged', (language) => {
  if (typeof document === 'undefined') return
  document.documentElement.lang = language === 'zh' ? 'zh-CN' : language
  document.title = i18n.t('app.title')
})

void i18n.use(initReactI18next).init({
  resources,
  lng: initialLanguage(),
  supportedLngs: Object.keys(resources),
  fallbackLng: 'zh',
  initAsync: false,
  interpolation: { escapeValue: false },
})

export function changeLanguage(language: string) {
  if (!isLanguage(language)) return
  void i18n.changeLanguage(language)
  try {
    window.localStorage.setItem(preferenceKey, language)
  } catch (error) {
    console.warn('Cannot save language preference', error)
  }
}
