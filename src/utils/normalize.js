/**
 * @file TourAPI 원본 데이터를 앱 표준 형태로 변환하는 순수 함수 모음.
 * 원본 객체를 변형하지 않으며, 확정된 공통 필드만 다룬다.
 * 자치구명 변환은 코드 매핑 파일 부재로 아직 구현하지 않는다.
 */

/**
 * 원본 JSON 최상위 구조에서 항목 배열(items)을 안전하게 추출한다.
 * 유효하지만 비어 있는 데이터셋은 빈 배열을 반환하고,
 * 구조 자체가 지원되지 않으면 한국어 오류를 던진다. (잘못된 구조를 빈 데이터로 취급하지 않는다.)
 *
 * @param {import('@/types/types.js').RawPublicData} rawData 원본 JSON 객체
 * @returns {import('@/types/types.js').RawPlace[]} 원본 항목 배열
 * @throws {Error} 최상위 구조가 객체가 아니거나 items 배열이 없을 때
 */
export function extractItems(rawData) {
  if (rawData === null || typeof rawData !== 'object' || Array.isArray(rawData)) {
    throw new Error('데이터 형식이 올바르지 않습니다.')
  }

  // items 키가 아예 없으면 지원하지 않는 구조로 간주한다. (정상적인 빈 데이터와 구별)
  if (!('items' in rawData) || !Array.isArray(rawData.items)) {
    throw new Error('데이터 형식이 올바르지 않습니다.')
  }

  return rawData.items
}

/**
 * 문자열 좌표 등을 유한한 숫자로 변환한다. 변환할 수 없으면 null 을 반환한다.
 * @param {unknown} value 원본 값
 * @returns {number|null}
 */
export function toFiniteNumberOrNull(value) {
  if (value === null || value === undefined || value === '') {
    return null
  }
  const num = Number(value)
  return Number.isFinite(num) ? num : null
}

/**
 * 문자열 필드를 정리한다. 문자열이 아니거나 빈 문자열이면 null 을 반환한다.
 * @param {unknown} value 원본 값
 * @returns {string|null}
 */
function toNonEmptyStringOrNull(value) {
  return typeof value === 'string' && value !== '' ? value : null
}

/**
 * 원본 항목 하나를 표준 형태로 변환한다.
 * 필수 식별자(contentid) 또는 title 이 없으면 null 을 반환하여 상위에서 건너뛰게 한다.
 * 원본 객체는 변형하지 않는다.
 *
 * @param {import('@/types/types.js').RawPlace} raw 원본 항목
 * @returns {import('@/types/types.js').NormalizedPlace|null} 정규화 결과 또는 건너뛸 경우 null
 */
export function normalizeRecord(raw) {
  if (raw === null || typeof raw !== 'object') {
    return null
  }

  const id = typeof raw.contentid === 'string' ? raw.contentid : ''
  const title = typeof raw.title === 'string' ? raw.title : ''

  // 필수값이 없는 항목은 건너뛴다.
  if (id === '' || title === '') {
    return null
  }

  return {
    id,
    title,
    address: toNonEmptyStringOrNull(raw.addr1),
    contentTypeId: toNonEmptyStringOrNull(raw.contenttypeid),
    districtCode: toNonEmptyStringOrNull(raw.lDongSignguCd),
    image: toNonEmptyStringOrNull(raw.firstimage),
    lng: toFiniteNumberOrNull(raw.mapx),
    lat: toFiniteNumberOrNull(raw.mapy),
  }
}

/**
 * 원본 JSON 전체를 정규화된 배열로 변환한다.
 * 원본 데이터는 변형하지 않으며, 유효하지 않은 항목은 건너뛴다.
 *
 * @param {import('@/types/types.js').RawPublicData} rawData 원본 JSON 객체
 * @returns {import('@/types/types.js').NormalizedPlace[]} 정규화된 장소 배열
 * @throws {Error} 최상위 구조가 올바르지 않을 때 (extractItems 에서 발생)
 */
export function normalizePublicData(rawData) {
  const items = extractItems(rawData)
  const result = []
  for (const raw of items) {
    const normalized = normalizeRecord(raw)
    if (normalized !== null) {
      result.push(normalized)
    }
  }
  return result
}
