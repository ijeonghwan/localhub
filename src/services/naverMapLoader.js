/**
 * @file NAVER Maps JavaScript API v3를 브라우저에서 한 번만 비동기 로드한다.
 */

const SDK_URL = 'https://oapi.map.naver.com/openapi/v3/maps.js'
const SCRIPT_ID = 'localhub-naver-maps-sdk'
const READY_CALLBACK = '__localHubNaverMapsReady'
const DEFAULT_LANGUAGE = 'ko'
const LOAD_TIMEOUT_MS = 15000
const SDK_READY_POLL_INTERVAL_MS = 16
const SUPPORTED_LANGUAGES = new Set(['ko', 'en', 'ja'])

export const NAVER_MAP_LOADER_ERROR_CODES = Object.freeze({
  browserUnavailable: 'BROWSER_UNAVAILABLE',
  missingClientId: 'MISSING_CLIENT_ID',
  unsupportedLanguage: 'UNSUPPORTED_LANGUAGE',
  sdkLoadFailed: 'SDK_LOAD_FAILED',
  authenticationFailed: 'AUTHENTICATION_FAILED',
})

const ERROR_MESSAGES = Object.freeze({
  [NAVER_MAP_LOADER_ERROR_CODES.browserUnavailable]: '지도는 브라우저에서만 불러올 수 있습니다.',
  [NAVER_MAP_LOADER_ERROR_CODES.missingClientId]: '지도 인증 설정을 확인해 주세요.',
  [NAVER_MAP_LOADER_ERROR_CODES.unsupportedLanguage]: '지원하지 않는 지도 언어입니다.',
  [NAVER_MAP_LOADER_ERROR_CODES.sdkLoadFailed]: '지도를 불러오지 못했습니다.',
  [NAVER_MAP_LOADER_ERROR_CODES.authenticationFailed]: '지도 인증에 실패했습니다.',
})

/** NAVER 지도 로더의 사용자 안전 오류. */
export class NaverMapLoaderError extends Error {
  /**
   * @param {string} code 공개 가능한 오류 코드
   */
  constructor(code) {
    super(ERROR_MESSAGES[code] ?? ERROR_MESSAGES[NAVER_MAP_LOADER_ERROR_CODES.sdkLoadFailed])
    this.name = 'NaverMapLoaderError'
    this.code = code
  }
}

/** @type {{ clientId: string, language: string, promise: Promise<object>, reject: (error: Error) => void }|null} */
let activeLoad = null
let loadedClientId = null
let loadedLanguage = null
let managedSdkLoaded = false
let authenticationFailed = false
/** @type {Set<(error: NaverMapLoaderError) => void>} */
const authFailureListeners = new Set()

function isBrowserAvailable() {
  return typeof window !== 'undefined' && typeof document !== 'undefined'
}

function getMapsApi() {
  return window.naver?.maps?.Map ? window.naver.maps : null
}

function removeManagedSdk() {
  document.getElementById(SCRIPT_ID)?.remove()
  if (!managedSdkLoaded && !authenticationFailed) return

  try {
    delete window.naver
  } catch {
    window.naver = undefined
  }
  managedSdkLoaded = false
}

function handleAuthenticationFailure() {
  const error = new NaverMapLoaderError(NAVER_MAP_LOADER_ERROR_CODES.authenticationFailed)
  authenticationFailed = true
  loadedClientId = null
  loadedLanguage = null
  activeLoad?.reject(error)

  for (const listener of authFailureListeners) {
    try {
      listener(error)
    } catch {
      // 한 구독자의 오류가 다른 구독자나 전역 인증 처리에 영향을 주지 않게 한다.
    }
  }
}

function installAuthenticationHandler() {
  if (window.navermap_authFailure === handleAuthenticationFailure) return
  window.navermap_authFailure = handleAuthenticationFailure
}

/**
 * SDK가 로드된 뒤 발생할 수 있는 인증 실패를 구독한다.
 * @param {(error: NaverMapLoaderError) => void} listener 인증 실패 처리기
 * @returns {() => void} 구독 해제 함수
 */
export function subscribeNaverMapAuthFailure(listener) {
  if (typeof listener !== 'function') return () => {}
  authFailureListeners.add(listener)
  return () => authFailureListeners.delete(listener)
}

/**
 * NAVER Maps JavaScript API v3를 비동기로 불러온다.
 * 같은 설정의 동시 요청은 하나의 Promise와 script 요소를 공유한다.
 *
 * @param {{ clientId: unknown, language?: unknown }} options 로드 설정
 * @returns {Promise<object>} `window.naver.maps`
 * @throws {NaverMapLoaderError} 환경·설정·인증·SDK 로드 오류
 */
export function loadNaverMaps(options) {
  if (!isBrowserAvailable()) {
    return Promise.reject(new NaverMapLoaderError(NAVER_MAP_LOADER_ERROR_CODES.browserUnavailable))
  }

  const clientId = typeof options?.clientId === 'string' ? options.clientId.trim() : ''
  const language = options?.language ?? DEFAULT_LANGUAGE

  if (clientId === '') {
    return Promise.reject(new NaverMapLoaderError(NAVER_MAP_LOADER_ERROR_CODES.missingClientId))
  }
  if (typeof language !== 'string' || !SUPPORTED_LANGUAGES.has(language)) {
    return Promise.reject(new NaverMapLoaderError(NAVER_MAP_LOADER_ERROR_CODES.unsupportedLanguage))
  }

  const mapsApi = getMapsApi()
  if (
    mapsApi &&
    !authenticationFailed &&
    (!managedSdkLoaded || (loadedClientId === clientId && loadedLanguage === language))
  ) {
    return Promise.resolve(mapsApi)
  }

  if (activeLoad) {
    if (activeLoad.clientId === clientId && activeLoad.language === language) {
      return activeLoad.promise
    }
    return activeLoad.promise
      .catch(() => undefined)
      .then(() => loadNaverMaps({ clientId, language }))
  }

  if (managedSdkLoaded || authenticationFailed) {
    removeManagedSdk()
    authenticationFailed = false
  }

  installAuthenticationHandler()

  /** @type {(error: Error) => void} */
  let rejectLoad = () => {}
  const promise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    const url = new URL(SDK_URL)
    url.searchParams.set('ncpKeyId', clientId)
    url.searchParams.set('language', language)
    url.searchParams.set('callback', READY_CALLBACK)

    script.id = SCRIPT_ID
    script.async = true
    script.defer = true
    script.src = url.toString()

    let settled = false
    const finish = (callback) => {
      if (settled) return
      settled = true
      window.clearTimeout(timeoutId)
      if (window[READY_CALLBACK] === onReady) delete window[READY_CALLBACK]
      callback()
    }
    const fail = (code) => {
      finish(() => {
        script.remove()
        reject(new NaverMapLoaderError(code))
      })
    }
    rejectLoad = (error) => {
      finish(() => {
        script.remove()
        reject(error)
      })
    }
    const resolveWhenMapsApiReady = () => {
      if (settled) return
      const loadedMapsApi = getMapsApi()
      if (!loadedMapsApi) {
        window.setTimeout(resolveWhenMapsApiReady, SDK_READY_POLL_INTERVAL_MS)
        return
      }
      finish(() => {
        managedSdkLoaded = true
        authenticationFailed = false
        loadedClientId = clientId
        loadedLanguage = language
        resolve(loadedMapsApi)
      })
    }
    const onReady = () => resolveWhenMapsApiReady()
    const timeoutId = window.setTimeout(
      () => fail(NAVER_MAP_LOADER_ERROR_CODES.sdkLoadFailed),
      LOAD_TIMEOUT_MS,
    )

    window[READY_CALLBACK] = onReady
    script.addEventListener('error', () => fail(NAVER_MAP_LOADER_ERROR_CODES.sdkLoadFailed), {
      once: true,
    })
    document.head.append(script)
  })

  activeLoad = { clientId, language, promise, reject: rejectLoad }
  promise
    .finally(() => {
      if (activeLoad?.promise === promise) activeLoad = null
    })
    .catch(() => {})

  return promise
}
