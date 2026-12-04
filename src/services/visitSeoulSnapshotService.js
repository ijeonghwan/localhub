/**
 * @file 빌드 시 생성한 Visit Seoul 정적 스냅샷을 읽는 브라우저 서비스.
 * 성공한 응답과 진행 중 요청을 URL 단위로 공유해 화면·컴포저블 간 중복 요청을 막는다.
 */

const SUPPORTED_LOCALES = new Set(['ko', 'en', 'ja'])
const SNAPSHOT_ROOT = '/data/visitseoul'

/** @type {Map<string, unknown>} */
const responseCache = new Map()
/** @type {Map<string, Promise<unknown>>} */
const inFlightCache = new Map()

function assertSupportedLocale(locale) {
  if (!SUPPORTED_LOCALES.has(locale)) {
    throw new TypeError(`지원하지 않는 Visit Seoul 언어입니다: ${String(locale)}`)
  }
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== ''
}

function assertNormalizedItems(value, label) {
  if (!isRecord(value) || !Array.isArray(value.items)) {
    throw new TypeError(`${label} 스냅샷 형식이 올바르지 않습니다.`)
  }

  for (const item of value.items) {
    if (!isRecord(item) || !isNonEmptyString(item.id) || !isNonEmptyString(item.title)) {
      throw new TypeError(`${label} 스냅샷 항목 형식이 올바르지 않습니다.`)
    }
  }
}

function chunkReferenceValue(chunk) {
  if (typeof chunk === 'string') return chunk
  if (!isRecord(chunk)) return null
  return chunk.file ?? chunk.path ?? chunk.url ?? null
}

function assertPlacesIndex(value) {
  if (!isRecord(value) || !Array.isArray(value.chunks)) {
    throw new TypeError('Visit Seoul 장소 인덱스 형식이 올바르지 않습니다.')
  }

  if (
    value.totalCount !== undefined &&
    (!Number.isInteger(value.totalCount) || value.totalCount < 0)
  ) {
    throw new TypeError('Visit Seoul 장소 인덱스의 전체 건수가 올바르지 않습니다.')
  }

  for (const chunk of value.chunks) {
    if (!isNonEmptyString(chunkReferenceValue(chunk))) {
      throw new TypeError('Visit Seoul 장소 청크 정보가 올바르지 않습니다.')
    }
  }
}

/**
 * JSON 한 URL을 검증해 읽고 성공 결과만 세션 메모리에 보관한다.
 * @template T
 * @param {string} url
 * @param {(value: unknown) => void} validate
 * @returns {Promise<T>}
 */
async function fetchJsonCached(url, validate) {
  if (responseCache.has(url)) {
    return /** @type {T} */ (responseCache.get(url))
  }

  const existing = inFlightCache.get(url)
  if (existing) return /** @type {Promise<T>} */ (existing)

  const task = (async () => {
    const response = await fetch(url)
    if (!response.ok) {
      throw new Error(`Visit Seoul 스냅샷을 불러오지 못했습니다. (${response.status})`)
    }
    const data = await response.json()
    validate(data)
    responseCache.set(url, data)
    return data
  })()

  inFlightCache.set(url, task)
  try {
    return /** @type {T} */ (await task)
  } finally {
    if (inFlightCache.get(url) === task) inFlightCache.delete(url)
  }
}

function resolveChunkUrl(locale, chunk) {
  const reference = chunkReferenceValue(chunk)
  if (!isNonEmptyString(reference)) {
    throw new TypeError('Visit Seoul 장소 청크 정보가 올바르지 않습니다.')
  }

  const prefix = `${SNAPSHOT_ROOT}/${locale}/places/`
  const trimmed = reference.trim()
  const relative = trimmed.startsWith(prefix) ? trimmed.slice(prefix.length) : trimmed
  const segments = relative.split('/')
  if (
    trimmed.includes('\\') ||
    trimmed.includes('?') ||
    trimmed.includes('#') ||
    relative.startsWith('/') ||
    segments.some((segment) => segment === '' || segment === '.' || segment === '..') ||
    !relative.endsWith('.json')
  ) {
    throw new TypeError('Visit Seoul 장소 청크 경로가 올바르지 않습니다.')
  }
  return `${prefix}${relative}`
}

/**
 * 언어별 장소 청크 인덱스를 읽는다.
 * @param {'ko'|'en'|'ja'} locale
 * @returns {Promise<{ totalCount?: number, chunks: Array<string|Record<string, unknown>> }>}
 */
export function fetchVisitSeoulPlacesIndex(locale) {
  assertSupportedLocale(locale)
  return fetchJsonCached(`${SNAPSHOT_ROOT}/${locale}/places/index.json`, assertPlacesIndex)
}

/**
 * 장소 인덱스에 기록된 청크 하나를 읽는다.
 * @param {'ko'|'en'|'ja'} locale
 * @param {string|Record<string, unknown>} chunk 파일명 또는 인덱스 청크 객체
 * @returns {Promise<{ items: Record<string, unknown>[] }>}
 */
export function fetchVisitSeoulPlacesChunk(locale, chunk) {
  assertSupportedLocale(locale)
  const url = resolveChunkUrl(locale, chunk)
  return fetchJsonCached(url, (value) => assertNormalizedItems(value, 'Visit Seoul 장소'))
}

/**
 * 언어별 장소 스냅샷을 청크 순서대로 모두 합친다.
 * @param {'ko'|'en'|'ja'} locale
 * @returns {Promise<Record<string, unknown>[]>}
 */
export async function fetchAllVisitSeoulPlaces(locale) {
  const index = await fetchVisitSeoulPlacesIndex(locale)
  const chunks = await Promise.all(
    index.chunks.map((chunk) => fetchVisitSeoulPlacesChunk(locale, chunk)),
  )
  return chunks.flatMap((chunk) => chunk.items)
}

/**
 * 캘린더용 언어별 축제 스냅샷을 읽는다.
 * @param {'ko'|'en'|'ja'} locale
 * @returns {Promise<{ items: import('@/types/types.js').NormalizedFestival[] }>}
 */
export function fetchVisitSeoulFestivalsSnapshot(locale) {
  assertSupportedLocale(locale)
  return fetchJsonCached(`${SNAPSHOT_ROOT}/${locale}/festivals.json`, (value) =>
    assertNormalizedItems(value, 'Visit Seoul 축제'),
  )
}
