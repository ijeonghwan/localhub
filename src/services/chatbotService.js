/**
 * @file 챗봇 요청을 동일 출처 Netlify Function 으로만 전송하는 브라우저 서비스.
 * OpenAI 키·엔드포인트·인증 로직을 전혀 알지 못하며, Vue 코드에서 OpenAI 를 직접 호출하지 않도록 격리한다.
 */

// 동일 출처 Netlify Function 엔드포인트. 임의의 외부 URL 을 직접 호출하지 않는다.
const CHAT_ENDPOINT = '/.netlify/functions/chat'

// 서버와 동일한 메시지 길이 상한. (전송 전 로컬 1차 검증용)
const MAX_MESSAGE_LENGTH = 2000
const DEFAULT_LOCALE = 'ko'

/**
 * 챗봇 메시지를 서버 함수로 전송하고 정규화된 응답 문자열을 반환한다.
 *
 * @param {{
 *   message: string,
 *   history?: import('@/types/types.js').ChatMessage[],
 *   locale?: import('@/types/types.js').Locale,
 *   signal?: AbortSignal,
 * }} request 요청
 * @returns {Promise<string>} 챗봇 응답 문자열(reply)
 * @throws {Error} 로컬 검증 실패 / 요청 취소 / 네트워크·서버 오류 시
 */
export async function sendChatMessage(request) {
  const message = typeof request?.message === 'string' ? request.message.trim() : ''
  if (message === '') {
    throw new Error('메시지를 입력해 주세요.')
  }
  if (message.length > MAX_MESSAGE_LENGTH) {
    throw new Error('메시지가 너무 깁니다.')
  }
  const history = Array.isArray(request?.history) ? request.history : []
  const locale = request?.locale ?? DEFAULT_LOCALE

  let response
  try {
    response = await fetch(CHAT_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, history, locale }),
      signal: request?.signal,
    })
  } catch (err) {
    // 취소와 실제 네트워크 오류를 구분한다.
    if (request?.signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
      throw new Error('챗봇 요청이 취소되었습니다.', { cause: err })
    }
    throw new Error('챗봇 응답을 불러오지 못했습니다.', { cause: err })
  }

  let data
  try {
    data = await response.json()
  } catch (err) {
    if (request?.signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
      throw new Error('챗봇 요청이 취소되었습니다.', { cause: err })
    }
    throw new Error('챗봇 응답을 불러오지 못했습니다.', { cause: err })
  }

  if (!response.ok) {
    // 서버가 내려준 한국어 오류 메시지를 우선 사용하고, 없으면 기본 메시지를 쓴다.
    const serverError =
      typeof data?.error === 'string' && data.error !== '' ? data.error : '챗봇 응답을 불러오지 못했습니다.'
    throw new Error(serverError)
  }

  if (typeof data?.reply !== 'string' || data.reply === '') {
    throw new Error('챗봇 응답을 불러오지 못했습니다.')
  }

  return data.reply
}
