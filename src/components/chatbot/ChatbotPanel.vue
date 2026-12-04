<script setup>
// LocalHub 챗봇 UI 패널. 기존 useChatbot 컴포저블만 소비하며,
// chatbotService·Netlify Function·OpenAI 세부는 전혀 알지 못한다.
import { computed, nextTick, ref, watch } from 'vue'
import { useChatbot } from '@/composables/useChatbot.js'
import { useLocale } from '@/composables/useLocale.js'

// 서버(Netlify Function)와 동일한 메시지 최대 길이.
const MAX_MESSAGE_LENGTH = 2000

const { messages, input, loading, error, canSend, sendMessage, cancel, reset } = useChatbot()
const { t } = useLocale()

// 대화 영역 스크롤 컨테이너 참조.
const listRef = ref(null)
const textareaRef = ref(null)

// 한글 IME 조합 상태. 조합 중 Enter 로 전송되지 않도록 한다.
const isComposing = ref(false)

// 초기화할 내용이 있는지(대화·입력·오류·진행 중 요청 중 하나라도 있으면 true).
const hasConversation = computed(
  () =>
    messages.value.length > 0 || input.value.trim() !== '' || error.value !== null || loading.value,
)

// 입력 글자 수(표시용).
const inputLength = computed(() => input.value.length)

/**
 * 대화 영역을 가장 최근 메시지로 스크롤한다. (마운트되어 있을 때만)
 */
function scrollToBottom() {
  const el = listRef.value
  if (el) {
    el.scrollTop = el.scrollHeight
  }
}

// 메시지 수나 로딩 상태가 바뀌면 다음 렌더 후 최신 위치로 스크롤한다.
watch([() => messages.value.length, loading], () => {
  nextTick(scrollToBottom)
})

/**
 * 전송 가능할 때만 메시지를 전송한다.
 */
async function handleSend() {
  if (canSend.value) {
    await sendMessage()
    focusInput()
  }
}

function focusInput() {
  nextTick(() => textareaRef.value?.focus())
}

function handleCancel() {
  cancel()
  focusInput()
}

function handleReset() {
  reset()
  focusInput()
}

/**
 * textarea 키보드 처리.
 * - Enter: 전송 (실제 전송 시에만 기본 줄바꿈을 막는다)
 * - Shift+Enter: 줄바꿈 유지
 * - IME 조합 중에는 전송하지 않는다.
 * @param {KeyboardEvent} event
 */
function onKeydown(event) {
  if (event.key !== 'Enter' || event.shiftKey) {
    return
  }
  // 한글 등 IME 조합 중에는 전송하지 않는다.
  if (isComposing.value || event.isComposing) {
    return
  }
  // 전송할 수 없으면 기본 동작(줄바꿈)을 그대로 둔다.
  if (!canSend.value) {
    return
  }
  event.preventDefault()
  sendMessage()
}
</script>

<template>
  <section class="chatbot-panel" :aria-label="t('chat.panelAria')">
    <!-- 헤더: 제목·범위 설명·초기화 -->
    <header class="chatbot-header">
      <div class="chatbot-heading">
        <h2 class="chatbot-title">{{ t('chat.title') }}</h2>
        <p class="chatbot-subtitle">{{ t('chat.subtitle') }}</p>
      </div>
      <button
        type="button"
        class="btn btn-ghost"
        :disabled="!hasConversation"
        :aria-label="t('chat.resetAria')"
        @click="handleReset"
      >
        {{ t('chat.reset') }}
      </button>
    </header>

    <!-- 대화 영역 -->
    <div
      ref="listRef"
      class="chatbot-messages"
      role="log"
      aria-live="polite"
      :aria-label="t('chat.conversationAria')"
    >
      <!-- 빈 상태 -->
      <div v-if="messages.length === 0 && !loading" class="chatbot-empty">
        <p class="empty-guide">{{ t('chat.emptyGuide') }}</p>
        <p class="empty-notice">{{ t('chat.emptyNotice') }}</p>
      </div>

      <!-- 메시지 목록 -->
      <ul v-else class="message-list">
        <li
          v-for="message in messages"
          :key="message.id"
          class="message-item"
          :class="message.role === 'user' ? 'message-user' : 'message-assistant'"
        >
          <span class="message-role">
            {{ message.role === 'user' ? t('chat.user') : t('chat.assistant') }}
          </span>
          <p class="message-content">{{ message.content }}</p>
        </li>
      </ul>

      <!-- 로딩 상태(실제 메시지 배열에는 추가하지 않는 임시 표시) -->
      <div v-if="loading" class="chatbot-loading" role="status" aria-live="polite">
        <span class="loading-dot" aria-hidden="true"></span>
        {{ t('chat.loading') }}
      </div>
    </div>

    <!-- 오류 표시(오류가 없을 때는 공간을 차지하지 않음) -->
    <p v-if="error" class="chatbot-error" role="alert">{{ error }}</p>

    <!-- 입력 영역 -->
    <form class="chatbot-input" @submit.prevent="handleSend">
      <label class="visually-hidden" for="chatbot-textarea">{{ t('chat.inputLabel') }}</label>
      <textarea
        id="chatbot-textarea"
        ref="textareaRef"
        v-model="input"
        class="chatbot-textarea"
        rows="2"
        :maxlength="MAX_MESSAGE_LENGTH"
        :readonly="loading"
        :placeholder="t('chat.placeholder')"
        @keydown="onKeydown"
        @compositionstart="isComposing = true"
        @compositionend="isComposing = false"
      ></textarea>

      <div class="chatbot-controls">
        <span class="char-counter" aria-live="off"
          >{{ inputLength }} / {{ MAX_MESSAGE_LENGTH }}</span
        >
        <div class="button-group">
          <button
            v-if="loading"
            type="button"
            class="btn btn-secondary"
            :aria-label="t('chat.cancelAria')"
            @click="handleCancel"
          >
            {{ t('chat.cancel') }}
          </button>
          <button type="submit" class="btn btn-primary" :disabled="!canSend">
            {{ loading ? t('chat.waiting') : t('chat.send') }}
          </button>
        </div>
      </div>
    </form>
  </section>
</template>

<style scoped>
.chatbot-panel {
  /* 로컬 디자인 토큰(중립 테마). 전역 스타일에 의존하지 않는다. */
  --color-surface: #ffffff;
  --color-border: #d9dde3;
  --color-text: #1f2430;
  --color-text-muted: #5b6472;
  --color-user-bubble: rgba(79, 70, 229, 0.1);
  --color-assistant-bubble: #f2f4f7;
  --color-primary: var(--primary);
  --color-primary-text: #ffffff;
  --color-error-bg: #fdecea;
  --color-error-text: #8a1c13;
  --radius: 10px;

  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 640px;
  height: 600px;
  max-height: 80vh;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
  color: var(--color-text);
  font-family: inherit;
  overflow: hidden;
  box-sizing: border-box;
}

.chatbot-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--color-border);
}

.chatbot-title {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 700;
}

.chatbot-subtitle {
  margin: 2px 0 0;
  font-size: 0.8rem;
  color: var(--color-text-muted);
}

.chatbot-messages {
  flex: 1 1 auto;
  overflow-y: auto;
  padding: 16px;
}

.chatbot-empty {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 6px;
}

.empty-guide {
  margin: 0;
  font-size: 0.95rem;
}

.empty-notice {
  margin: 0;
  font-size: 0.8rem;
  color: var(--color-text-muted);
}

.message-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.message-item {
  display: flex;
  flex-direction: column;
  max-width: 85%;
}

.message-user {
  align-self: flex-end;
  align-items: flex-end;
}

.message-assistant {
  align-self: flex-start;
  align-items: flex-start;
}

.message-role {
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--color-text-muted);
  margin-bottom: 3px;
}

.message-content {
  margin: 0;
  padding: 9px 12px;
  border-radius: var(--radius);
  /* 챗봇 응답의 줄바꿈을 보존하고, 긴 단어가 넘치지 않게 한다. */
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: 0.9rem;
  line-height: 1.5;
}

.message-user .message-content {
  background: var(--color-user-bubble);
}

.message-assistant .message-content {
  background: var(--color-assistant-bubble);
}

.chatbot-loading {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  font-size: 0.85rem;
  color: var(--color-text-muted);
}

.loading-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--color-primary);
  animation: pulse 1.2s ease-in-out infinite;
}

.chatbot-error {
  margin: 0;
  padding: 10px 16px;
  background: var(--color-error-bg);
  color: var(--color-error-text);
  font-size: 0.85rem;
  border-top: 1px solid var(--color-border);
}

.chatbot-input {
  border-top: 1px solid var(--color-border);
  padding: 12px 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.chatbot-textarea {
  width: 100%;
  resize: vertical;
  min-height: 44px;
  max-height: 160px;
  padding: 10px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  font-family: inherit;
  font-size: 0.9rem;
  line-height: 1.5;
  color: var(--color-text);
  box-sizing: border-box;
}

.chatbot-controls {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.char-counter {
  font-size: 0.78rem;
  color: var(--color-text-muted);
}

.button-group {
  display: flex;
  gap: 8px;
}

.btn {
  padding: 8px 14px;
  border-radius: var(--radius);
  border: 1px solid transparent;
  font-size: 0.85rem;
  font-family: inherit;
  cursor: pointer;
}

.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-primary {
  background: var(--gradient-primary);
  color: var(--color-primary-text);
  box-shadow: var(--shadow-button);
}

.btn-secondary {
  background: var(--color-surface);
  color: var(--color-text);
  border-color: var(--color-border);
}

.btn-ghost {
  background: transparent;
  color: var(--color-text-muted);
  border-color: var(--color-border);
}

/* 키보드 포커스가 항상 보이도록 한다. */
.btn:focus-visible,
.chatbot-textarea:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

/* 화면에는 보이지 않지만 스크린리더에는 읽히는 라벨. */
.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@keyframes pulse {
  0%,
  100% {
    opacity: 0.35;
  }
  50% {
    opacity: 1;
  }
}

/* 모션 최소화 설정을 존중한다. */
@media (prefers-reduced-motion: reduce) {
  .loading-dot {
    animation: none;
  }
}

/* 좁은 화면 대응. */
@media (max-width: 480px) {
  .chatbot-panel {
    height: 70vh;
  }

  .message-item {
    max-width: 92%;
  }

  .chatbot-controls {
    flex-direction: column;
    align-items: stretch;
  }

  .char-counter {
    align-self: flex-end;
  }

  .button-group {
    flex-wrap: wrap;
    justify-content: flex-end;
  }
}
</style>
