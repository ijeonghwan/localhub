/**
 * @file 정규화된 공공데이터를 렌더링 라이브러리에 독립적인 차트 데이터로 변환하는 순수 함수 모음.
 * 색상·축·범례 등 렌더링 설정은 다루지 않으며, 오직 데이터 집계·변환만 담당한다.
 * 코드→라벨 매핑 데이터가 아직 없으므로 그룹 키는 원본 코드 문자열을 그대로 사용한다.
 */

/**
 * 집계 기준으로 허용하는 정규화 필드 목록. (임의 필드/중첩 접근 방지)
 * @type {ReadonlyArray<import('@/types/types.js').SupportedGroupField>}
 */
const SUPPORTED_GROUP_FIELDS = Object.freeze(['contentTypeId', 'districtCode'])

// 데이터셋 이름을 지정하지 않았을 때 사용하는 기본 라벨.
const DEFAULT_DATASET_LABEL = '장소 수'

/**
 * 집계 기준으로 사용할 수 있는 필드 목록을 반환한다.
 * @returns {import('@/types/types.js').SupportedGroupField[]} 지원 필드 배열
 */
export function getSupportedGroupFields() {
  return [...SUPPORTED_GROUP_FIELDS]
}

/**
 * 정규화 레코드를 지정한 필드값 기준으로 집계한다.
 * null·undefined·빈 문자열·공백만 있는 값은 건너뛴다.
 * 원본 배열을 변형하지 않으며, 개수 내림차순(동률 시 한국어 로케일 기준)으로 정렬한다.
 *
 * @param {import('@/types/types.js').NormalizedPlace[]} items 정규화 레코드 배열
 * @param {import('@/types/types.js').SupportedGroupField} field 집계 기준 필드
 * @returns {import('@/types/types.js').GroupedCount[]} 집계 결과 배열 (새 배열)
 * @throws {Error} items 가 배열이 아니거나 지원하지 않는 필드일 때 (한국어 메시지)
 */
export function countByField(items, field) {
  if (!Array.isArray(items)) {
    throw new Error('집계할 데이터는 배열이어야 합니다.')
  }
  if (!SUPPORTED_GROUP_FIELDS.includes(field)) {
    throw new Error('지원하지 않는 집계 기준입니다.')
  }

  /** @type {Map<string, number>} */
  const counts = new Map()
  for (const item of items) {
    if (item === null || typeof item !== 'object') {
      continue
    }
    const rawValue = item[field]
    if (rawValue === null || rawValue === undefined) {
      continue
    }
    const key = String(rawValue).trim()
    if (key === '') {
      continue
    }
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }

  const result = Array.from(counts, ([key, count]) => ({ key, count }))
  // 개수 내림차순, 동률이면 한국어 로케일 기준으로 안정적 정렬한다.
  result.sort((a, b) => (b.count !== a.count ? b.count - a.count : a.key.localeCompare(b.key, 'ko')))
  return result
}

/**
 * 집계 결과를 렌더링 라이브러리 독립적인 차트 데이터 계약으로 변환한다.
 * 빈 입력은 빈 labels·datasets 를 안전하게 반환한다.
 * 잘못된 항목은 0 으로 조용히 변환하지 않고 오류를 던진다.
 *
 * @param {import('@/types/types.js').GroupedCount[]} entries 집계 결과 배열
 * @param {{ datasetLabel?: string }} [options] 데이터셋 라벨 옵션 (한국어)
 * @returns {import('@/types/types.js').ChartData} 차트 데이터
 * @throws {Error} entries 나 개별 항목 구조가 올바르지 않을 때 (한국어 메시지)
 */
export function createChartData(entries, options = {}) {
  if (!Array.isArray(entries)) {
    throw new Error('차트 데이터 형식이 올바르지 않습니다.')
  }

  const datasetLabel =
    typeof options.datasetLabel === 'string' && options.datasetLabel.trim() !== ''
      ? options.datasetLabel
      : DEFAULT_DATASET_LABEL

  if (entries.length === 0) {
    return { labels: [], datasets: [] }
  }

  const labels = []
  const data = []
  for (const entry of entries) {
    if (
      entry === null ||
      typeof entry !== 'object' ||
      typeof entry.key !== 'string' ||
      typeof entry.count !== 'number' ||
      !Number.isFinite(entry.count)
    ) {
      throw new Error('차트 데이터 형식이 올바르지 않습니다.')
    }
    labels.push(entry.key)
    data.push(entry.count)
  }

  return {
    labels,
    datasets: [{ label: datasetLabel, data }],
  }
}

/**
 * 집계와 차트 변환을 한 번에 수행하는 편의 함수.
 * countByField 와 createChartData 의 조합이며, 집계 로직을 중복하지 않는다.
 *
 * @param {import('@/types/types.js').NormalizedPlace[]} items 정규화 레코드 배열
 * @param {import('@/types/types.js').SupportedGroupField} field 집계 기준 필드
 * @param {{ datasetLabel?: string }} [options] 데이터셋 라벨 옵션 (한국어)
 * @returns {import('@/types/types.js').ChartData} 차트 데이터
 * @throws {Error} 집계·변환 과정에서 입력이 올바르지 않을 때 (한국어 메시지)
 */
export function createFieldChartData(items, field, options = {}) {
  return createChartData(countByField(items, field), options)
}

/**
 * 정규화 레코드의 간단한 요약 통계를 계산한다.
 * 확정된 정규화 필드(image·lng·lat)만 사용하며, 비율은 계산하지 않는다.
 * 좌표 유효 조건: lng·lat 이 모두 유한한 숫자일 때.
 *
 * @param {import('@/types/types.js').NormalizedPlace[]} items 정규화 레코드 배열
 * @returns {import('@/types/types.js').ChartSummary} 요약 통계
 * @throws {Error} items 가 배열이 아닐 때 (한국어 메시지)
 */
export function createSummary(items) {
  if (!Array.isArray(items)) {
    throw new Error('집계할 데이터는 배열이어야 합니다.')
  }

  let withImage = 0
  let withCoordinates = 0
  for (const item of items) {
    if (item === null || typeof item !== 'object') {
      continue
    }
    if (typeof item.image === 'string' && item.image !== '') {
      withImage += 1
    }
    if (Number.isFinite(item.lng) && Number.isFinite(item.lat)) {
      withCoordinates += 1
    }
  }

  const total = items.length
  return { total, withImage, withoutImage: total - withImage, withCoordinates }
}
