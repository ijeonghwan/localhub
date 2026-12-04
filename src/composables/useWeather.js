import { computed, ref } from 'vue'
import { fetchWeatherForecast } from '@/services/weatherService.js'

/** @type {import('@/types/types.js').WeatherView[]} */
const VIEWS = ['current', 'hourly', 'daily']

/**
 * 좌표 기준 날씨 예보를 관리하는 Composable. (UI 를 렌더링하지 않음)
 *
 * - 생성 시 자동으로 로드하지 않는다. FE 가 load(lat, lng) 를 명시적으로 호출해야 한다.
 * - 새 load 호출 시 이전 요청을 취소하고, 오래된(stale) 응답이 최신 결과를 덮어쓰지 않도록 보호한다.
 *
 * @returns {{
 *   weather: import('vue').Ref<import('@/types/types.js').NormalizedWeather|null>,
 *   loading: import('vue').Ref<boolean>,
 *   error: import('vue').Ref<string|null>,
 *   view: import('vue').Ref<import('@/types/types.js').WeatherView>,
 *   isEmpty: import('vue').ComputedRef<boolean>,
 *   setView: (nextView: import('@/types/types.js').WeatherView) => void,
 *   load: (lat: unknown, lng: unknown) => Promise<void>,
 *   cancel: () => void,
 * }} 반응형 상태와 제어 함수
 */
export function useWeather() {
  /** @type {import('vue').Ref<import('@/types/types.js').NormalizedWeather|null>} */
  const weather = ref(null)
  const loading = ref(false)
  /** @type {import('vue').Ref<string|null>} */
  const error = ref(null)
  /** @type {import('vue').Ref<import('@/types/types.js').WeatherView>} */
  const view = ref('current')
  const hasLoaded = ref(false)

  /** @type {AbortController|null} */
  let controller = null
  let requestId = 0

  const isEmpty = computed(
    () => hasLoaded.value && !loading.value && error.value === null && weather.value === null,
  )

  /**
   * 진행 중인 요청을 취소한다.
   * @returns {void}
   */
  function cancel() {
    if (controller !== null) {
      controller.abort()
      controller = null
    }
    loading.value = false
  }

  /**
   * 표시 구간(현재/시간별/주간)을 변경한다.
   * @param {import('@/types/types.js').WeatherView} nextView 다음 구간
   * @returns {void}
   */
  function setView(nextView) {
    if (VIEWS.includes(nextView)) view.value = nextView
  }

  /**
   * 좌표 기준 날씨 예보를 불러와 상태에 반영한다.
   * @param {unknown} lat 위도
   * @param {unknown} lng 경도
   * @returns {Promise<void>}
   */
  async function load(lat, lng) {
    cancel()
    const currentId = ++requestId
    const localController = new AbortController()
    controller = localController

    loading.value = true
    error.value = null

    try {
      const result = await fetchWeatherForecast({ lat, lng, signal: localController.signal })
      if (currentId !== requestId) return
      weather.value = result
      hasLoaded.value = true
    } catch (err) {
      if (currentId !== requestId) return
      if (localController.signal.aborted) return
      error.value = err instanceof Error ? err.message : '날씨 정보를 불러오지 못했습니다.'
      weather.value = null
    } finally {
      if (currentId === requestId) {
        loading.value = false
        controller = null
      }
    }
  }

  return { weather, loading, error, view, isEmpty, setView, load, cancel }
}
