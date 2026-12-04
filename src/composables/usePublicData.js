import { ref, computed } from 'vue'
import { loadJsonData } from '@/services/dataLoader.js'
import { normalizePublicData } from '@/utils/normalize.js'

/**
 * 공공데이터 로딩 상태를 관리하는 Composable.
 *
 * - 생성 시 자동으로 로드하지 않는다. FE 개발자가 load(source) 를 명시적으로 호출해야 한다.
 * - 새 load 호출 시 이전 요청을 취소하고 이전 오류를 초기화한다.
 * - 오래된(stale) 요청이 최신 결과를 덮어쓰지 않도록 보호한다.
 * - UI 를 직접 다루지 않으며, 반응형 상태만 노출한다.
 *
 * @returns {{
 *   data: import('vue').Ref<import('@/types/types.js').NormalizedPlace[]>,
 *   rawData: import('vue').Ref<import('@/types/types.js').RawPublicData|null>,
 *   loading: import('vue').Ref<boolean>,
 *   error: import('vue').Ref<string|null>,
 *   isEmpty: import('vue').ComputedRef<boolean>,
 *   load: (source: import('@/types/types.js').PublicDataSourceKey) => Promise<void>,
 *   cancel: () => void,
 *   reset: () => void,
 * }} 반응형 상태와 제어 함수
 */
export function usePublicData() {
  /** @type {import('vue').Ref<import('@/types/types.js').NormalizedPlace[]>} */
  const data = ref([])
  /** @type {import('vue').Ref<import('@/types/types.js').RawPublicData|null>} */
  const rawData = ref(null)
  const loading = ref(false)
  /** @type {import('vue').Ref<string|null>} */
  const error = ref(null)

  // 최초 로드 완료 여부. isEmpty 가 로드 이전에 참이 되지 않도록 하기 위해 사용한다.
  const hasLoaded = ref(false)

  // 진행 중 요청의 취소 컨트롤러와, stale 판별용 요청 순번.
  /** @type {AbortController|null} */
  let controller = null
  let requestId = 0

  // 로드가 완료되었고, 오류·로딩 상태가 아니며, 결과가 비어 있을 때만 참이다.
  const isEmpty = computed(
    () => hasLoaded.value && !loading.value && error.value === null && data.value.length === 0,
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
   * 지정한 소스의 공공데이터를 불러와 정규화 결과를 상태에 반영한다.
   * @param {import('@/types/types.js').PublicDataSourceKey} source 지원하는 소스 키
   * @returns {Promise<void>}
   */
  async function load(source) {
    // 이전 요청을 취소하고 새 요청을 시작한다.
    cancel()

    const currentId = ++requestId
    const localController = new AbortController()
    controller = localController

    loading.value = true
    error.value = null // 새 요청 시작 시 이전 오류를 초기화한다.

    try {
      const raw = await loadJsonData(source, localController.signal)
      const normalized = normalizePublicData(raw)

      // 더 새로운 요청이 시작되었으면 결과를 반영하지 않는다. (stale 방지)
      if (currentId !== requestId) {
        return
      }

      rawData.value = raw
      data.value = normalized
      hasLoaded.value = true
    } catch (err) {
      // 이미 새 요청으로 대체된 경우, 오래된 오류는 무시한다.
      if (currentId !== requestId) {
        return
      }
      // 취소된 요청은 오류 상태로 취급하지 않는다.
      if (localController.signal.aborted) {
        return
      }
      error.value = err instanceof Error ? err.message : '데이터를 불러오지 못했습니다.'
      data.value = []
      rawData.value = null
    } finally {
      // 이 요청이 여전히 최신일 때만 로딩 상태를 정리한다.
      if (currentId === requestId) {
        loading.value = false
        controller = null
      }
    }
  }

  /**
   * 모든 상태를 초기값으로 되돌리고 진행 중 요청을 무효화한다.
   * @returns {void}
   */
  function reset() {
    cancel()
    // 진행 중이던(이미 취소된) 요청의 뒤늦은 완료가 상태를 건드리지 못하도록 순번을 올린다.
    requestId += 1
    data.value = []
    rawData.value = null
    error.value = null
    hasLoaded.value = false
  }

  return { data, rawData, loading, error, isEmpty, load, cancel, reset }
}
