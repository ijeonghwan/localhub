/**
 * @file Visit Seoul 관광 정보를 동일 출처 Netlify Function 프록시로만 조회하는 브라우저 서비스.
 * API 키·업스트림 주소를 전혀 알지 못하며, Vue 코드에서 외부 API를 직접 호출하지 않도록 격리한다.
 */

const VISITSEOUL_ENDPOINT = '/.netlify/functions/visitseoul'

/**
 * 프록시 응답을 JSON으로 파싱하고, 실패 상태면 서버 오류 메시지로 Error를 던진다.
 * @param {Response} response fetch 응답
 * @param {string} fallbackMessage 서버 오류 메시지가 없을 때 기본 메시지
 * @returns {Promise<Record<string, unknown>>}
 * @throws {Error}
 */
async function parseJsonOrThrow(response, fallbackMessage) {
  let data
  try {
    data = await response.json()
  } catch (err) {
    throw new Error(fallbackMessage, { cause: err })
  }
  if (!response.ok) {
    const serverError =
      typeof data?.error === 'string' && data.error !== '' ? data.error : fallbackMessage
    throw new Error(serverError)
  }
  return data
}

/**
 * 프록시에 GET 요청을 보낸다.
 * @param {Record<string, string>} query 쿼리 파라미터
 * @param {string} fallbackMessage 오류 기본 메시지
 * @param {AbortSignal} [signal] 요청 취소용 시그널
 * @returns {Promise<Record<string, unknown>>}
 * @throws {Error} 요청 취소 / 네트워크·서버 오류 시
 */
async function requestProxy(query, fallbackMessage, signal) {
  const params = new URLSearchParams(query)
  let response
  try {
    response = await fetch(`${VISITSEOUL_ENDPOINT}?${params.toString()}`, { signal })
  } catch (err) {
    if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
      throw new Error('관광 정보 요청이 취소되었습니다.', { cause: err })
    }
    throw new Error(fallbackMessage, { cause: err })
  }
  return parseJsonOrThrow(response, fallbackMessage)
}

/**
 * Visit Seoul 표준 카테고리 목록을 조회한다.
 * @param {AbortSignal} [signal] 요청 취소용 시그널
 * @returns {Promise<Array<{ com_ctgry_sn: string, ctgry_nm: string, ctgry_path: string, ctgry_level: number }>>}
 */
export async function fetchVisitSeoulCategories(signal) {
  const data = await requestProxy(
    { resource: 'categories' },
    '카테고리 정보를 불러오지 못했습니다.',
    signal,
  )
  return Array.isArray(data?.data) ? data.data : []
}

/**
 * 콘텐츠 목록 한 페이지를 조회한다.
 * @param {{ category?: string, lang?: string, page?: number, keyword?: string }} options 조회 옵션
 * @param {AbortSignal} [signal] 요청 취소용 시그널
 * @returns {Promise<{ items: Record<string, unknown>[], totalCount: number, pageSize: number }>}
 */
export async function fetchVisitSeoulContents(options = {}, signal) {
  /** @type {Record<string, string>} */
  const query = { resource: 'list' }
  if (options.category) query.category = options.category
  if (options.lang) query.lang = options.lang
  if (options.page) query.page = String(options.page)
  if (options.keyword) query.keyword = options.keyword

  const data = await requestProxy(query, '관광 정보를 불러오지 못했습니다.', signal)
  return {
    items: Array.isArray(data?.data) ? data.data : [],
    totalCount: Number(data?.paging?.total_count) || 0,
    pageSize: Number(data?.paging?.page_size) || 50,
  }
}

/**
 * 콘텐츠 상세 정보(주소·좌표·일정·연락처 포함)를 조회한다.
 * @param {string} cid 콘텐츠 일련번호
 * @param {AbortSignal} [signal] 요청 취소용 시그널
 * @returns {Promise<Record<string, unknown>>}
 */
export async function fetchVisitSeoulContentDetail(cid, signal) {
  const data = await requestProxy(
    { resource: 'info', cid },
    '상세 정보를 불러오지 못했습니다.',
    signal,
  )
  return data?.data && typeof data.data === 'object' ? data.data : {}
}
