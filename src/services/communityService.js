/**
 * @file 커뮤니티 게시글을 동일 출처 Netlify Function 으로만 주고받는 브라우저 서비스.
 * 비밀번호 검증은 서버에서만 수행하며, 서버 응답에는 비밀번호가 절대 포함되지 않는다.
 */

const POSTS_ENDPOINT = '/.netlify/functions/posts'

/**
 * 응답을 JSON으로 파싱하고, 실패 상태면 서버 오류 메시지로 Error를 던진다.
 * @param {Response} response fetch 응답
 * @param {string} fallbackMessage 서버 오류 메시지가 없을 때 사용할 기본 메시지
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
 * 전체 게시글 목록을 불러온다. (비밀번호 필드는 서버에서 이미 제거된 상태)
 * @param {AbortSignal} [signal] 요청 취소용 시그널 (선택)
 * @returns {Promise<Record<string, unknown>[]>}
 * @throws {Error} 요청 취소 / 네트워크·서버 오류 시
 */
export async function fetchCommunityPosts(signal) {
  let response
  try {
    response = await fetch(POSTS_ENDPOINT, { signal })
  } catch (err) {
    if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
      throw new Error('게시글 요청이 취소되었습니다.', { cause: err })
    }
    throw new Error('게시글을 불러오지 못했습니다.', { cause: err })
  }
  const data = await parseJsonOrThrow(response, '게시글을 불러오지 못했습니다.')
  return Array.isArray(data?.posts) ? data.posts : []
}

/**
 * 게시글을 새로 등록한다.
 * @param {{ title: string, content: string, password: string, tagsInput: string }} payload
 * @returns {Promise<Record<string, unknown>>} 등록된 게시글 (비밀번호 제외)
 * @throws {Error} 검증 실패 / 네트워크·서버 오류 시
 */
export async function createCommunityPost(payload) {
  let response
  try {
    response = await fetch(POSTS_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  } catch (err) {
    throw new Error('게시글을 등록하지 못했습니다.', { cause: err })
  }
  const data = await parseJsonOrThrow(response, '게시글을 등록하지 못했습니다.')
  return /** @type {Record<string, unknown>} */ (data.post)
}

/**
 * 비밀번호를 검증한 뒤 게시글 내용을 수정한다.
 * @param {string} id 게시글 id
 * @param {{ title: string, content: string, password: string, tagsInput: string }} payload
 * @returns {Promise<Record<string, unknown>>} 수정된 게시글 (비밀번호 제외)
 * @throws {Error} 비밀번호 불일치 / 검증 실패 / 네트워크·서버 오류 시
 */
export async function updateCommunityPost(id, payload) {
  let response
  try {
    response = await fetch(POSTS_ENDPOINT, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...payload }),
    })
  } catch (err) {
    throw new Error('게시글을 수정하지 못했습니다.', { cause: err })
  }
  const data = await parseJsonOrThrow(response, '게시글을 수정하지 못했습니다.')
  return /** @type {Record<string, unknown>} */ (data.post)
}

/**
 * 비밀번호를 검증한 뒤 게시글을 삭제한다.
 * @param {string} id 게시글 id
 * @param {string} password 삭제용 비밀번호
 * @returns {Promise<boolean>} 성공 여부 (비밀번호 불일치·게시글 없음·네트워크 오류 시 false)
 */
export async function deleteCommunityPost(id, password) {
  let response
  try {
    response = await fetch(POSTS_ENDPOINT, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, password }),
    })
  } catch {
    return false
  }
  return response.ok
}

/**
 * 좋아요·좋아요 취소·조회수 같은 비밀번호 없는 공개 반응을 서버에 반영한다.
 * @param {string} id 게시글 id
 * @param {'like'|'unlike'|'view'} action 반응 종류
 * @returns {Promise<Record<string, unknown>>} 갱신된 게시글 (비밀번호 제외)
 * @throws {Error} 네트워크·서버 오류 시
 */
export async function reactToCommunityPost(id, action) {
  let response
  try {
    response = await fetch(POSTS_ENDPOINT, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action }),
    })
  } catch (err) {
    throw new Error('게시글 반응을 처리하지 못했습니다.', { cause: err })
  }
  const data = await parseJsonOrThrow(response, '게시글 반응을 처리하지 못했습니다.')
  return /** @type {Record<string, unknown>} */ (data.post)
}
