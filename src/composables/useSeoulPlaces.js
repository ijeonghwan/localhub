import { computed, getCurrentScope, ref, watch } from 'vue'
import {
  fetchVisitSeoulPlacesIndex,
  fetchVisitSeoulPlacesChunk,
} from '@/services/visitSeoulSnapshotService.js'
import { runWithRetrySweeps } from '@/utils/concurrency.js'
import { useLocale } from '@/composables/useLocale.js'

// Visit Seoul 장소 스냅샷에서 읽을 최대 청크 수의 안전 상한.
const MAX_CHUNKS = 200

// 정적 청크를 배치로 나눠 요청하고 실패한 청크만
// 여러 라운드에 걸쳐 다시 시도한다. (라운드마다 실패 목록이 줄어드는 경향을 이용)
const PAGE_BATCH_SIZE = 6
const PAGE_RETRY_SWEEPS = 4

// 실패 안내용 소스 메타. (Visit Seoul 은 단일 출처이므로 청크 단위 실패를 하나로 묶는다)
const VISITSEOUL_SOURCE = Object.freeze({ key: 'visitSeoul', label: '비짓서울 관광정보' })

// 같은 언어를 사용하는 화면은 데이터와 진행 중 요청을 공유한다.
// SPA 세션 동안 한 번 완전히 받은 카탈로그는 재사용하고, 실패한 로드는 다시 시도할 수 있다.
const localeStores = new Map()

function createLocaleStore() {
  return {
    places: ref([]),
    loading: ref(false),
    error: ref(null),
    failedSources: ref([]),
    successfulSources: ref([]),
    hasLoaded: ref(false),
    totalCount: ref(0),
    isComplete: ref(false),
    backgroundLoading: ref(false),
    chunkItems: new Map(),
    inFlight: null,
  }
}

function getLocaleStore(locale) {
  if (!localeStores.has(locale)) {
    localeStores.set(locale, createLocaleStore())
  }
  return localeStores.get(locale)
}

function uniqueItems(items) {
  const seen = new Set()
  const unique = []

  for (const place of items) {
    if (seen.has(place.id)) continue
    seen.add(place.id)
    unique.push(place)
  }

  return unique
}

function chunkReference(chunk) {
  if (typeof chunk === 'string') return chunk
  return chunk?.file ?? chunk?.path ?? chunk?.url ?? ''
}

function createChunkEntries(chunks) {
  return chunks.map((chunk, index) => ({
    chunk,
    key: `${index}:${chunkReference(chunk)}`,
  }))
}

function mergeChunkPlaces(chunkItems, chunkEntries) {
  const seen = new Set()
  const merged = []

  for (const entry of chunkEntries) {
    for (const place of chunkItems.get(entry.key) ?? []) {
      if (seen.has(place.id)) continue
      seen.add(place.id)
      merged.push(place)
    }
  }

  return merged
}

/**
 * 빌드 시 생성한 Visit Seoul 정적 스냅샷에서 서울 관광 콘텐츠를 불러와
 * 하나의 장소 목록으로 제공하는 Composable.
 *
 * - 생성 시 자동 로드하지 않는다. FE 가 load() 를 명시적으로 호출해야 한다.
 * - 첫 청크를 즉시 표시하고 나머지는 백그라운드에서 순차적으로 반영한다.
 * - 언어별 데이터와 진행 중 요청을 공유하고, 성공한 청크는 재시도 때 보존한다.
 *
 * @returns {{
 *   places: import('vue').ComputedRef<Array<import('@/types/types.js').NormalizedPlace & { category: string }>>,
 *   loading: import('vue').ComputedRef<boolean>,
 *   error: import('vue').ComputedRef<string|null>,
 *   failedSources: import('vue').ComputedRef<Array<{ key: string, label: string }>>,
 *   hasLoaded: import('vue').ComputedRef<boolean>,
 *   totalCount: import('vue').ComputedRef<number>,
 *   loadedCount: import('vue').ComputedRef<number>,
 *   isComplete: import('vue').ComputedRef<boolean>,
 *   isBackgroundLoading: import('vue').ComputedRef<boolean>,
 *   isInitialLoading: import('vue').ComputedRef<boolean>,
 *   isRetrying: import('vue').ComputedRef<boolean>,
 *   isPartialFailure: import('vue').ComputedRef<boolean>,
 *   isTotalFailure: import('vue').ComputedRef<boolean>,
 *   isEmpty: import('vue').ComputedRef<boolean>,
 *   load: () => Promise<void>,
 * }}
 */
export function useSeoulPlaces() {
  const { locale } = useLocale()
  const activeStore = computed(() => getLocaleStore(locale.value))
  const places = computed(() => activeStore.value.places.value)
  const loading = computed(() => activeStore.value.loading.value)
  const error = computed(() => activeStore.value.error.value)
  const failedSources = computed(() => activeStore.value.failedSources.value)
  const successfulSources = computed(() => activeStore.value.successfulSources.value)
  const hasLoaded = computed(() => activeStore.value.hasLoaded.value)
  const totalCount = computed(() => activeStore.value.totalCount.value)
  const isComplete = computed(() => activeStore.value.isComplete.value)
  const isBackgroundLoading = computed(() => activeStore.value.backgroundLoading.value)
  let hasRequestedLoad = false

  const isInitialLoading = computed(() => loading.value && !hasLoaded.value)
  const isRetrying = computed(
    () => loading.value && hasLoaded.value && !isBackgroundLoading.value,
  )
  const loadedCount = computed(() => places.value.length)
  const isPartialFailure = computed(
    () => hasLoaded.value && successfulSources.value.length > 0 && failedSources.value.length > 0,
  )
  const isTotalFailure = computed(
    () => hasLoaded.value && successfulSources.value.length === 0 && failedSources.value.length > 0,
  )
  const isEmpty = computed(
    () => hasLoaded.value && !isTotalFailure.value && places.value.length === 0,
  )

  /**
   * Visit Seoul 장소 스냅샷을 여러 청크로 불러와 하나의 장소 목록으로 합친다.
   * @param {{ force?: boolean }} [options] 완료된 세션 캐시도 새로 받을지 여부
   * @returns {Promise<void>}
   */
  async function load(options = {}) {
    hasRequestedLoad = true
    const force = options?.force === true
    const lang = locale.value
    const store = getLocaleStore(lang)
    const {
      places: storePlaces,
      loading: storeLoading,
      error: storeError,
      failedSources: storeFailedSources,
      successfulSources: storeSuccessfulSources,
      hasLoaded: storeHasLoaded,
      totalCount: storeTotalCount,
      isComplete: storeIsComplete,
      backgroundLoading,
    } = store

    // 같은 언어의 다른 화면이 이미 요청 중이면 그 Promise를 그대로 공유한다.
    if (store.inFlight) return store.inFlight

    // 완전한 카탈로그는 현재 SPA 세션에서 재사용한다.
    if (
      !force &&
      storeHasLoaded.value &&
      storeIsComplete.value &&
      storeFailedSources.value.length === 0
    ) {
      return
    }

    const task = (async () => {
      const hadUsableData = storeHasLoaded.value && storePlaces.value.length > 0
      storeLoading.value = true
      backgroundLoading.value = false
      storeError.value = null

      try {
        const index = await fetchVisitSeoulPlacesIndex(lang)
        const chunkEntries = createChunkEntries(index.chunks.slice(0, MAX_CHUNKS))
        const validChunkKeys = new Set(chunkEntries.map(({ key }) => key))
        for (const key of store.chunkItems.keys()) {
          if (!validChunkKeys.has(key)) store.chunkItems.delete(key)
        }

        storeTotalCount.value = index.totalCount ?? 0

        if (chunkEntries.length === 0) {
          storePlaces.value = []
          storeSuccessfulSources.value = [VISITSEOUL_SOURCE.key]
          storeFailedSources.value = []
          storeHasLoaded.value = true
          storeIsComplete.value = true
          return
        }

        // 첫 청크가 도착하면 즉시 화면에 반영하고, 나머지는 백그라운드에서 이어 받는다.
        const [firstEntry, ...restEntries] = chunkEntries
        const first = await fetchVisitSeoulPlacesChunk(lang, firstEntry.chunk)
        store.chunkItems.set(firstEntry.key, uniqueItems(first.items))
        const mergedAfterFirst = mergeChunkPlaces(store.chunkItems, chunkEntries)

        storeSuccessfulSources.value = [VISITSEOUL_SOURCE.key]
        storeFailedSources.value = []
        storeHasLoaded.value = true
        storeIsComplete.value = restEntries.length === 0
        if (!hadUsableData) {
          storePlaces.value = mergedAfterFirst
          backgroundLoading.value = restEntries.length > 0
        }

        if (restEntries.length === 0) {
          // 새로고침 중 기존 데이터를 유지했다면 최신 단일 청크 결과로 교체한다.
          storePlaces.value = mergedAfterFirst
          return
        }

        const { failed } = await runWithRetrySweeps(
          restEntries,
          async (entry) => {
            const result = await fetchVisitSeoulPlacesChunk(lang, entry.chunk)
            store.chunkItems.set(entry.key, uniqueItems(result.items))
            // 전체 요청이 끝날 때까지 기다리지 않고 성공한 청크를 인덱스 순서로 반영한다.
            storePlaces.value = mergeChunkPlaces(store.chunkItems, chunkEntries)
            return result
          },
          { batchSize: PAGE_BATCH_SIZE, maxSweeps: PAGE_RETRY_SWEEPS },
        )

        // 이번 재시도에서 실패한 청크는 이전 성공 결과를 보존한다.
        storePlaces.value = mergeChunkPlaces(store.chunkItems, chunkEntries)
        storeFailedSources.value = failed.length > 0 ? [VISITSEOUL_SOURCE] : []
        storeIsComplete.value = failed.length === 0
      } catch {
        if (!hadUsableData) {
          storePlaces.value = []
          storeSuccessfulSources.value = []
          storeTotalCount.value = 0
          storeError.value = '장소 정보를 불러오지 못했습니다.'
        }
        storeFailedSources.value = [VISITSEOUL_SOURCE]
        storeHasLoaded.value = true
        storeIsComplete.value = false
      } finally {
        backgroundLoading.value = false
        storeLoading.value = false
      }
    })()

    store.inFlight = task
    try {
      await task
    } finally {
      if (store.inFlight === task) store.inFlight = null
    }
  }

  // 컴포넌트에서 사용 중인 경우 언어 변경 시 해당 언어 저장소로 즉시 전환해 로드한다.
  // 컴포넌트 밖 단위 테스트에서 영구 watcher가 남지 않도록 활성 scope가 있을 때만 등록한다.
  if (getCurrentScope()) {
    watch(locale, () => {
      if (hasRequestedLoad) void load()
    })
  }

  return {
    places,
    loading,
    error,
    failedSources,
    hasLoaded,
    totalCount,
    loadedCount,
    isComplete,
    isBackgroundLoading,
    isInitialLoading,
    isRetrying,
    isPartialFailure,
    isTotalFailure,
    isEmpty,
    load,
  }
}
