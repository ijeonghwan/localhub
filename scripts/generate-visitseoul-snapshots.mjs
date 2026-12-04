/* global process */
/**
 * @file Visit Seoul 전체 목록과 축제 상세를 정적 JSON 스냅샷으로 생성한다.
 * API 키는 프로세스 환경변수 또는 저장소 루트의 .env 에서만 읽고 출력하지 않는다.
 */
import { cp, lstat, mkdtemp, mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import {
  extractVisitSeoulDetailFields,
  isVisitSeoulFestivalCategory,
  normalizeVisitSeoulFestival,
  normalizeVisitSeoulListItem,
} from '../src/utils/visitSeoul.js'

const API_BASE = 'https://api-call.visitseoul.net/api/v1'
const SUPPORTED_LOCALES = Object.freeze(['ko', 'en', 'ja'])
const SCHEMA_VERSION = 1
const CHUNK_SIZE = 250
// 기존 축제 캘린더와 같은 범위: 최신 목록 2페이지(페이지당 50건), 상세 보강 30건.
const MAX_FESTIVAL_ITEMS = 100
const FESTIVAL_DETAIL_HYDRATE_COUNT = 30
const LIST_REQUEST_CONCURRENCY = 2
const DETAIL_REQUEST_CONCURRENCY = 4
const LIST_REQUEST_MAX_ATTEMPTS = 20
const DETAIL_REQUEST_MAX_ATTEMPTS = 6
const REQUEST_TIMEOUT_MS = 20_000
const RETRY_DELAY_MS = 500
const MAX_RETRY_DELAY_MS = 5_000
const PUBLISH_RENAME_ATTEMPTS = 10
const PUBLISH_RETRY_DELAY_MS = 500
const MAX_LIST_PAGES = 200
const LIST_CACHE_SCHEMA_VERSION = 1
const LIST_CACHE_TTL_MS = 6 * 60 * 60 * 1000

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(SCRIPT_DIR, '..')
const DATA_DIR = path.resolve(ROOT_DIR, 'public', 'data')
const FINAL_OUTPUT_DIR = path.resolve(DATA_DIR, 'visitseoul')
const ENV_FILE = path.resolve(ROOT_DIR, '.env')
const NODE_MODULES_DIR = path.resolve(ROOT_DIR, 'node_modules')
const CACHE_PARENT_DIR = path.resolve(NODE_MODULES_DIR, '.cache')
const LIST_CACHE_DIR = path.resolve(CACHE_PARENT_DIR, 'visitseoul-snapshots-v1')
const LIST_CACHE_META_FILE = path.resolve(LIST_CACHE_DIR, 'meta.json')

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isPathInside(parent, target) {
  const relative = path.relative(path.resolve(parent), path.resolve(target))
  return (
    relative !== '' &&
    !path.isAbsolute(relative) &&
    relative !== '..' &&
    !relative.startsWith(`..${path.sep}`)
  )
}

function assertPathInside(parent, target, label) {
  if (!isPathInside(parent, target)) {
    throw new Error(`${label} 경로가 허용된 출력 디렉터리를 벗어났습니다.`)
  }
}

function assertDirectChild(parent, target, label) {
  assertPathInside(parent, target, label)
  const relative = path.relative(path.resolve(parent), path.resolve(target))
  if (path.dirname(relative) !== '.') {
    throw new Error(`${label} 경로는 출력 디렉터리의 직접 하위여야 합니다.`)
  }
}

function resolveOutputPath(outputRoot, ...segments) {
  const target = path.resolve(outputRoot, ...segments)
  assertPathInside(outputRoot, target, '스냅샷 파일')
  return target
}

function assertCacheLayout() {
  assertDirectChild(ROOT_DIR, NODE_MODULES_DIR, 'node_modules')
  assertDirectChild(NODE_MODULES_DIR, CACHE_PARENT_DIR, '목록 캐시 상위')
  assertDirectChild(CACHE_PARENT_DIR, LIST_CACHE_DIR, '목록 캐시')
  assertDirectChild(LIST_CACHE_DIR, LIST_CACHE_META_FILE, '목록 캐시 메타')
}

function resolveLocaleCacheDir(locale) {
  if (!SUPPORTED_LOCALES.includes(locale)) {
    throw new Error(`지원하지 않는 목록 캐시 언어입니다: ${String(locale)}`)
  }
  const localeDir = path.resolve(LIST_CACHE_DIR, locale)
  assertDirectChild(LIST_CACHE_DIR, localeDir, '언어별 목록 캐시')
  return localeDir
}

function resolveListPageCacheFile(locale, page) {
  if (!Number.isInteger(page) || page < 1 || page > MAX_LIST_PAGES) {
    throw new Error('목록 캐시 페이지 번호가 올바르지 않습니다.')
  }
  const localeDir = resolveLocaleCacheDir(locale)
  const file = path.resolve(localeDir, `page-${String(page).padStart(3, '0')}.json`)
  assertDirectChild(localeDir, file, '목록 페이지 캐시')
  return file
}

function parseEnvFile(source) {
  const parsed = {}
  for (const rawLine of source.replace(/^\uFEFF/u, '').split(/\r?\n/u)) {
    const line = rawLine.trim()
    if (line === '' || line.startsWith('#')) continue

    const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/u)
    if (!match) continue

    let value = match[2].trim()
    const quote = value[0]
    if ((quote === '"' || quote === "'") && value.endsWith(quote)) {
      value = value.slice(1, -1)
      if (quote === '"') {
        value = value
          .replace(/\\n/gu, '\n')
          .replace(/\\r/gu, '\r')
          .replace(/\\t/gu, '\t')
          .replace(/\\"/gu, '"')
          .replace(/\\\\/gu, '\\')
      }
    } else {
      value = value.replace(/\s+#.*$/u, '').trim()
    }
    parsed[match[1]] = value
  }
  return parsed
}

async function readApiKey() {
  const processKey = process.env.VISITSEOUL_API_KEY?.trim()
  if (processKey) return processKey

  let envSource = ''
  try {
    envSource = await readFile(ENV_FILE, 'utf8')
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      throw new Error('.env 파일을 읽지 못했습니다.', { cause: error })
    }
  }

  const fileKey = parseEnvFile(envSource).VISITSEOUL_API_KEY?.trim()
  if (!fileKey) {
    throw new Error('VISITSEOUL_API_KEY 환경변수를 설정해 주세요.')
  }
  return fileKey
}

async function requestVisitSeoul(
  pathname,
  body,
  apiKey,
  label,
  { maxAttempts = LIST_REQUEST_MAX_ATTEMPTS } = {},
) {
  let lastFailure = null

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
    try {
      const response = await fetch(`${API_BASE}${pathname}`, {
        method: 'POST',
        headers: {
          'VISITSEOUL-API-KEY': apiKey,
          Accept: 'application/json;charset=UTF-8',
          'Content-Type': 'application/json;charset=UTF-8',
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      })

      if (!response.ok) {
        await response.body?.cancel().catch(() => {})
        lastFailure = new Error(`${label} 요청이 실패했습니다. (HTTP ${response.status})`)
        const retryable =
          response.status === 408 ||
          response.status === 425 ||
          response.status === 429 ||
          response.status >= 500
        if (!retryable) throw Object.assign(lastFailure, { retryable: false })
      } else {
        let payload
        try {
          payload = await response.json()
        } catch {
          lastFailure = new Error(`${label} 응답 JSON을 해석하지 못했습니다.`)
          payload = null
        }

        if (payload !== null && Number(payload?.result_code) === 200) {
          return payload
        }
        if (payload !== null) {
          lastFailure = new Error(`${label} API가 실패 상태를 반환했습니다.`)
        }
      }
    } catch (error) {
      if (error?.retryable === false) throw error
      lastFailure =
        error instanceof Error && error.name === 'AbortError'
          ? new Error(`${label} 요청 시간이 초과되었습니다.`)
          : new Error(`${label} 요청 중 네트워크 오류가 발생했습니다.`)
    } finally {
      clearTimeout(timeoutId)
    }

    if (attempt < maxAttempts) {
      const retryDelay = Math.min(RETRY_DELAY_MS * 2 ** (attempt - 1), MAX_RETRY_DELAY_MS)
      console.warn(`${label} 재시도 ${attempt + 1}/${maxAttempts} (${retryDelay}ms 후)`)
      await delay(retryDelay)
    }
  }

  throw lastFailure ?? new Error(`${label} 요청에 실패했습니다.`)
}

function parseListPage(payload, locale, page) {
  const items = payload?.data
  const totalCount = Number(payload?.paging?.total_count)
  const pageSize = Number(payload?.paging?.page_size)
  if (
    !Array.isArray(items) ||
    !Number.isInteger(totalCount) ||
    totalCount < 0 ||
    !Number.isInteger(pageSize) ||
    pageSize < 1
  ) {
    throw new Error(`[${locale}] 목록 ${page}페이지 응답 형식이 올바르지 않습니다.`)
  }
  return { items, totalCount, pageSize }
}

async function writeCacheJsonAtomically(filePath, value, forbiddenSecret = '') {
  assertPathInside(LIST_CACHE_DIR, filePath, '목록 캐시 파일')
  const parentDir = path.dirname(filePath)
  const serialized = `${JSON.stringify(value, null, 2)}\n`
  if (forbiddenSecret && serialized.includes(forbiddenSecret)) {
    throw new Error('목록 캐시 응답에 비밀 값이 포함되어 저장을 중단했습니다.')
  }

  await mkdir(parentDir, { recursive: true })
  const tempFile = path.resolve(
    parentDir,
    `.${path.basename(filePath)}.${process.pid}-${randomUUID()}.tmp`,
  )
  assertDirectChild(parentDir, tempFile, '목록 캐시 임시 파일')
  let renamed = false
  try {
    await writeFile(tempFile, serialized, 'utf8')
    await renameWithRetry(tempFile, filePath, '목록 캐시 파일 저장')
    renamed = true
  } finally {
    if (!renamed) {
      assertDirectChild(parentDir, tempFile, '목록 캐시 임시 파일')
      await rm(tempFile, { force: true })
    }
  }
}

async function removeListCache() {
  assertCacheLayout()
  await rm(LIST_CACHE_DIR, { recursive: true, force: true })
}

async function hasValidListCacheMeta() {
  let source
  try {
    source = await readFile(LIST_CACHE_META_FILE, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return false
    throw error
  }

  let meta
  try {
    meta = JSON.parse(source)
  } catch {
    return false
  }
  const createdAt = Date.parse(meta?.createdAt)
  const expiresAt = Date.parse(meta?.expiresAt)
  const now = Date.now()
  return (
    meta?.schemaVersion === LIST_CACHE_SCHEMA_VERSION &&
    Number.isFinite(createdAt) &&
    Number.isFinite(expiresAt) &&
    expiresAt - createdAt === LIST_CACHE_TTL_MS &&
    createdAt <= now + 60_000 &&
    now < expiresAt
  )
}

async function prepareListCache() {
  assertCacheLayout()
  await mkdir(CACHE_PARENT_DIR, { recursive: true })

  for (const [directory, label] of [
    [NODE_MODULES_DIR, 'node_modules'],
    [CACHE_PARENT_DIR, '목록 캐시 상위'],
  ]) {
    const info = await lstat(directory)
    if (!info.isDirectory() || info.isSymbolicLink()) {
      throw new Error(`${label} 경로가 안전한 일반 디렉터리가 아닙니다.`)
    }
  }

  let cacheExists = false
  let cacheDirectoryIsSafe = false
  try {
    const info = await lstat(LIST_CACHE_DIR)
    cacheExists = true
    cacheDirectoryIsSafe = info.isDirectory() && !info.isSymbolicLink()
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }

  const metaIsValid = cacheDirectoryIsSafe && (await hasValidListCacheMeta())
  if (cacheExists && !metaIsValid) {
    console.log('만료되었거나 올바르지 않은 Visit Seoul 목록 캐시를 초기화합니다.')
    await removeListCache()
  }
  if (metaIsValid) return

  await mkdir(LIST_CACHE_DIR, { recursive: true })
  const createdAtMs = Date.now()
  await writeCacheJsonAtomically(LIST_CACHE_META_FILE, {
    schemaVersion: LIST_CACHE_SCHEMA_VERSION,
    createdAt: new Date(createdAtMs).toISOString(),
    expiresAt: new Date(createdAtMs + LIST_CACHE_TTL_MS).toISOString(),
  })
}

async function ensureLocaleCacheDirectory(locale) {
  const localeDir = resolveLocaleCacheDir(locale)
  try {
    const info = await lstat(localeDir)
    if (!info.isDirectory() || info.isSymbolicLink()) {
      assertDirectChild(LIST_CACHE_DIR, localeDir, '언어별 목록 캐시')
      await rm(localeDir, { recursive: true, force: true })
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
  await mkdir(localeDir, { recursive: true })
  return localeDir
}

async function removeInvalidListPageCache(locale, filePath) {
  const localeDir = resolveLocaleCacheDir(locale)
  assertDirectChild(localeDir, filePath, '목록 페이지 캐시')
  await rm(filePath, { force: true })
}

async function readCachedListPage(locale, page) {
  await ensureLocaleCacheDirectory(locale)
  const filePath = resolveListPageCacheFile(locale, page)
  let source
  try {
    source = await readFile(filePath, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }

  try {
    const cached = JSON.parse(source)
    if (
      cached?.schemaVersion !== LIST_CACHE_SCHEMA_VERSION ||
      cached?.locale !== locale ||
      cached?.page !== page ||
      !Number.isFinite(Date.parse(cached?.cachedAt)) ||
      cached?.payload === null ||
      typeof cached?.payload !== 'object' ||
      Array.isArray(cached.payload)
    ) {
      throw new Error('목록 페이지 캐시 형식이 올바르지 않습니다.')
    }
    return parseListPage(cached.payload, locale, page)
  } catch {
    await removeInvalidListPageCache(locale, filePath)
    console.warn(`[${locale}] 올바르지 않은 목록 ${page}페이지 캐시를 다시 받습니다.`)
    return null
  }
}

async function writeCachedListPage(locale, page, payload, apiKey) {
  await ensureLocaleCacheDirectory(locale)
  const filePath = resolveListPageCacheFile(locale, page)
  await writeCacheJsonAtomically(
    filePath,
    {
      schemaVersion: LIST_CACHE_SCHEMA_VERSION,
      locale,
      page,
      cachedAt: new Date().toISOString(),
      payload,
    },
    apiKey,
  )
}

async function fetchListPage(locale, page, apiKey) {
  const cached = await readCachedListPage(locale, page)
  if (cached !== null) return cached

  const payload = await requestVisitSeoul(
    '/contents/list',
    { lang_code_id: locale, page_no: page },
    apiKey,
    `[${locale}] 목록 ${page}페이지`,
  )
  const parsed = parseListPage(payload, locale, page)
  await writeCachedListPage(locale, page, payload, apiKey)
  return parsed
}

async function mapWithConcurrency(items, concurrency, mapper) {
  const results = Array.from({ length: items.length })
  const failures = Array.from({ length: items.length })
  let nextIndex = 0

  async function worker() {
    while (nextIndex < items.length) {
      const index = nextIndex
      nextIndex += 1
      try {
        results[index] = await mapper(items[index], index)
      } catch (error) {
        failures[index] = error
      }
    }
  }

  const workerCount = Math.min(concurrency, items.length)
  await Promise.all(Array.from({ length: workerCount }, () => worker()))
  const firstFailure = failures.find((error) => error !== undefined)
  if (firstFailure !== undefined) throw firstFailure
  return results
}

async function fetchCompleteCatalog(locale, apiKey) {
  const first = await fetchListPage(locale, 1, apiKey)
  const reportedTotal = Math.max(first.totalCount, first.items.length)
  const totalPages = Math.max(1, Math.ceil(reportedTotal / first.pageSize))
  if (totalPages > MAX_LIST_PAGES) {
    throw new Error(`[${locale}] 목록 페이지 수가 안전 상한을 초과했습니다.`)
  }

  console.log(
    `[${locale}] 목록 ${reportedTotal}건, ${totalPages}페이지를 수집합니다. (1/${totalPages})`,
  )

  const restPages = Array.from({ length: totalPages - 1 }, (_, index) => index + 2)
  let completedPages = 1
  const rest = await mapWithConcurrency(restPages, LIST_REQUEST_CONCURRENCY, async (page) => {
    const result = await fetchListPage(locale, page, apiKey)
    completedPages += 1
    if (completedPages % 10 === 0 || completedPages === totalPages) {
      console.log(`[${locale}] 목록 ${completedPages}/${totalPages}페이지 완료`)
    }
    return result
  })
  return [first, ...rest].flatMap((result) => result.items)
}

function normalizeCatalog(rawItems, locale) {
  const places = []
  const festivalSkeletons = []
  const seenPlaceIds = new Set()
  const seenFestivalIds = new Set()

  for (const rawItem of rawItems) {
    const place = normalizeVisitSeoulListItem(rawItem, locale)
    if (place !== null && !seenPlaceIds.has(place.id)) {
      seenPlaceIds.add(place.id)
      places.push(place)
    }

    if (!isVisitSeoulFestivalCategory(rawItem?.cate_depth)) continue
    const festival = normalizeVisitSeoulFestival(rawItem)
    if (festival === null || seenFestivalIds.has(festival.id)) continue
    seenFestivalIds.add(festival.id)
    festivalSkeletons.push(festival)
  }

  return { places, festivalSkeletons: festivalSkeletons.slice(0, MAX_FESTIVAL_ITEMS) }
}

async function fetchFestivalDetail(festival, locale, apiKey) {
  const payload = await requestVisitSeoul(
    '/contents/info',
    { cid: festival.sourceId ?? festival.id },
    apiKey,
    `[${locale}] 축제 상세`,
    { maxAttempts: DETAIL_REQUEST_MAX_ATTEMPTS },
  )
  if (payload?.data === null || typeof payload?.data !== 'object' || Array.isArray(payload.data)) {
    throw new Error(`[${locale}] 축제 상세 응답 형식이 올바르지 않습니다.`)
  }
  return payload.data
}

async function hydrateFestivals(festivalSkeletons, locale, apiKey) {
  let failedCount = 0
  let completedCount = 0
  const hydrationTargets = festivalSkeletons.slice(0, FESTIVAL_DETAIL_HYDRATE_COUNT)
  console.log(
    `[${locale}] 최신 축제 ${festivalSkeletons.length}건 중 ${hydrationTargets.length}건의 상세를 보강합니다.`,
  )

  const hydratedItems = await mapWithConcurrency(
    hydrationTargets,
    DETAIL_REQUEST_CONCURRENCY,
    async (festival) => {
      try {
        const detail = await fetchFestivalDetail(festival, locale, apiKey)
        return { ...festival, ...extractVisitSeoulDetailFields(detail) }
      } catch {
        failedCount += 1
        return { ...festival }
      } finally {
        completedCount += 1
        if (completedCount % 10 === 0 || completedCount === hydrationTargets.length) {
          console.log(`[${locale}] 축제 상세 ${completedCount}/${hydrationTargets.length}건 완료`)
        }
      }
    },
  )
  return {
    items: [...hydratedItems, ...festivalSkeletons.slice(hydrationTargets.length)],
    failedCount,
  }
}

async function writeJson(filePath, value) {
  await mkdir(path.dirname(filePath), { recursive: true })
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

async function writeLocaleSnapshot(outputRoot, snapshot, generatedAt) {
  const { locale, places, festivals } = snapshot
  const placesDir = resolveOutputPath(outputRoot, locale, 'places')
  const chunks = []

  for (let start = 0; start < places.length; start += CHUNK_SIZE) {
    const items = places.slice(start, start + CHUNK_SIZE)
    const chunkNumber = chunks.length + 1
    const file = `chunk-${String(chunkNumber).padStart(3, '0')}.json`
    chunks.push({ file, count: items.length })
    await writeJson(resolveOutputPath(placesDir, file), {
      schemaVersion: SCHEMA_VERSION,
      generatedAt,
      locale,
      count: items.length,
      items,
    })
  }

  await writeJson(resolveOutputPath(placesDir, 'index.json'), {
    schemaVersion: SCHEMA_VERSION,
    generatedAt,
    locale,
    totalCount: places.length,
    chunkSize: CHUNK_SIZE,
    chunks,
  })
  await writeJson(resolveOutputPath(outputRoot, locale, 'festivals.json'), {
    schemaVersion: SCHEMA_VERSION,
    generatedAt,
    locale,
    totalCount: festivals.length,
    items: festivals,
  })
}

async function pathExists(target) {
  try {
    await stat(target)
    return true
  } catch (error) {
    if (error?.code === 'ENOENT') return false
    throw error
  }
}

async function renameWithRetry(source, destination, label) {
  let lastError
  for (let attempt = 1; attempt <= PUBLISH_RENAME_ATTEMPTS; attempt += 1) {
    try {
      await rename(source, destination)
      return
    } catch (error) {
      lastError = error
      const retryable = error?.code === 'EPERM' || error?.code === 'EBUSY'
      if (!retryable || attempt === PUBLISH_RENAME_ATTEMPTS) break
      console.warn(`${label} 재시도 ${attempt + 1}/${PUBLISH_RENAME_ATTEMPTS}`)
      await delay(PUBLISH_RETRY_DELAY_MS * attempt)
    }
  }
  throw lastError
}

async function moveDirectoryWithWindowsFallback(source, destination, label) {
  try {
    await renameWithRetry(source, destination, label)
    return
  } catch (error) {
    if (process.platform !== 'win32' || error?.code !== 'EPERM') throw error
  }

  console.warn(`${label}: Windows rename 대신 안전한 복사 후 원본 삭제 방식을 사용합니다.`)
  try {
    await cp(source, destination, { recursive: true, force: false, errorOnExist: true })
  } catch (error) {
    await rm(destination, { recursive: true, force: true })
    throw error
  }

  try {
    await rm(source, { recursive: true, force: true })
  } catch (error) {
    await rm(destination, { recursive: true, force: true })
    throw error
  }
}

async function replaceFinalOutput(tempOutputDir) {
  assertDirectChild(DATA_DIR, FINAL_OUTPUT_DIR, '최종 출력')
  assertDirectChild(DATA_DIR, tempOutputDir, '임시 출력')

  const backupDir = path.resolve(DATA_DIR, `.visitseoul-backup-${randomUUID()}`)
  assertDirectChild(DATA_DIR, backupDir, '백업 출력')
  const hadPreviousOutput = await pathExists(FINAL_OUTPUT_DIR)

  if (hadPreviousOutput) {
    await moveDirectoryWithWindowsFallback(FINAL_OUTPUT_DIR, backupDir, '기존 스냅샷 백업')
  }

  try {
    await moveDirectoryWithWindowsFallback(tempOutputDir, FINAL_OUTPUT_DIR, '새 스냅샷 게시')
  } catch (error) {
    if (hadPreviousOutput && (await pathExists(backupDir))) {
      await moveDirectoryWithWindowsFallback(backupDir, FINAL_OUTPUT_DIR, '기존 스냅샷 복원')
    }
    throw error
  }

  if (hadPreviousOutput) {
    assertDirectChild(DATA_DIR, backupDir, '백업 출력')
    await rm(backupDir, { recursive: true, force: true })
  }
}

async function main() {
  const apiKey = await readApiKey()
  await mkdir(DATA_DIR, { recursive: true })
  await prepareListCache()

  const tempOutputDir = await mkdtemp(path.resolve(DATA_DIR, '.visitseoul-tmp-'))
  assertDirectChild(DATA_DIR, tempOutputDir, '임시 출력')
  let replaced = false
  let readyToPublish = false

  try {
    const generatedAt = new Date().toISOString()
    const snapshots = []

    for (const locale of SUPPORTED_LOCALES) {
      console.log(`[${locale}] Visit Seoul 전체 목록을 불러옵니다.`)
      const rawItems = await fetchCompleteCatalog(locale, apiKey)
      const { places, festivalSkeletons } = normalizeCatalog(rawItems, locale)
      const hydrated = await hydrateFestivals(festivalSkeletons, locale, apiKey)
      snapshots.push({ locale, places, festivals: hydrated.items })
      console.log(
        `[${locale}] 장소 ${places.length}건, 축제 ${hydrated.items.length}건 생성 ` +
          `(상세 보강 실패 ${hydrated.failedCount}건)`,
      )
    }

    for (const snapshot of snapshots) {
      await writeLocaleSnapshot(tempOutputDir, snapshot, generatedAt)
    }

    await writeJson(resolveOutputPath(tempOutputDir, 'manifest.json'), {
      schemaVersion: SCHEMA_VERSION,
      generatedAt,
      locales: Object.fromEntries(
        snapshots.map(({ locale, places, festivals }) => [
          locale,
          { placesCount: places.length, festivalCount: festivals.length },
        ]),
      ),
    })

    readyToPublish = true
    // Windows의 실시간 파일 검사기가 막 닫힌 JSON 파일을 잠시 붙잡는 경우를 피한다.
    await delay(PUBLISH_RETRY_DELAY_MS)
    await replaceFinalOutput(tempOutputDir)
    replaced = true
    await removeListCache()
    console.log('Visit Seoul 정적 스냅샷 생성을 완료했습니다.')
  } finally {
    if (!replaced) {
      assertDirectChild(DATA_DIR, tempOutputDir, '임시 출력')
      if (readyToPublish) {
        console.warn(`완성된 임시 스냅샷을 보존했습니다: ${tempOutputDir}`)
      } else {
        await rm(tempOutputDir, { recursive: true, force: true })
      }
    }
  }
}

try {
  await main()
} catch (error) {
  const message = error instanceof Error ? error.message : '알 수 없는 오류가 발생했습니다.'
  console.error(`Visit Seoul 스냅샷 생성 실패: ${message}`)
  process.exitCode = 1
}
