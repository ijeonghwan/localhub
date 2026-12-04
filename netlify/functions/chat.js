/* global process */
/**
 * @file 챗봇 요청을 처리하는 최소 Netlify Function (v2 형식).
 * OpenAI 시크릿 키를 서버에만 보관하고, 브라우저 대신 OpenAI API 를 호출하는 프록시 역할만 한다.
 * 대화 내용을 어디에도 저장하지 않으며, 업스트림 원본 오류를 브라우저에 노출하지 않는다.
 */

// OpenAI Chat Completions 엔드포인트. (공식 API 형식: choices[0].message.content 에 응답 텍스트)
const OPENAI_API_URL = 'https://api.openai.com/v1/chat/completions'

// 서버 기본 모델. 브라우저는 모델을 선택할 수 없으며, 운영에서는 OPENAI_MODEL 환경변수로만 덮어쓸 수 있다.
const DEFAULT_MODEL = 'gpt-5-mini'
const DEFAULT_LOCALE = 'ko'
const SUPPORTED_LOCALES = new Set(['ko', 'en', 'ja'])

// 요청 제한값.
const MAX_MESSAGE_LENGTH = 2000
const MAX_HISTORY_LENGTH = 20
const REQUEST_TIMEOUT_MS = 20000

// 검증된 locale만 이 고정 맵의 키로 사용한다. 브라우저 값을 프롬프트에 직접 삽입하지 않는다.
const RESPONSE_LANGUAGE_INSTRUCTIONS = Object.freeze({
  ko: 'Always answer politely in Korean.',
  en: 'Always answer politely in English.',
  ja: 'Always answer politely in Japanese.',
})

// 서버가 고정 제어하는 공통 시스템 지시문. 브라우저가 이 값을 바꿀 수 없다.
const SYSTEM_PROMPT_RULES = Object.freeze([
  'You are an assistant helping users of the LocalHub service.',
  'LocalHub is a static web application that provides public tourism, culture, and event information for Seoul.',
  'Focus on Seoul local information and questions about using LocalHub.',
  'Do not claim access to real-time weather, directions, maps, traffic, or other live information because those features are unavailable.',
  'Say honestly when information is uncertain or unavailable.',
  'No application dataset is provided in this conversation, so do not claim that you queried or verified LocalHub data.',
])

const SAFE_ERROR_MESSAGES = Object.freeze({
  ko: Object.freeze({
    methodNotAllowed: '허용되지 않은 요청 방식입니다.',
    invalidRequest: '요청 형식이 올바르지 않습니다.',
    emptyMessage: '메시지를 입력해 주세요.',
    messageTooLong: '메시지가 너무 깁니다.',
    historyTooLong: '대화 기록이 너무 깁니다.',
    serverConfig: '서버 설정을 확인해 주세요.',
    responseFailed: '챗봇 응답을 불러오지 못했습니다.',
    timeout: '챗봇 요청 시간이 초과되었습니다.',
  }),
  en: Object.freeze({
    methodNotAllowed: 'This request method is not allowed.',
    invalidRequest: 'The request format is invalid.',
    emptyMessage: 'Please enter a message.',
    messageTooLong: 'The message is too long.',
    historyTooLong: 'The conversation history is too long.',
    serverConfig: 'Please check the server configuration.',
    responseFailed: 'Unable to load a chatbot response.',
    timeout: 'The chatbot request timed out.',
  }),
  ja: Object.freeze({
    methodNotAllowed: '許可されていないリクエスト方法です。',
    invalidRequest: 'リクエスト形式が正しくありません。',
    emptyMessage: 'メッセージを入力してください。',
    messageTooLong: 'メッセージが長すぎます。',
    historyTooLong: '会話履歴が長すぎます。',
    serverConfig: 'サーバー設定を確認してください。',
    responseFailed: 'チャットボットの回答を読み込めませんでした。',
    timeout: 'チャットボットのリクエストがタイムアウトしました。',
  }),
})

/**
 * 검증된 locale에 맞는 안전한 오류 문구를 반환한다.
 * @param {import('../../src/types/types.js').Locale} locale 응답 언어
 * @param {keyof typeof SAFE_ERROR_MESSAGES.ko} key 오류 종류
 * @returns {string}
 */
function safeError(locale, key) {
  return SAFE_ERROR_MESSAGES[locale][key]
}

/**
 * JSON 응답을 생성한다.
 * @param {number} status HTTP 상태 코드
 * @param {import('../../src/types/types.js').ChatResponse | import('../../src/types/types.js').ChatErrorResponse} data 응답 본문
 * @returns {Response}
 */
function jsonResponse(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  })
}

/**
 * 사용할 모델을 결정한다. 서버 환경변수만 참조하며, 없으면 기본 모델을 쓴다.
 * @returns {string}
 */
function resolveModel() {
  const envModel = process.env.OPENAI_MODEL
  if (typeof envModel === 'string' && envModel.trim() !== '') {
    return envModel.trim()
  }
  return DEFAULT_MODEL
}

/**
 * 요청 본문을 검증한다. 브라우저가 보낸 민감 설정(system·model 등)은 신뢰하지 않는다.
 * @param {unknown} body 파싱된 요청 본문
 * @returns {{
 *   ok: true,
 *   message: string,
 *   history: import('../../src/types/types.js').ChatMessage[],
 *   locale: import('../../src/types/types.js').Locale,
 * }
 *   | { ok: false, status: number, error: string }}
 */
function validateChatRequest(body) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, status: 400, error: safeError(DEFAULT_LOCALE, 'invalidRequest') }
  }

  const { message, history, locale: requestedLocale } = /** @type {Record<string, unknown>} */ (body)

  if (requestedLocale !== undefined && !SUPPORTED_LOCALES.has(requestedLocale)) {
    return { ok: false, status: 400, error: safeError(DEFAULT_LOCALE, 'invalidRequest') }
  }
  const locale = /** @type {import('../../src/types/types.js').Locale} */ (
    requestedLocale ?? DEFAULT_LOCALE
  )

  if (typeof message !== 'string') {
    return { ok: false, status: 400, error: safeError(locale, 'invalidRequest') }
  }
  const trimmed = message.trim()
  if (trimmed === '') {
    return { ok: false, status: 400, error: safeError(locale, 'emptyMessage') }
  }
  if (message.length > MAX_MESSAGE_LENGTH) {
    return { ok: false, status: 400, error: safeError(locale, 'messageTooLong') }
  }

  /** @type {import('../../src/types/types.js').ChatMessage[]} */
  const normalizedHistory = []
  if (history !== undefined && history !== null) {
    if (!Array.isArray(history)) {
      return { ok: false, status: 400, error: safeError(locale, 'invalidRequest') }
    }
    if (history.length > MAX_HISTORY_LENGTH) {
      return { ok: false, status: 400, error: safeError(locale, 'historyTooLong') }
    }
    for (const entry of history) {
      if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
        return { ok: false, status: 400, error: safeError(locale, 'invalidRequest') }
      }
      // 브라우저는 user·assistant 역할만 보낼 수 있다. (system 은 서버 전용)
      if (entry.role !== 'user' && entry.role !== 'assistant') {
        return { ok: false, status: 400, error: safeError(locale, 'invalidRequest') }
      }
      if (typeof entry.content !== 'string' || entry.content.trim() === '') {
        return { ok: false, status: 400, error: safeError(locale, 'invalidRequest') }
      }
      if (entry.content.length > MAX_MESSAGE_LENGTH) {
        return { ok: false, status: 400, error: safeError(locale, 'historyTooLong') }
      }
      normalizedHistory.push({ role: entry.role, content: entry.content })
    }
  }

  return { ok: true, message: trimmed, history: normalizedHistory, locale }
}

/**
 * OpenAI 로 보낼 messages 배열을 구성한다. (업스트림 요청 구성 격리)
 * @param {string} message 사용자 메시지
 * @param {import('../../src/types/types.js').ChatMessage[]} history 검증된 대화 기록
 * @param {import('../../src/types/types.js').Locale} locale 검증된 응답 언어
 * @returns {Array<{ role: string, content: string }>}
 */
function buildOpenAIMessages(message, history, locale) {
  const systemPrompt = [RESPONSE_LANGUAGE_INSTRUCTIONS[locale], ...SYSTEM_PROMPT_RULES].join('\n')
  return [
    { role: 'system', content: systemPrompt },
    ...history,
    { role: 'user', content: message },
  ]
}

/**
 * OpenAI Chat Completions API 를 호출한다. (업스트림 통신 격리)
 * @param {{ apiKey: string, model: string, messages: Array<{role:string, content:string}>, signal: AbortSignal }} params
 * @returns {Promise<Response>}
 */
function requestOpenAI({ apiKey, model, messages, signal }) {
  return fetch(OPENAI_API_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    // 대화를 어디에도 저장하지 않는 정책에 맞춰, OpenAI 측 응답 저장도 명시적으로 비활성화한다.
    body: JSON.stringify({ model, messages, store: false }),
    signal,
  })
}

/**
 * 챗봇 요청을 처리하는 Netlify Function 핸들러.
 * @param {Request} req 표준 요청 객체
 * @returns {Promise<Response>}
 */
export default async function handler(req) {
  if (req.method !== 'POST') {
    return jsonResponse(405, { error: safeError(DEFAULT_LOCALE, 'methodNotAllowed') })
  }

  let body
  try {
    body = await req.json()
  } catch {
    return jsonResponse(400, { error: safeError(DEFAULT_LOCALE, 'invalidRequest') })
  }

  const validation = validateChatRequest(body)
  if (!validation.ok) {
    return jsonResponse(validation.status, { error: validation.error })
  }

  const apiKey = process.env.OPENAI_API_KEY
  if (typeof apiKey !== 'string' || apiKey.trim() === '') {
    // 키의 존재 여부를 드러내지 않고 일반적인 서버 설정 오류만 반환한다.
    return jsonResponse(500, { error: safeError(validation.locale, 'serverConfig') })
  }

  const messages = buildOpenAIMessages(
    validation.message,
    validation.history,
    validation.locale,
  )
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  try {
    const upstream = await requestOpenAI({
      apiKey,
      model: resolveModel(),
      messages,
      signal: controller.signal,
    })

    if (!upstream.ok) {
      // 업스트림 원본 오류(본문·헤더·요청 ID 등)는 브라우저에 노출하지 않는다.
      return jsonResponse(502, { error: safeError(validation.locale, 'responseFailed') })
    }

    let data
    try {
      data = await upstream.json()
    } catch {
      return jsonResponse(502, { error: safeError(validation.locale, 'responseFailed') })
    }

    const reply = data?.choices?.[0]?.message?.content
    if (typeof reply !== 'string' || reply.trim() === '') {
      return jsonResponse(502, { error: safeError(validation.locale, 'responseFailed') })
    }

    return jsonResponse(200, { reply })
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return jsonResponse(504, { error: safeError(validation.locale, 'timeout') })
    }
    // 내부 오류 상세는 서버에만 남기고, 브라우저에는 안전한 메시지만 반환한다.
    return jsonResponse(502, { error: safeError(validation.locale, 'responseFailed') })
  } finally {
    clearTimeout(timeoutId)
  }
}
