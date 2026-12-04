/**
 * @file NAVER 지도에 전달할 좌표와 앱 길찾기 URL을 안전하게 생성한다.
 */

export const SEOUL_COORDINATE_BOUNDS = Object.freeze({
  minLat: 37.413,
  maxLat: 37.715,
  minLng: 126.734,
  maxLng: 127.269,
})

const ROUTE_MODES = new Set(['public', 'car', 'walk', 'bicycle'])
const WEB_MAP_SEARCH_URL = 'https://map.naver.com/p/search/'

/**
 * 지도 검색에 사용할 문자열을 정리한다.
 * @param {unknown} value 원본 문자열
 * @returns {string}
 */
function normalizeSearchText(value) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : ''
}

/**
 * 표기상 공백 차이가 있어도 같은 주소 조각인지 비교할 수 있게 만든다.
 * @param {string} value 정리된 검색 문자열
 * @returns {string}
 */
function toComparableSearchText(value) {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/g, '')
}

/**
 * 장소의 주소와 상세주소를 중복 없이 합쳐 지도 목적지명을 만든다.
 * 주소 정보가 하나라도 있으면 제목을 섞지 않고, 주소 정보가 모두 없을 때만 제목을 사용한다.
 *
 * @param {{
 *   address?: unknown,
 *   detailAddress?: unknown,
 *   title?: unknown,
 * }} place 장소 정보
 * @returns {string|null}
 */
export function createNaverDestinationName(place) {
  const address = normalizeSearchText(place?.address)
  const detailAddress = normalizeSearchText(place?.detailAddress)

  if (address !== '' && detailAddress !== '') {
    const comparableAddress = toComparableSearchText(address)
    const comparableDetailAddress = toComparableSearchText(detailAddress)

    if (comparableAddress.includes(comparableDetailAddress)) return address
    if (comparableDetailAddress.includes(comparableAddress)) return detailAddress
    return `${address} ${detailAddress}`
  }

  const destinationAddress = address || detailAddress
  if (destinationAddress !== '') return destinationAddress

  const title = normalizeSearchText(place?.title)
  return title === '' ? null : title
}

/**
 * 숫자 또는 숫자 문자열을 유한한 좌표 값으로 변환한다.
 * @param {unknown} value 원본 좌표 값
 * @returns {number|null}
 */
function toFiniteCoordinate(value) {
  if (typeof value === 'string' && value.trim() === '') return null
  if (typeof value !== 'string' && typeof value !== 'number') return null

  const coordinate = Number(value)
  return Number.isFinite(coordinate) ? coordinate : null
}

/**
 * 서울을 포함하는 경계 상자 안의 위·경도만 정규화한다.
 * 원본 값을 변경하지 않는다.
 *
 * @param {unknown} lat 위도
 * @param {unknown} lng 경도
 * @returns {{ lat: number, lng: number }|null}
 */
export function normalizeSeoulCoordinates(lat, lng) {
  const normalizedLat = toFiniteCoordinate(lat)
  const normalizedLng = toFiniteCoordinate(lng)

  if (normalizedLat === null || normalizedLng === null) return null
  if (
    normalizedLat < SEOUL_COORDINATE_BOUNDS.minLat ||
    normalizedLat > SEOUL_COORDINATE_BOUNDS.maxLat ||
    normalizedLng < SEOUL_COORDINATE_BOUNDS.minLng ||
    normalizedLng > SEOUL_COORDINATE_BOUNDS.maxLng
  ) {
    return null
  }

  return { lat: normalizedLat, lng: normalizedLng }
}

/**
 * 서울권 좌표인지 확인한다.
 * @param {unknown} lat 위도
 * @param {unknown} lng 경도
 * @returns {boolean}
 */
export function isValidSeoulCoordinate(lat, lng) {
  return normalizeSeoulCoordinates(lat, lng) !== null
}

/**
 * 현재 위치에서 목적지까지 NAVER 지도 앱 길찾기를 여는 공식 URL Scheme을 만든다.
 * 좌표, 앱 식별자 또는 이동 수단이 유효하지 않으면 링크를 만들지 않는다.
 *
 * @param {{
 *   lat: unknown,
 *   lng: unknown,
 *   name?: unknown,
 *   appName: unknown,
 *   mode?: 'public'|'car'|'walk'|'bicycle',
 * }} options 길찾기 옵션
 * @returns {string|null}
 */
export function createNaverDirectionsUrl(options) {
  const coordinates = normalizeSeoulCoordinates(options?.lat, options?.lng)
  const appName = typeof options?.appName === 'string' ? options.appName.trim() : ''
  const mode = options?.mode ?? 'public'

  if (coordinates === null || appName === '' || !ROUTE_MODES.has(mode)) return null

  const params = new URLSearchParams({
    dlat: String(coordinates.lat),
    dlng: String(coordinates.lng),
  })
  const name = typeof options?.name === 'string' ? options.name.trim() : ''
  if (name !== '') params.set('dname', name)
  params.set('appname', appName)

  return `nmap://route/${mode}?${params.toString()}`
}

/**
 * 앱 딥링크를 열 수 없는 환경에서 사용할 NAVER 지도 웹 검색 URL을 만든다.
 * @param {unknown} query 장소명과 주소를 합친 검색어
 * @returns {string|null}
 */
export function createNaverMapSearchUrl(query) {
  const normalizedQuery = typeof query === 'string' ? query.trim() : ''
  if (normalizedQuery === '') return null
  return `${WEB_MAP_SEARCH_URL}${encodeURIComponent(normalizedQuery)}`
}
