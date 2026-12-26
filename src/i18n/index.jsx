import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { englishTranslations } from './translations'

export const LANGUAGE_STORAGE_KEY = 'dca-tracker-language'

export function normalizeLanguage(value) {
  return value === 'en-US' ? 'en-US' : 'zh-CN'
}

export function readStoredLanguage() {
  if (typeof window === 'undefined') return 'zh-CN'
  try {
    return normalizeLanguage(window.localStorage.getItem(LANGUAGE_STORAGE_KEY))
  } catch {
    return 'zh-CN'
  }
}

function writeStoredLanguage(language) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language)
  } catch {
    // Ignore storage access errors and keep the in-memory language state.
  }
}

export function translate(language, source, params = {}) {
  const normalized = normalizeLanguage(language)
  const template = normalized === 'en-US' ? englishTranslations[source] ?? source : source
  return String(template).replace(/\{(\w+)\}/g, (_, key) => String(params[key] ?? `{${key}}`))
}

const I18nContext = createContext(null)

export function I18nProvider({ children }) {
  const [language, setLanguageState] = useState(() => readStoredLanguage())

  const setLanguage = useCallback((nextLanguage) => setLanguageState(normalizeLanguage(nextLanguage)), [])

  useEffect(() => {
    writeStoredLanguage(language)
    document.documentElement.lang = language
  }, [language])

  const value = useMemo(() => ({
    language,
    setLanguage,
    t: (source, params) => translate(language, source, params),
  }), [language, setLanguage])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n() {
  const context = useContext(I18nContext)
  if (!context) {
    return { language: 'zh-CN', setLanguage: () => {}, t: (source, params) => translate('zh-CN', source, params) }
  }
  return context
}
