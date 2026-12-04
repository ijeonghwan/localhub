/* global process */
/**
 * @file Visit Seoul API(api-call.visitseoul.net)를 대신 호출하는 프록시 Netlify Function.
 * API 키는 서버에만 보관하고, 브라우저는 이 동일 출처 함수만 호출한다.
 * 응답에 CDN 캐시 헤더를 붙여 Function 호출 횟수(크레딧)를 최소화한다.
 */

const API_BASE = 'https://api-call.visitseoul.net/api/v1'
const REQUEST_TIMEOUT_MS = 15000
const SUPPORTED_LANGS = new Set(['ko', 'en', 'ja'])
const MAX_PAGE_NO = 200
const MAX_KEYWORD_LENGTH = 50

// Visit Seoul API가 정상 요청에도 간헐적으로 5xx를 반환해 재시도로 보완한다.
const UPSTREAM_MAX_ATTEMPTS = 3
const UPSTREAM_RETRY_DELAY_MS = 250

/**
 * 지정한 시간(ms) 동안 대기한다.
 * @param {number} ms 대기 시간(ms)
 * @returns {Promise<void>}
 */
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

// 리소스별 CDN 캐시 시간(초). 카테고리·상세는 자주 변하지 않아 길게 캐시한다.
const CDN_CACHE_SECONDS = Object.freeze({
  categories: 86400,
  list: 3600,
  info: 86400,
})

/**
 * JSON 응답을 생성한다. CDN 캐시 시간을 리소스별로 지정한다.
 * @param {number} status HTTP 상태 코드
 * @param {unknown} data 응답 본문
 * @param {number} [cdnSeconds] CDN 캐시 시간(초), 없으면 캐시하지 않음
 * @returns {Response}
 */
function jsonResponse(status, data, cdnSeconds) {
  const headers = { 'content-type': 'application/json; charset=utf-8' }
  if (status === 200 && cdnSeconds) {
    headers['cache-control'] = 'public, max-age=300'
    headers['netlify-cdn-cache-control'] =
      `public, s-maxage=${cdnSeconds}, stale-while-revalidate=86400`
  }
  return new Response(JSON.stringify(data), { status, headers })
}

/**
 * Visit Seoul API를 호출한다. (업스트림 통신 격리)
 * @param {{ apiKey: string, path: string, method: 'GET'|'POST', body?: Record<string, unknown> }} params
 * @returns {Promise<Response>}
 */
function requestVisitSeoul({ apiKey, path, method, body }) {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  /** @type {RequestInit} */
  const options = {
    method,
    headers: {
      'VISITSEOUL-API-KEY': apiKey,
      Accept: 'application/json;charset=UTF-8',
      ...(body ? { 'Content-Type': 'application/json;charset=UTF-8' } : {}),
    },
    signal: controller.signal,
  }
  if (body) options.body = JSON.stringify(body)
  return fetch(`${API_BASE}${path}`, options).finally(() => clearTimeout(timeoutId))
}

/**
 * Visit Seoul API를 호출하고, 간헐적인 5xx 응답은 짧게 재시도한다.
 * @param {{ apiKey: string, path: string, method: 'GET'|'POST', body?: Record<string, unknown> }} params
 * @returns {Promise<Response>}
 * @throws {Error} 모든 시도가 실패했을 때 (마지막 오류를 그대로 던짐)
 */
async function requestVisitSeoulWithRetry(params) {
  let lastResponse = null
  let lastError = null

  for (let attempt = 1; attempt <= UPSTREAM_MAX_ATTEMPTS; attempt += 1) {
    try {
      const response = await requestVisitSeoul(params)
      if (response.ok) return response
      lastResponse = response
    } catch (err) {
      lastError = err
      // 타임아웃(사용자 취소가 아닌 우리 쪽 타임아웃)은 재시도해도 소용없을 가능성이 높지만,
      // Visit Seoul 쪽의 일시적 지연일 수도 있어 동일하게 재시도 대상에 포함한다.
    }
    if (attempt < UPSTREAM_MAX_ATTEMPTS) {
      await delay(UPSTREAM_RETRY_DELAY_MS * attempt)
    }
  }

  if (lastResponse) return lastResponse
  throw lastError
}

/**
 * 쿼리 파라미터를 검증해 업스트림 요청 명세로 변환한다.
 * 허용된 리소스·파라미터만 통과시키고, 임의 경로/값 주입을 막는다.
 * @param {URLSearchParams} params 요청 쿼리
 * @returns {{ ok: true, resource: keyof typeof CDN_CACHE_SECONDS, path: string, method: 'GET'|'POST', body?: Record<string, unknown> } | { ok: false, status: number, error: string }}
 */
function buildUpstreamRequest(params) {
  const resource = params.get('resource')

  if (resource === 'categories') {
    return { ok: true, resource, path: '/category/list', method: 'GET' }
  }

  if (resource === 'list') {
    /** @type {Record<string, unknown>} */
    const body = {}
    const lang = params.get('lang') ?? 'ko'
    if (!SUPPORTED_LANGS.has(lang)) {
      return { ok: false, status: 400, error: '지원하지 않는 언어입니다.' }
    }
    body.lang_code_id = lang

    const category = params.get('category')
    if (category) {
      if (!/^[A-Za-z0-9]{1,20}$/.test(category)) {
        return { ok: false, status: 400, error: '카테고리 코드가 올바르지 않습니다.' }
      }
      body.com_ctgry_sn = category
    }

    const keyword = params.get('keyword')
    if (keyword) {
      if (keyword.length > MAX_KEYWORD_LENGTH) {
        return { ok: false, status: 400, error: '검색어가 너무 깁니다.' }
      }
      body.keyword = keyword
    }

    const pageRaw = params.get('page') ?? '1'
    const page = Number(pageRaw)
    if (!Number.isInteger(page) || page < 1 || page > MAX_PAGE_NO) {
      return { ok: false, status: 400, error: '페이지 번호가 올바르지 않습니다.' }
    }
    body.page_no = page

    return { ok: true, resource, path: '/contents/list', method: 'POST', body }
  }

  if (resource === 'info') {
    const cid = params.get('cid')
    if (!cid || !/^[A-Za-z0-9]{1,30}$/.test(cid)) {
      return { ok: false, status: 400, error: '콘텐츠 ID가 올바르지 않습니다.' }
    }
    return { ok: true, resource, path: '/contents/info', method: 'POST', body: { cid } }
  }

  return { ok: false, status: 400, error: '요청 형식이 올바르지 않습니다.' }
}

/**
 * Visit Seoul API 프록시 핸들러.
 * @param {Request} req 표준 요청 객체
 * @returns {Promise<Response>}
 */
export default async function handler(req) {
  if (req.method !== 'GET') {
    return jsonResponse(405, { error: '허용되지 않은 요청 방식입니다.' })
  }

  const apiKey = process.env.VISITSEOUL_API_KEY
  if (typeof apiKey !== 'string' || apiKey.trim() === '') {
    // 키 존재 여부를 드러내지 않고 일반적인 서버 설정 오류만 반환한다.
    return jsonResponse(500, { error: '서버 설정을 확인해 주세요.' })
  }

  const spec = buildUpstreamRequest(new URL(req.url).searchParams)
  if (!spec.ok) {
    return jsonResponse(spec.status, { error: spec.error })
  }

  let upstream
  try {
    upstream = await requestVisitSeoulWithRetry({
      apiKey: apiKey.trim(),
      path: spec.path,
      method: spec.method,
      body: spec.body,
    })
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return jsonResponse(504, { error: '관광 정보 요청 시간이 초과되었습니다.' })
    }
    return jsonResponse(502, { error: '관광 정보를 불러오지 못했습니다.' })
  }

  if (!upstream.ok) {
    // 업스트림 원본 오류(키 오류 상세 등)는 브라우저에 노출하지 않는다.
    return jsonResponse(502, { error: '관광 정보를 불러오지 못했습니다.' })
  }

  let data
  try {
    data = await upstream.json()
  } catch {
    return jsonResponse(502, { error: '관광 정보 응답을 해석하지 못했습니다.' })
  }

  if (data?.result_code !== 200) {
    return jsonResponse(502, { error: '관광 정보를 불러오지 못했습니다.' })
  }

  return jsonResponse(200, data, CDN_CACHE_SECONDS[spec.resource])
}
