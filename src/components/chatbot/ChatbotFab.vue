<template>
  <div>
    <button
      type="button"
      class="chat-fab"
      :aria-expanded="open.toString()"
      :aria-label="t(open ? 'chat.fabClose' : 'chat.fabOpen')"
      aria-controls="chatbot-panel"
      @click="open = !open"
    >
      <span v-if="!open">💬</span>
      <span v-else>✕</span>
    </button>

    <div v-if="open" class="chat-backdrop" @click.self="open = false">
      <div
        id="chatbot-panel"
        class="chat-wrapper"
        role="dialog"
        aria-modal="true"
        :aria-label="t('chat.dialogAria')"
      >
        <ChatbotPanel />
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import ChatbotPanel from '@/components/chatbot/ChatbotPanel.vue'
import { useLocale } from '@/composables/useLocale.js'

const open = ref(false)
const { t } = useLocale()
</script>

<style scoped>
.chat-fab {
  position: fixed;
  right: 20px;
  bottom: 20px;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--gradient-primary);
  color: #fff;
  border: none;
  box-shadow: var(--shadow-button);
  z-index: 1400;
  cursor: pointer;
  font-size: 20px;
  transition:
    transform var(--transition-fast),
    box-shadow var(--transition-fast);
}
.chat-fab:hover {
  transform: translateY(-2px) scale(1.05);
  box-shadow: var(--shadow-card-hover);
}

/* backdrop to dim and capture outside clicks */
.chat-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(10, 15, 25, 0.35);
  display: flex;
  align-items: flex-end;
  justify-content: flex-end;
  padding: 20px;
  z-index: 1350;
}

/* wrapper limits ChatbotPanel size and provides mobile behavior */
.chat-wrapper {
  width: 100%;
  max-width: 680px;
  max-height: 90vh;
  border-radius: 12px;
  overflow: hidden;
  background: transparent;
}

/* mobile: panel fills bottom area like a sheet */
@media (max-width: 640px) {
  .chat-backdrop {
    align-items: flex-end;
    justify-content: center;
    padding: 0;
  }
  .chat-wrapper {
    width: 100%;
    height: 80vh;
    border-radius: 12px 12px 0 0;
  }
  .chat-fab {
    right: 16px;
    bottom: 16px;
  }
}
</style>
