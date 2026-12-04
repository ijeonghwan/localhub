<script setup>
import { RouterView } from 'vue-router'
import AppLayout from '@/components/AppLayout.vue'
import ChatbotFab from '@/components/chatbot/ChatbotFab.vue'
</script>

<template>
  <AppLayout>
    <RouterView />
    <ChatbotFab />
  </AppLayout>
</template>
