<script setup>
// 챗봇 라우트 페이지. 완성된 ChatbotPanel 을 렌더링하기만 하며 대화 상태를 직접 다루지 않는다.
import ChatbotPanel from '@/components/chatbot/ChatbotPanel.vue'
import { useLocale } from '@/composables/useLocale.js'

const { t } = useLocale()
</script>

<template>
  <main class="chatbot-view" :aria-label="t('chat.pageAria')">
    <ChatbotPanel />
  </main>
</template>

<style scoped>
.chatbot-view {
  /* 패널이 자체 시각 표현을 소유하므로 페이지는 배치만 담당한다. 전역 레이아웃을 가정하지 않는다. */
  display: flex;
  justify-content: center;
  padding: 24px 16px;
}
</style>
