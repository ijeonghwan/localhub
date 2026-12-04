import { computed, getCurrentScope, ref, watch } from 'vue'
import { fetchVisitSeoulFestivalsSnapshot } from '@/services/visitSeoulSnapshotService.js'
import { filterFestivalsByMonth, createFestivalSummary } from '@/utils/festival.js'
import { useLocale } from '@/composables/useLocale.js'

// 언어별 상태와 요청을 모듈 범위에서 공유한다. 한 언어에서 시작한 요청은 사용자가
// 다른 언어로 전환해도 계속 진행되며, 완료 결과는 원래 언어 저장소에만 반영된다.
const localeStores = new Map()

function createLocaleStore() {
  return {
    festivals: ref([]),
    loading: ref(false),
    error: ref(null),
    hasLoaded: ref(false),
    isComplete: ref(false),
    inFlight: null,
    generation: 0,
  }
}

function getLocaleStore(locale) {
  if (!localeStores.has(locale)) {
    localeStores.set(locale, createLocaleStore())
  }
  return localeStores.get(locale)
}

function festivalErrorMessage(error) {
  if (error instanceof TypeError && /스냅샷.*형식|항목 형식/.test(error.message)) {
    return '축제 데이터 형식이 올바르지 않습니다.'
  }
  return '축제 데이터를 불러오지 못했습니다.'
}

/**
 * 정적 Visit Seoul 스냅샷 기반 축제 캘린더 상태를 제공한다.
 *
 * - 같은 언어를 사용하는 모든 인스턴스가 결과와 진행 중 요청을 공유한다.
 * - 언어를 바꾸면 활성 저장소만 전환하므로 이전 언어 요청을 취소하지 않는다.
 * - 성공한 스냅샷은 SPA 세션 동안 재사용하며 재방문 시 다시 요청하지 않는다.
 * - 선택 월은 각 화면 인스턴스가 독립적으로 관리한다.
 *
 * @returns {{
 *   festivals: import('vue').ComputedRef<import('@/types/types.js').NormalizedFestival[]>,
 *   visibleFestivals: import('vue').ComputedRef<import('@/types/types.js').NormalizedFestival[]>,
 *   loading: import('vue').ComputedRef<boolean>,
 *   error: import('vue').ComputedRef<string|null>,
 *   hasLoaded: import('vue').ComputedRef<boolean>,
 *   isComplete: import('vue').ComputedRef<boolean>,
 *   selectedYear: import('vue').Ref<number>,
 *   selectedMonth: import('vue').Ref<number>,
 *   summary: import('vue').ComputedRef<import('@/types/types.js').FestivalCalendarSummary>,
 *   isEmpty: import('vue').ComputedRef<boolean>,
 *   load: () => Promise<void>,
 *   setMonth: (year: number, month: number) => void,
 *   goToPreviousMonth: () => void,
 *   goToNextMonth: () => void,
 *   cancel: () => void,
 *   reset: () => void,
 * }} 반응형 상태와 제어 함수
 */
export function useFestivalCalendar() {
  const { locale } = useLocale()
  const activeStore = computed(() => getLocaleStore(locale.value))
  const festivals = computed(() => activeStore.value.festivals.value)
  const loading = computed(() => activeStore.value.loading.value)
  const error = computed(() => activeStore.value.error.value)
  const hasLoaded = computed(() => activeStore.value.hasLoaded.value)
  const isComplete = computed(() => activeStore.value.isComplete.value)
  let hasRequestedLoad = false

  // 초기 선택 월은 현재 로컬 연·월. 네트워크 로드는 load() 호출 시 시작한다.
  const now = new Date()
  const selectedYear = ref(now.getFullYear())
  const selectedMonth = ref(now.getMonth() + 1)

  const visibleFestivals = computed(() =>
    filterFestivalsByMonth(festivals.value, selectedYear.value, selectedMonth.value),
  )

  const summary = computed(() =>
    createFestivalSummary(festivals.value, visibleFestivals.value.length),
  )

  const isEmpty = computed(
    () =>
      hasLoaded.value &&
      !loading.value &&
      error.value === null &&
      visibleFestivals.value.length === 0,
  )

  /**
   * 활성 언어 요청의 화면 반영만 무효화한다. 실제 fetch는 중단하지 않아 서비스 캐시에
   * 결과를 남길 수 있고, 언어 전환만으로는 이 함수가 호출되지 않는다.
   * @returns {void}
   */
  function cancel() {
    const store = activeStore.value
    store.generation += 1
    store.inFlight = null
    store.loading.value = false
  }

  /**
   * 활성 언어의 축제 스냅샷을 한 번 읽어 공유 저장소에 반영한다.
   * @returns {Promise<void>}
   */
  async function load() {
    hasRequestedLoad = true
    const lang = locale.value
    const store = getLocaleStore(lang)

    if (store.inFlight) return store.inFlight
    if (store.hasLoaded.value && store.isComplete.value && store.error.value === null) return

    const generation = store.generation
    store.loading.value = true
    store.error.value = null
    store.isComplete.value = false

    const task = (async () => {
      try {
        const snapshot = await fetchVisitSeoulFestivalsSnapshot(lang)
        if (generation !== store.generation) return

        // 서비스가 스키마를 검증하며, 배열 참조만 복사해 캐시 원본의 우발적 변경을 막는다.
        store.festivals.value = snapshot.items.slice()
        store.hasLoaded.value = true
        store.isComplete.value = true
      } catch (err) {
        if (generation !== store.generation) return
        store.error.value = festivalErrorMessage(err)
        store.isComplete.value = false
      } finally {
        if (generation === store.generation) store.loading.value = false
      }
    })()

    store.inFlight = task
    try {
      await task
    } finally {
      if (store.inFlight === task) store.inFlight = null
    }
  }

  /**
   * 선택 월을 변경한다.
   * @param {number} year 연도
   * @param {number} month 월 (1~12)
   * @returns {void}
   * @throws {Error} 연·월이 유효하지 않을 때
   */
  function setMonth(year, month) {
    if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
      throw new Error('연도와 월을 확인해 주세요.')
    }
    selectedYear.value = year
    selectedMonth.value = month
  }

  /** 이전 달로 이동한다. */
  function goToPreviousMonth() {
    let year = selectedYear.value
    let month = selectedMonth.value - 1
    if (month < 1) {
      month = 12
      year -= 1
    }
    setMonth(year, month)
  }

  /** 다음 달로 이동한다. */
  function goToNextMonth() {
    let year = selectedYear.value
    let month = selectedMonth.value + 1
    if (month > 12) {
      month = 1
      year += 1
    }
    setMonth(year, month)
  }

  /**
   * 활성 언어 저장소와 선택 월을 초기화한다. 진행 중 fetch는 서비스 캐시를 위해 계속되지만
   * 세대 번호가 달라져 초기화된 저장소를 다시 채우지 못한다.
   */
  function reset() {
    const store = activeStore.value
    cancel()
    store.festivals.value = []
    store.error.value = null
    store.hasLoaded.value = false
    store.isComplete.value = false
    const today = new Date()
    selectedYear.value = today.getFullYear()
    selectedMonth.value = today.getMonth() + 1
  }

  // 한 번 로드를 시작한 화면은 언어 전환 시 대상 언어 저장소도 자동으로 준비한다.
  // 이전 언어의 store/inFlight에는 손대지 않으므로 해당 요청은 백그라운드에서 완료된다.
  if (getCurrentScope()) {
    watch(locale, () => {
      if (hasRequestedLoad) void load()
    })
  }

  return {
    festivals,
    visibleFestivals,
    loading,
    error,
    hasLoaded,
    isComplete,
    selectedYear,
    selectedMonth,
    summary,
    isEmpty,
    load,
    setMonth,
    goToPreviousMonth,
    goToNextMonth,
    cancel,
    reset,
  }
}
