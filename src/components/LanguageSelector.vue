<script setup>
import { useLocale } from '@/composables/useLocale.js'

const { locale, locales, setLocale, t } = useLocale()

/**
 * 네이티브 선택 요소에서 검증된 locale 설정 함수로 값을 전달한다.
 * @param {Event} event
 */
function handleChange(event) {
  const target = event.target
  if (target instanceof HTMLSelectElement) {
    setLocale(target.value)
  }
}
</script>

<template>
  <div class="language-selector">
    <label for="app-language">{{ t('locale.label') }}</label>
    <select id="app-language" :value="locale" @change="handleChange">
      <option v-for="item in locales" :key="item.code" :value="item.code">
        {{ item.label }}
      </option>
    </select>
  </div>
</template>

<style scoped>
.language-selector {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
}
.language-selector label {
  color: #51607a;
  font-size: 0.78rem;
  white-space: nowrap;
}
.language-selector select {
  min-height: 32px;
  padding: 4px 26px 4px 8px;
  border: 1px solid #d9dde3;
  border-radius: 8px;
  background: #fff;
  color: #1f2430;
  font: inherit;
  font-size: 0.82rem;
  cursor: pointer;
}
.language-selector select:focus-visible {
  outline: 2px solid #1a56db;
  outline-offset: 2px;
}
</style>
