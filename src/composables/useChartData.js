import { computed, toValue } from 'vue'
import { countByField, createChartData, getSupportedGroupFields } from '@/utils/chart.js'

/**
 * 반응형 정규화 데이터로부터 차트 데이터를 파생하는 Composable.
 *
 * - 네트워크 요청을 하지 않으며, 내부에서 usePublicData 를 호출하지 않는다.
 *   FE 개발자가 usePublicData 와 useChartData 를 명시적으로 조합한다.
 * - 소스 배열을 별도 ref 로 복제하지 않고 computed 로만 파생한다.
 * - 잘못된 정적 설정(지원하지 않는 필드)은 생성 시 즉시 오류로 알린다.
 * - 런타임에 데이터가 비어 있는 것은 오류가 아니라 빈 상태로 처리한다.
 *
 * @param {import('vue').Ref<import('@/types/types.js').NormalizedPlace[]> | (() => import('@/types/types.js').NormalizedPlace[])} source
 *   정규화 배열을 담은 Ref/ComputedRef 또는 getter
 * @param {{ field: import('@/types/types.js').SupportedGroupField, datasetLabel?: string }} options
 *   집계 기준 필드와 선택적 데이터셋 라벨(한국어)
 * @returns {{
 *   chartData: import('vue').ComputedRef<import('@/types/types.js').ChartData>,
 *   groupedData: import('vue').ComputedRef<import('@/types/types.js').GroupedCount[]>,
 *   total: import('vue').ComputedRef<number>,
 *   isEmpty: import('vue').ComputedRef<boolean>,
 * }} 반응형 파생 값
 * @throws {Error} 지원하지 않는 집계 기준을 지정했을 때 (한국어 메시지)
 */
export function useChartData(source, options) {
  const field = options?.field
  const datasetLabel = options?.datasetLabel

  // 정적 설정 검증: 지원하지 않는 필드는 생성 시점에 바로 알린다.
  if (!getSupportedGroupFields().includes(field)) {
    throw new Error('지원하지 않는 집계 기준입니다.')
  }

  const groupedData = computed(() => {
    const items = toValue(source)
    // 소스가 아직 배열이 아니면(초기 상태 등) 빈 집계로 처리한다.
    return Array.isArray(items) ? countByField(items, field) : []
  })

  const chartData = computed(() => createChartData(groupedData.value, { datasetLabel }))

  const total = computed(() => {
    const items = toValue(source)
    return Array.isArray(items) ? items.length : 0
  })

  const isEmpty = computed(() => groupedData.value.length === 0)

  return { chartData, groupedData, total, isEmpty }
}
