import { computed, readonly, ref } from 'vue'

import {
  DEFAULT_LOCALE,
  LOCALE_STORAGE_KEY,
  messages,
  NUMBER_LOCALES,
  SUPPORTED_LOCALES,
} from '../i18n/messages'

const localeCodes = new Set(SUPPORTED_LOCALES.map(({ code }) => code))

function readStoredLocale() {
  if (typeof localStorage === 'undefined') return DEFAULT_LOCALE

  try {
    const storedLocale = localStorage.getItem(LOCALE_STORAGE_KEY)
    return localeCodes.has(storedLocale) ? storedLocale : DEFAULT_LOCALE
  } catch {
    return DEFAULT_LOCALE
  }
}

const locale = ref(readStoredLocale())

function updateDocumentLanguage(nextLocale) {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = nextLocale
  }
}

function findMessage(targetLocale, key) {
  return key.split('.').reduce((value, segment) => value?.[segment], messages[targetLocale])
}

function interpolate(message, params) {
  return message.replace(/\{([^{}]+)\}/g, (match, name) =>
    Object.hasOwn(params, name) ? String(params[name]) : match,
  )
}

export function setLocale(nextLocale) {
  if (!localeCodes.has(nextLocale)) return false

  locale.value = nextLocale
  updateDocumentLanguage(nextLocale)

  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, nextLocale)
    } catch {
      // The language still changes for this session when browser storage is unavailable.
    }
  }

  return true
}

export function translate(key, params = {}) {
  const localizedMessage = findMessage(locale.value, key)
  const fallbackMessage = findMessage(DEFAULT_LOCALE, key)
  const message = typeof localizedMessage === 'string' ? localizedMessage : fallbackMessage

  return typeof message === 'string' ? interpolate(message, params) : key
}

const numberLocale = computed(() => NUMBER_LOCALES[locale.value] ?? NUMBER_LOCALES[DEFAULT_LOCALE])

updateDocumentLanguage(locale.value)

export function useLocale() {
  return {
    locale: readonly(locale),
    locales: SUPPORTED_LOCALES,
    numberLocale: readonly(numberLocale),
    setLocale,
    t: translate,
  }
}
