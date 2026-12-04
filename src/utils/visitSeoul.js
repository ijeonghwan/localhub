/**
 * @file Visit Seoul API 원본 항목을 앱 표준 스키마(NormalizedPlace/NormalizedFestival)로 변환하는 순수 함수 모음.
 */
import { isValidFestivalDate } from './festival.js'

const CATEGORY_FALLBACKS = Object.freeze({
  ko: '서울 추천지',
  en: 'Seoul Picks',
  ja: 'ソウルのおすすめ',
})

/**
 * 값이 비어 있지 않은 문자열이면 트림해 반환하고, 아니면 null 을 반환한다.
 * @param {unknown} value 원본 값
 * @returns {string|null}
 */
function toNonEmptyStringOrNull(value) {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

/**
 * 값을 유한한 숫자 또는 null 로 변환한다.
 * @param {unknown} value 원본 값
 * @returns {number|null}
 */
function toFiniteNumberOrNull(value) {
  if (value === null || value === undefined || value === '') return null
  const num = Number(value)
  return Number.isFinite(num) ? num : null
}

function findCanonicalContentId(item, sourceId) {
  if (!Array.isArray(item.multi_lang_list)) return sourceId
  const korean = item.multi_lang_list.find((entry) => entry?.lang_code_id === 'ko')
  return toNonEmptyStringOrNull(korean?.cid) ?? sourceId
}

/**
 * 'YYYY.MM.DD' 형식의 Visit Seoul 날짜를 정규 'YYYYMMDD' 문자열로 변환한다.
 * 형식이 다르거나 불가능한 날짜면 null 을 반환한다.
 * @param {unknown} value 원본 날짜 문자열
 * @returns {string|null}
 */
export function toCanonicalVisitSeoulDate(value) {
  if (typeof value !== 'string') return null
  const match = value.trim().match(/^(\d{4})[.\-/](\d{2})[.\-/](\d{2})$/)
  if (!match) return null
  const canonical = `${match[1]}${match[2]}${match[3]}`
  return isValidFestivalDate(canonical) ? canonical : null
}

/**
 * cate_depth(" 문화관광 > 전시시설")에서 지정한 깊이의 카테고리명을 추출한다.
 * @param {unknown} cateDepth 원본 카테고리 경로 문자열 또는 경로 배열
 * @param {'first'|'last'} [depth] 추출 위치 (기본 'first' = 최상위)
 * @returns {string|null}
 */
export function extractCategoryName(cateDepth, depth = 'first') {
  const source = Array.isArray(cateDepth) ? cateDepth : String(cateDepth ?? '').split('>')
  const segments = source
    .map((segment) => (typeof segment === 'string' ? segment.trim() : ''))
    .filter(Boolean)
  if (segments.length === 0) return null
  return depth === 'last' ? segments[segments.length - 1] : segments[0]
}

/**
 * Visit Seoul 카테고리 경로의 최상위 분류가 축제·행사·공연인지 판별한다.
 * 하위 분류나 제목은 보지 않아 일반 장소가 우연히 축제 키워드를 포함해도 섞이지 않게 한다.
 *
 * @param {unknown} cateDepth 원본 카테고리 경로 문자열 또는 경로 배열
 * @returns {boolean} 한국어·영어·일본어 축제 최상위 카테고리 여부
 */
export function isVisitSeoulFestivalCategory(cateDepth) {
  const topCategory = extractCategoryName(cateDepth)
  if (topCategory === null) return false

  const normalized = topCategory.normalize('NFKC').toLocaleLowerCase('en-US')
  if (/\b(?:festivals?|events?|performances?)\b/u.test(normalized)) return true

  return [
    '축제',
    '행사',
    '공연',
    'イベント',
    'フェスティバル',
    '祭り',
    '祭典',
    '公演',
    '催し',
  ].some((keyword) => normalized.includes(keyword))
}

/**
 * Visit Seoul 목록 항목 하나를 NormalizedPlace 스키마로 변환한다.
 * 목록 응답에는 주소·좌표가 없으므로 해당 필드는 null 로 두고,
 * 상세 조회(mergeVisitSeoulDetail) 시점에 보강한다.
 * 필수값(cid, post_sj)이 없으면 null 을 반환해 상위에서 건너뛰게 한다.
 *
 * @param {Record<string, unknown>} item 원본 목록 항목
 * @param {'ko'|'en'|'ja'} [locale] 응답에 언어 코드가 없을 때 사용할 요청 언어
 * @returns {(import('@/types/types.js').NormalizedPlace & { sourceId: string, category: string, summary: string|null })|null}
 */
export function normalizeVisitSeoulListItem(item, locale = 'ko') {
  if (item === null || typeof item !== 'object') return null
  const id = toNonEmptyStringOrNull(item.cid)
  const title = toNonEmptyStringOrNull(item.post_sj)
  if (!id || !title) return null
  const canonicalId = findCanonicalContentId(item, id)

  const itemLocale = toNonEmptyStringOrNull(item.lang_code_id) ?? locale
  const categoryFallback = CATEGORY_FALLBACKS[itemLocale] ?? CATEGORY_FALLBACKS.ko
  const category = extractCategoryName(item.cate_depth) ?? categoryFallback

  return {
    id: canonicalId,
    sourceId: id,
    title,
    address: null,
    // 홈 통계는 화면에 표시하는 최상위 카테고리와 같은 단위로 묶는다.
    contentTypeId: category,
    districtCode: null,
    image: toNonEmptyStringOrNull(item.main_img),
    lng: null,
    lat: null,
    category,
    summary: toNonEmptyStringOrNull(item.sumry),
  }
}

/**
 * Visit Seoul 목록 항목 하나를 NormalizedFestival 스키마로 변환한다.
 * 목록 응답에 일정 필드가 있으면 사용하고, 없으면 dateStatus 'unverified' 로 분류해
 * 기존 축제 캘린더의 "날짜 미확인" 흐름을 그대로 태운다.
 *
 * @param {Record<string, unknown>} item 원본 목록 항목
 * @returns {(import('@/types/types.js').NormalizedFestival & { sourceId: string })|null}
 */
export function normalizeVisitSeoulFestival(item) {
  if (item === null || typeof item !== 'object') return null
  const id = toNonEmptyStringOrNull(item.cid)
  const title = toNonEmptyStringOrNull(item.post_sj)
  if (!id || !title) return null
  const canonicalId = findCanonicalContentId(item, id)

  const startDate = toCanonicalVisitSeoulDate(item.schdul_info_bgnde)
  const endDate = toCanonicalVisitSeoulDate(item.schdul_info_endde)
  const hasBoth = startDate !== null && endDate !== null && startDate <= endDate

  return {
    id: canonicalId,
    sourceId: id,
    title,
    address: null,
    detailAddress: null,
    districtCode: null,
    image: toNonEmptyStringOrNull(item.main_img),
    telephone: null,
    lng: null,
    lat: null,
    startDate: hasBoth ? startDate : null,
    endDate: hasBoth ? endDate : null,
    dateStatus: hasBoth ? 'verified' : 'unverified',
  }
}

/**
 * 상세 조회 응답에서 목록 항목에 보강할 필드(주소·좌표·연락처·일정)만 추출한다.
 * 값이 없는 필드는 결과에 포함하지 않아, 기존 값을 덮어쓰지 않는다.
 *
 * @param {Record<string, unknown>} detail 상세 조회 원본 응답(data)
 * @returns {Record<string, unknown>} 병합용 부분 객체
 */
export function extractVisitSeoulDetailFields(detail) {
  if (detail === null || typeof detail !== 'object') return {}

  /** @type {Record<string, unknown>} */
  const merged = {}
  const traffic = detail.traffic && typeof detail.traffic === 'object' ? detail.traffic : {}
  const extra = detail.extra && typeof detail.extra === 'object' ? detail.extra : {}

  const address = toNonEmptyStringOrNull(traffic.new_adres) ?? toNonEmptyStringOrNull(traffic.adres)
  if (address) merged.address = address

  const lat = toFiniteNumberOrNull(traffic.map_position_y)
  const lng = toFiniteNumberOrNull(traffic.map_position_x)
  if (lat !== null && lng !== null) {
    merged.lat = lat
    merged.lng = lng
  }

  const telephone = toNonEmptyStringOrNull(extra.cmmn_telno)
  if (telephone) merged.telephone = telephone

  const startDate = toCanonicalVisitSeoulDate(detail.schdul_info_bgnde)
  const endDate = toCanonicalVisitSeoulDate(detail.schdul_info_endde)
  if (startDate !== null && endDate !== null && startDate <= endDate) {
    merged.startDate = startDate
    merged.endDate = endDate
    merged.dateStatus = 'verified'
  }

  return merged
}
