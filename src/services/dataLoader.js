/**
 * @file 정적 공공데이터 JSON 파일을 브라우저 fetch API 로 로드하는 서비스 계층.
 * 임의의 외부 URL 접근을 막기 위해, 미리 정의한 소스 키 → 파일명 매핑만 허용한다.
 */

/**
 * public/data/seoul 아래에 실제 존재하는 파일과 정확히 일치하는 매핑.
 * 값은 검증된 실제 파일명이며, 존재하지 않는 파일(예: 음식점)은 포함하지 않는다.
 * @type {Readonly<Record<import('@/types/types.js').PublicDataSourceKey, string>>}
 */
const SOURCE_FILE_MAP = Object.freeze({
  touristAttractions: '서울_관광지.json',
  culturalFacilities: '서울_문화시설.json',
  leisureSports: '서울_레포츠.json',
  accommodations: '서울_숙박.json',
  shopping: '서울_쇼핑.json',
  travelCourses: '서울_여행코스.json',
  festivals: '서울_축제공연행사.json',
})

// 데이터 파일이 위치한 기준 경로. Netlify base 경로를 고려해 BASE_URL 을 접두어로 사용한다.
const DATA_BASE_PATH = 'data/seoul'

/**
 * 지원하는 소스 키 목록을 반환한다.
 * @returns {import('@/types/types.js').PublicDataSourceKey[]} 지원 소스 키 배열
 */
export function getSupportedSources() {
  return /** @type {import('@/types/types.js').PublicDataSourceKey[]} */ (
    Object.keys(SOURCE_FILE_MAP)
  )
}

/**
 * 지정한 소스 키에 해당하는 정적 JSON 파일을 불러온다.
 * 원본 JSON 을 필드 변형 없이 그대로 반환한다.
 *
 * @param {import('@/types/types.js').PublicDataSourceKey} source 지원하는 소스 키
 * @param {AbortSignal} [signal] 요청 취소용 시그널 (선택)
 * @returns {Promise<import('@/types/types.js').RawPublicData>} 파싱된 원본 JSON 객체
 * @throws {Error} 알 수 없는 소스 키 / 네트워크·HTTP 실패 / JSON 파싱 실패 / 요청 취소 시 (모두 한국어 메시지)
 */
export async function loadJsonData(source, signal) {
  const filename = SOURCE_FILE_MAP[source]
  if (!filename) {
    throw new Error('요청한 데이터 종류를 찾을 수 없습니다.')
  }

  // 한글 파일명을 안전하게 처리하기 위해 인코딩한다. (경로 구분자는 파일명에 포함되지 않음)
  const url = `${import.meta.env.BASE_URL}${DATA_BASE_PATH}/${encodeURIComponent(filename)}`

  let response
  try {
    response = await fetch(url, { signal })
  } catch (err) {
    // 사용자에 의한 취소와 실제 네트워크 오류를 구분한다.
    if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
      throw new Error('데이터 요청이 취소되었습니다.', { cause: err })
    }
    throw new Error('데이터를 불러오지 못했습니다.', { cause: err })
  }

  if (!response.ok) {
    throw new Error('데이터를 불러오지 못했습니다.')
  }

  let json
  try {
    json = await response.json()
  } catch (err) {
    // 본문 수신 중 취소되었을 수 있으므로 취소를 먼저 구분한다.
    if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
      throw new Error('데이터 요청이 취소되었습니다.', { cause: err })
    }
    throw new Error('데이터 형식이 올바르지 않습니다.', { cause: err })
  }

  // 최상위가 순수 객체인지 검증한다. null·배열·원시값은 지원하지 않는 형식이다.
  if (json === null || typeof json !== 'object' || Array.isArray(json)) {
    throw new Error('데이터 형식이 올바르지 않습니다.')
  }

  return json
}
