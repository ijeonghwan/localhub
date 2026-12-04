<script setup>
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { useLocale } from '@/composables/useLocale.js'

const { locale, t } = useLocale()

const STORAGE_KEY = 'localmate-popular-searches'
const defaultKeywordKeys = Object.freeze([
  'cafe',
  'seokchonLake',
  'hanRiver',
  'exhibition',
  'nightView',
  'seoulForest',
  'park',
  'traditionalMarket',
])
const supportedKeywordKeys = new Set(defaultKeywordKeys)

const keywords = ref([])
const intervalId = ref(null)
const isFading = ref(false)

const ANIM_DURATION = 450 // ms
const AUTO_INTERVAL = 60 * 1000 // 1분

function loadSaved() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    const savedKeys = Array.isArray(parsed)
      ? parsed.filter((key) => supportedKeywordKeys.has(key)).slice(0, 8)
      : []
    keywords.value = savedKeys.length ? savedKeys : defaultKeywordKeys.slice()
  } catch {
    keywords.value = defaultKeywordKeys.slice()
  }
}

function saveKeywords(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, 8)))
  } catch {
    // ignore
  }
}

function doAnimatedReset() {
  if (isFading.value) return
  isFading.value = true
  setTimeout(() => {
    keywords.value = defaultKeywordKeys.slice()
    saveKeywords(keywords.value)
    setTimeout(() => {
      isFading.value = false
    }, 40)
  }, ANIM_DURATION)
}

function resetKeywords() {
  doAnimatedReset()
}

function startAutoReset() {
  stopAutoReset()
  intervalId.value = setInterval(doAnimatedReset, AUTO_INTERVAL)
}

function stopAutoReset() {
  if (intervalId.value) {
    clearInterval(intervalId.value)
    intervalId.value = null
  }
}

onMounted(() => {
  loadSaved()
  startAutoReset()
})

onUnmounted(() => {
  stopAutoReset()
})

const topList = computed(() => {
  // 번역 함수 자체가 ref는 아니므로 locale을 의존성으로 명시한다.
  void locale.value
  return keywords.value.slice(0, Math.min(6, keywords.value.length)).map((key) => ({
    key,
    label: t(`popular.keywords.${key}`),
  }))
})
</script>

<template>
  <div class="popular-searches">
    <div class="section-head">
      <h2>{{ t('popular.title') }}</h2>
      <button type="button" class="btn-clear" @click="resetKeywords">
        {{ t('popular.reset') }}
      </button>
    </div>

    <ol :class="['top-list', { fading: isFading }]" :aria-label="t('popular.rankingLabel')">
      <li v-for="(keyword, idx) in topList" :key="keyword.key" class="rank-row">
        <span class="rank-num">{{ idx + 1 }}.</span>
        <RouterLink class="rank-key" :to="{ path: '/places', query: { q: keyword.label } }">
          {{ keyword.label }}
        </RouterLink>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.popular-searches {
  padding: 8px 0;
}
.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}
.section-head h2 {
  margin: 0;
  font-size: 0.92rem;
  font-weight: 600;
}
.btn-clear {
  background: transparent;
  border: none;
  color: #6b7280;
  cursor: pointer;
  font-size: 0.78rem;
  padding: 2px 4px;
}
.btn-clear:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 2px;
  border-radius: 4px;
}

/* 2열 3행으로 최대 6개를 표시한다. */
.top-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-template-rows: repeat(3, auto);
  grid-auto-flow: column;
  gap: 6px 10px;
}
@media (max-width: 480px) {
  .top-list {
    grid-auto-flow: row;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-rows: none;
    gap: 6px;
  }
}
.top-list li {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.88rem;
  line-height: 1.2;
  padding: 6px 8px;
  border-radius: 8px;
  transition:
    transform 0.45s cubic-bezier(0.2, 0.9, 0.3, 1),
    opacity 0.45s cubic-bezier(0.2, 0.9, 0.3, 1);
  will-change: transform, opacity;
  opacity: 1;
  transform: translateY(0);
  background: transparent;
}
/* fade-out animation state */
.top-list.fading li {
  opacity: 0;
  transform: translateY(-6px);
}

.rank-num {
  color: var(--primary-light);
  font-weight: 800;
  width: 22px;
  font-size: 0.85rem;
  flex: 0 0 22px;
}
.rank-key {
  color: #1f2430;
  font-weight: 600;
  font-size: 0.9rem;
  text-decoration: none;
}
.rank-key:hover,
.rank-key:focus-visible {
  color: var(--primary);
  text-decoration: underline;
}
.rank-key:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 2px;
  border-radius: 2px;
}

</style>
