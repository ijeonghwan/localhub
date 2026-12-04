import { toFiniteNumberOrNull } from './normalize.js'

/**
 * @file 축제(축제공연행사) 데이터 전용 정규화·날짜 검증·월별 필터·상태 계산 순수 함수 모음.
 * 원본 객체를 변형하지 않으며, 확정된 소스 필드만 사용한다.
 * createdtime·modifiedtime 은 축제 날짜로 취급하지 않고, 제목·이미지·주소로 날짜를 추론하지 않는다.
 *
 * 날짜 표현: 비교·직렬화에 안정적인 정규 YYYYMMDD 문자열을 보관한다.
 * (고정 폭 0-패딩이므로 문자열 비교가 곧 날짜 순서와 일치한다.)
 * 로컬 Date 가 필요할 때는 연·월·일을 분해해 parseFestivalDate 로만 변환한다.
 */

/**
 * 숫자를 2자리 0-패딩 문자열로 만든다.
 * @param {number} n
 * @returns {string}
 */
function pad2(n) {
  return String(n).padStart(2, '0')
}

/**
 * 문자열 필드를 정리한다. 문자열이 아니거나 빈 문자열이면 null 을 반환한다.
 * @param {unknown} value
 * @returns {string|null}
 */
function toNonEmptyStringOrNull(value) {
  return typeof value === 'string' && value !== '' ? value : null
}

/**
 * 값이 유효한 축제 날짜(정확히 8자리 YYYYMMDD, 실제 그레고리력 날짜)인지 검사한다.
 * 불가능한 날짜(예: 20260230), 월 00/13, 일 00 을 거부한다.
 * @param {unknown} value
 * @returns {boolean}
 */
export function isValidFestivalDate(value) {
  if (typeof value !== 'string' || !/^\d{8}$/.test(value)) {
    return false
  }
  const year = Number(value.slice(0, 4))
  const month = Number(value.slice(4, 6))
  const day = Number(value.slice(6, 8))
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false
  }
  // 실제 존재하는 날짜인지 로컬 달력으로 확인한다. (UTC 이동 없음)
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
}

/**
 * 정규 YYYYMMDD 문자열을 로컬 Date 로 변환한다. 유효하지 않으면 null.
 * @param {unknown} value
 * @returns {Date|null}
 */
export function parseFestivalDate(value) {
  if (!isValidFestivalDate(value)) {
    return null
  }
  const year = Number(value.slice(0, 4))
  const month = Number(value.slice(4, 6))
  const day = Number(value.slice(6, 8))
  return new Date(year, month - 1, day)
}

/**
 * 정규 YYYYMMDD 문자열을 표시용 'YYYY-MM-DD' 로 변환한다. 유효하지 않으면 null.
 * @param {unknown} value
 * @returns {string|null}
 */
export function formatFestivalDate(value) {
  if (!isValidFestivalDate(value)) {
    return null
  }
  return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`
}

/**
 * 로컬 Date 를 정규 YYYYMMDD 문자열로 변환한다. (UTC 이동 없음)
 * @param {Date} date
 * @returns {string}
 */
function toCanonicalDate(date) {
  return `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}`
}

/**
 * 시작·종료 원본 값으로부터 날짜 상태와 정규 날짜를 분류한다.
 * @param {unknown} start 원본 eventstartdate
 * @param {unknown} end 원본 eventenddate
 * @returns {{ dateStatus: import('@/types/types.js').FestivalDateStatus, startDate: string|null, endDate: string|null }}
 */
function classifyFestivalDates(start, end) {
  const startEmpty = typeof start !== 'string' || start.trim() === ''
  const endEmpty = typeof end !== 'string' || end.trim() === ''

  // 두 날짜가 모두 비어 있으면 미검증.
  if (startEmpty && endEmpty) {
    return { dateStatus: 'unverified', startDate: null, endDate: null }
  }
  // 한쪽만 존재하면 오류. (미검증으로 조용히 처리하지 않는다.)
  if (startEmpty !== endEmpty) {
    return { dateStatus: 'invalid', startDate: null, endDate: null }
  }
  // 둘 다 값이 있으면 형식·논리 검증.
  if (!isValidFestivalDate(start) || !isValidFestivalDate(end) || start > end) {
    return { dateStatus: 'invalid', startDate: null, endDate: null }
  }
  return { dateStatus: 'verified', startDate: start, endDate: end }
}

/**
 * 원본 축제 항목 하나를 정규화한다.
 * 필수값(contentid, title)이 없으면 null 을 반환해 상위에서 건너뛰게 한다. 원본은 변형하지 않는다.
 * @param {Record<string, unknown>} raw 원본 항목
 * @returns {import('@/types/types.js').NormalizedFestival|null}
 */
export function normalizeFestivalRecord(raw) {
  if (raw === null || typeof raw !== 'object') {
    return null
  }
  const id = typeof raw.contentid === 'string' ? raw.contentid : ''
  const title = typeof raw.title === 'string' ? raw.title : ''
  if (id === '' || title === '') {
    return null
  }

  const { dateStatus, startDate, endDate } = classifyFestivalDates(
    raw.eventstartdate,
    raw.eventenddate,
  )

  return {
    id,
    title,
    address: toNonEmptyStringOrNull(raw.addr1),
    detailAddress: toNonEmptyStringOrNull(raw.addr2),
    districtCode: toNonEmptyStringOrNull(raw.lDongSignguCd),
    image: toNonEmptyStringOrNull(raw.firstimage),
    telephone: toNonEmptyStringOrNull(raw.tel),
    lng: toFiniteNumberOrNull(raw.mapx),
    lat: toFiniteNumberOrNull(raw.mapy),
    startDate,
    endDate,
    dateStatus,
  }
}

/**
 * 원본 축제 JSON 전체를 정규화 배열로 변환한다. 원본은 변형하지 않는다.
 * @param {import('@/types/types.js').RawPublicData} rawData 원본 JSON 객체
 * @returns {import('@/types/types.js').NormalizedFestival[]}
 * @throws {Error} 최상위 구조가 올바르지 않을 때
 */
export function normalizeFestivalData(rawData) {
  if (rawData === null || typeof rawData !== 'object' || Array.isArray(rawData)) {
    throw new Error('축제 데이터 형식이 올바르지 않습니다.')
  }
  if (!('items' in rawData) || !Array.isArray(rawData.items)) {
    throw new Error('축제 데이터 형식이 올바르지 않습니다.')
  }

  const result = []
  for (const raw of rawData.items) {
    const normalized = normalizeFestivalRecord(raw)
    if (normalized !== null) {
      result.push(normalized)
    }
  }
  return result
}

/**
 * 연도·월 입력을 검증한다.
 * @param {number} year
 * @param {number} month 1~12
 * @throws {Error} 유효하지 않을 때
 */
function validateYearMonth(year, month) {
  if (
    !Number.isInteger(year) ||
    year < 1 ||
    year > 9999 ||
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12
  ) {
    throw new Error('연도와 월을 확인해 주세요.')
  }
}

/**
 * 축제 목록을 시작일 오름차순으로 정렬한다. 동률이면 제목을 한국어 로케일로 비교한다.
 * 전달된 배열을 그대로 정렬하므로, 호출부는 새 배열을 넘겨야 한다.
 * @param {import('@/types/types.js').NormalizedFestival[]} list
 * @returns {import('@/types/types.js').NormalizedFestival[]}
 */
function sortFestivals(list) {
  return list.sort((a, b) => {
    if (a.startDate !== b.startDate) {
      return a.startDate < b.startDate ? -1 : 1
    }
    return a.title.localeCompare(b.title, 'ko')
  })
}

/**
 * 지정한 연·월과 기간이 겹치는 유효(verified) 축제만 반환한다.
 * 겹침 규칙: festivalStart <= monthEnd AND festivalEnd >= monthStart.
 * unverified·invalid 는 제외한다. 입력을 변형하지 않는다.
 *
 * @param {import('@/types/types.js').NormalizedFestival[]} festivals 정규화 축제 배열
 * @param {number} year 연도
 * @param {number} month 월 (1~12)
 * @returns {import('@/types/types.js').NormalizedFestival[]} 시작일 오름차순 정렬 결과
 * @throws {Error} festivals 가 배열이 아니거나 연·월이 유효하지 않을 때
 */
export function filterFestivalsByMonth(festivals, year, month) {
  if (!Array.isArray(festivals)) {
    throw new Error('축제 데이터 형식이 올바르지 않습니다.')
  }
  validateYearMonth(year, month)

  const monthStart = `${year}${pad2(month)}01`
  const lastDay = new Date(year, month, 0).getDate() // 해당 월의 마지막 날
  const monthEnd = `${year}${pad2(month)}${pad2(lastDay)}`

  const matched = festivals.filter(
    (f) =>
      f &&
      f.dateStatus === 'verified' &&
      f.startDate <= monthEnd &&
      f.endDate >= monthStart,
  )
  return sortFestivals(matched)
}

/**
 * 지정한 날짜에 진행 중인 유효(verified) 축제만 반환한다. (startDate <= date <= endDate)
 * @param {import('@/types/types.js').NormalizedFestival[]} festivals 정규화 축제 배열
 * @param {Date|string} date 로컬 Date 또는 정규 YYYYMMDD 문자열
 * @returns {import('@/types/types.js').NormalizedFestival[]} 시작일 오름차순 정렬 결과
 * @throws {Error} festivals 가 배열이 아니거나 날짜가 유효하지 않을 때
 */
export function filterFestivalsByDate(festivals, date) {
  if (!Array.isArray(festivals)) {
    throw new Error('축제 데이터 형식이 올바르지 않습니다.')
  }
  const canonical = date instanceof Date ? toCanonicalDate(date) : date
  if (!isValidFestivalDate(canonical)) {
    throw new Error('축제 날짜 형식이 올바르지 않습니다.')
  }

  const matched = festivals.filter(
    (f) =>
      f &&
      f.dateStatus === 'verified' &&
      f.startDate <= canonical &&
      f.endDate >= canonical,
  )
  return sortFestivals(matched)
}

/**
 * 기준 날짜 대비 축제 진행 상태를 계산한다. 시각(시/분)은 무시하며 시작·종료일은 포함(inclusive)이다.
 * @param {import('@/types/types.js').NormalizedFestival} festival 정규화 축제
 * @param {Date} [referenceDate] 기준 날짜 (미지정 시 현재 로컬 날짜)
 * @returns {import('@/types/types.js').FestivalStatus}
 */
export function getFestivalStatus(festival, referenceDate) {
  if (festival === null || typeof festival !== 'object') {
    return 'invalid'
  }
  if (festival.dateStatus === 'unverified') {
    return 'unverified'
  }
  if (festival.dateStatus !== 'verified') {
    return 'invalid'
  }
  const reference = referenceDate instanceof Date ? referenceDate : new Date()
  const today = toCanonicalDate(reference)
  if (today < festival.startDate) {
    return 'upcoming'
  }
  if (today > festival.endDate) {
    return 'ended'
  }
  return 'ongoing'
}

/**
 * 축제 목록의 요약 통계를 계산한다. 실제 런타임 개수를 사용한다.
 * unverified 는 표시 가능한 캘린더 이벤트로 세지 않는다.
 * @param {import('@/types/types.js').NormalizedFestival[]} festivals 정규화 축제 배열
 * @param {number} [visibleInMonth] 선택 월에 표시되는 유효 축제 수
 * @returns {import('@/types/types.js').FestivalCalendarSummary}
 * @throws {Error} festivals 가 배열이 아닐 때
 */
export function createFestivalSummary(festivals, visibleInMonth) {
  if (!Array.isArray(festivals)) {
    throw new Error('축제 데이터 형식이 올바르지 않습니다.')
  }
  let verified = 0
  let unverified = 0
  let invalid = 0
  for (const f of festivals) {
    if (f === null || typeof f !== 'object') {
      continue
    }
    if (f.dateStatus === 'verified') {
      verified += 1
    } else if (f.dateStatus === 'unverified') {
      unverified += 1
    } else {
      invalid += 1
    }
  }
  return {
    total: festivals.length,
    verified,
    unverified,
    invalid,
    visibleInMonth: Number.isInteger(visibleInMonth) ? visibleInMonth : 0,
  }
}
