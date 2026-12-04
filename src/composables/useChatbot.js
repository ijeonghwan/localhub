import { ref, computed } from 'vue'
import { sendChatMessage } from '@/services/chatbotService.js'
import { useLocale } from '@/composables/useLocale.js'

// Netlify Function 의 검증 한도와 동일하게 최근 대화만 전송한다.
const MAX_HISTORY_LENGTH = 20
const MAX_HISTORY_MESSAGE_LENGTH = 2000

/**
 * 챗봇 대화 상태를 관리하는 Composable.
 *
 * - 메시지는 메모리에만 보관하며 localStorage 를 사용하지 않는다.
 * - 생성 시 자동으로 요청하지 않는다. FE 가 sendMessage 를 호출해야 한다.
 * - 동시 중복 전송을 막고, 진행 중 요청을 취소할 수 있다.
 * - 초기화(reset) 이후 뒤늦게 도착한 응답이 대화를 건드리지 못하도록 보호한다.
 * - DOM 을 다루지 않으며 OpenAI 요청 세부를 FE 에 노출하지 않는다.
 *
 * @returns {{
 *   messages: import('vue').Ref<Array<{ id: number, role: import('@/types/types.js').ChatRole, content: string }>>,
 *   input: import('vue').Ref<string>,
 *   loading: import('vue').Ref<boolean>,
 *   error: import('vue').ComputedRef<string|null>,
 *   canSend: import('vue').ComputedRef<boolean>,
 *   sendMessage: () => Promise<void>,
 *   cancel: () => void,
 *   reset: () => void,
 * }} 반응형 상태와 제어 함수
 */
export function useChatbot() {
  const { locale, t } = useLocale()
  /** @type {import('vue').Ref<Array<{ id: number, role: import('@/types/types.js').ChatRole, content: string }>>} */
  const messages = ref([])
  const input = ref('')
  const loading = ref(false)
  /** @type {import('vue').Ref<string|null>} */
  const errorKey = ref(null)
  const error = computed(() => (errorKey.value === null ? null : t(errorKey.value)))

  // 진행 중 요청의 취소 컨트롤러와, stale 판별용 요청 순번, 메시지 고유 id 카운터.
  /** @type {AbortController|null} */
  let controller = null
  let requestId = 0
  let idCounter = 0
  let pendingUserMessageId = null

  const canSend = computed(() => !loading.value && input.value.trim() !== '')

  /**
   * 대화 목록에 메시지를 추가한다.
   * @param {import('@/types/types.js').ChatRole} role 역할
   * @param {string} content 내용
   * @returns {number} 추가된 메시지 id
   */
  function appendMessage(role, content) {
    idCounter += 1
    messages.value.push({ id: idCounter, role, content })
    return idCounter
  }

  /**
   * 응답이 완료되지 않은 사용자 메시지를 제거하고, 필요하면 입력란에 복원한다.
   * @param {boolean} [restoreInput] 빈 입력란에 메시지를 복원할지 여부
   * @returns {void}
   */
  function removePendingUserMessage(restoreInput = false) {
    if (pendingUserMessageId === null) {
      return
    }
    const pending = messages.value.find((message) => message.id === pendingUserMessageId)
    messages.value = messages.value.filter((message) => message.id !== pendingUserMessageId)
    pendingUserMessageId = null
    if (restoreInput && input.value.trim() === '' && pending) {
      input.value = pending.content
    }
  }

  /**
   * 진행 중인 요청을 취소한다.
   * @returns {void}
   */
  function cancel() {
    // abort보다 응답 완료가 먼저 경합하더라도 취소된 응답을 반영하지 않도록 세대를 무효화한다.
    requestId += 1
    if (controller !== null) {
      controller.abort()
      controller = null
    }
    removePendingUserMessage(true)
    loading.value = false
  }

  /**
   * 현재 입력값을 사용자 메시지로 전송하고, 성공 시 응답을 대화에 추가한다.
   * @returns {Promise<void>}
   */
  async function sendMessage() {
    // 동시 중복 전송을 막는다.
    if (loading.value) {
      return
    }
    const text = input.value.trim()
    if (text === '') {
      errorKey.value = 'chat.errors.empty'
      return
    }

    cancel()
    const currentId = ++requestId
    const localController = new AbortController()
    controller = localController

    errorKey.value = null
    loading.value = true

    // 사용자 메시지를 추가하기 전의 대화를 history 스냅샷으로 만든다. (중복 방지)
    const history = messages.value
      .slice(-MAX_HISTORY_LENGTH)
      .map((item) => ({
        role: item.role,
        content: item.content.slice(0, MAX_HISTORY_MESSAGE_LENGTH),
      }))
    pendingUserMessageId = appendMessage('user', text)
    input.value = '' // 전송 시점에 입력을 비운다.

    try {
      const reply = await sendChatMessage({
        message: text,
        history,
        locale: locale.value,
        signal: localController.signal,
      })
      // 초기화되었거나 더 새로운 요청으로 대체되었으면 반영하지 않는다.
      if (currentId !== requestId) {
        return
      }
      appendMessage('assistant', reply)
      pendingUserMessageId = null
    } catch {
      if (currentId !== requestId) {
        return
      }
      // 취소는 오류로 취급하지 않는다.
      if (localController.signal.aborted) {
        return
      }
      // 실패 시 가짜 assistant 응답을 추가하지 않고 오류만 노출한다.
      removePendingUserMessage(true)
      errorKey.value = 'chat.errors.response'
    } finally {
      if (currentId === requestId) {
        loading.value = false
        controller = null
      }
    }
  }

  /**
   * 대화를 초기화하고 진행 중 요청을 무효화한다.
   * @returns {void}
   */
  function reset() {
    cancel()
    messages.value = []
    pendingUserMessageId = null
    input.value = ''
    errorKey.value = null
  }

  return { messages, input, loading, error, canSend, sendMessage, cancel, reset }
}
