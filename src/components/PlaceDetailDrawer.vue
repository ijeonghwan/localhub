<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'

import NaverPlaceMap from '@/components/NaverPlaceMap.vue'
import PlaceWeatherPanel from '@/components/PlaceWeatherPanel.vue'
import BookmarkIcon from '@/components/BookmarkIcon.vue'
import { useLocale } from '@/composables/useLocale.js'
import {
  createNaverDestinationName,
  createNaverDirectionsUrl,
  createNaverMapSearchUrl,
  isValidSeoulCoordinate,
} from '@/utils/naverMap.js'

const props = defineProps({
  item: { type: Object, required: true },
  category: { type: String, default: '' },
  period: { type: String, default: '' },
  status: { type: String, default: '' },
  liked: { type: Boolean, default: false },
  bookmarked: { type: Boolean, default: false },
  enableReactions: { type: Boolean, default: false },
})

const emit = defineEmits(['close', 'toggle-like', 'toggle-bookmark'])
const { t } = useLocale()
const panel = ref(null)
const brokenImages = reactive(new Set())
const previouslyFocused = document.activeElement

const appName = window.location.origin
// nmap:// 딥링크는 네이버 지도 모바일 앱 전용이라 PC 브라우저에서는 열리지 않는다.
// PC에서는 대중교통 길찾기 버튼이 웹 지도 검색으로 대체 동작하도록 한다.
const isMobileDevice = /android|iphone|ipad|ipod/i.test(navigator.userAgent)
const destinationName = computed(() =>
  createNaverDestinationName({
    address: props.item.address,
    detailAddress: props.item.detailAddress,
    title: props.item.title,
  }),
)
const appDirectionsUrl = computed(() =>
  createNaverDirectionsUrl({
    lat: props.item.lat,
    lng: props.item.lng,
    name: destinationName.value,
    appName,
  }),
)
const webMapUrl = computed(() => createNaverMapSearchUrl(destinationName.value))
const directionsUrl = computed(() => (isMobileDevice ? appDirectionsUrl.value : webMapUrl.value))
// 두 버튼이 같은 곳을 가리키면(PC 폴백) 웹 지도 보기 버튼은 중복이므로 숨긴다.
const showWebMapLink = computed(() => webMapUrl.value && webMapUrl.value !== directionsUrl.value)

/**
 * 좌표가 서울권 지도 범위에 있는지 확인한다.
 * @param {Record<string, unknown>} item 검사할 정규화 항목
 * @returns {boolean} 표시 가능한 좌표인지 여부
 */
function hasValidCoordinates(item) {
  return isValidSeoulCoordinate(item.lat, item.lng)
}

function close() {
  emit('close')
}

function handleKeydown(event) {
  if (event.key === 'Escape') {
    close()
    return
  }
  if (event.key !== 'Tab' || !panel.value) return

  const focusable = panel.value.querySelectorAll(
    'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  )
  if (!focusable.length) {
    event.preventDefault()
    panel.value.focus()
    return
  }
  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  if (
    event.shiftKey &&
    (document.activeElement === first || document.activeElement === panel.value)
  ) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

onMounted(async () => {
  document.body.classList.add('detail-drawer-open')
  await nextTick()
  panel.value?.focus()
})

onBeforeUnmount(() => {
  document.body.classList.remove('detail-drawer-open')
  if (previouslyFocused instanceof HTMLElement) {
    previouslyFocused.focus()
  }
})
</script>

<template>
  <Teleport to="body">
    <div class="drawer-backdrop" @click.self="close">
      <aside
        ref="panel"
        class="detail-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="detail-drawer-title"
        tabindex="-1"
        @keydown="handleKeydown"
      >
        <header class="drawer-head">
          <div>
            <p v-if="category" class="category">{{ category }}</p>
            <h2 id="detail-drawer-title">{{ item.title }}</h2>
          </div>
          <button
            type="button"
            class="close-btn"
            :aria-label="t('detail.closeAria')"
            @click="close"
          >
            <span aria-hidden="true">×</span>
            <span>{{ t('detail.close') }}</span>
          </button>
        </header>

        <div class="hero">
          <img
            v-if="item.image && !brokenImages.has(item.id)"
            :src="item.image"
            :alt="t('detail.heroAlt', { title: item.title })"
            @error="brokenImages.add(item.id)"
          />
          <div v-else class="image-fallback" role="img" :aria-label="t('common.noImage')">📍</div>
        </div>

        <div v-if="enableReactions" class="reaction-actions" :aria-label="t('common.reactions')">
          <button
            type="button"
            class="reaction-btn"
            :class="{ active: liked }"
            :aria-pressed="liked"
            @click="emit('toggle-like')"
          >
            {{ liked ? '♥' : '♡' }} {{ t('common.like') }}
          </button>
          <button
            type="button"
            class="reaction-btn"
            :class="{ active: bookmarked }"
            :aria-pressed="bookmarked"
            @click="emit('toggle-bookmark')"
          >
            <BookmarkIcon :filled="bookmarked" />{{ t('common.bookmark') }}
          </button>
        </div>

        <dl class="detail-list">
          <div v-if="status">
            <dt>{{ t('detail.status') }}</dt>
            <dd>{{ status }}</dd>
          </div>
          <div v-if="period">
            <dt>{{ t('detail.period') }}</dt>
            <dd>{{ period }}</dd>
          </div>
          <div v-if="item.address || item.detailAddress">
            <dt>{{ t('detail.address') }}</dt>
            <dd>{{ [item.address, item.detailAddress].filter(Boolean).join(' ') }}</dd>
          </div>
          <div v-if="item.telephone">
            <dt>{{ t('detail.phone') }}</dt>
            <dd>{{ item.telephone }}</dd>
          </div>
          <div v-if="hasValidCoordinates(item)">
            <dt>{{ t('detail.coordinates') }}</dt>
            <dd>{{ item.lat }}, {{ item.lng }}</dd>
          </div>
        </dl>

        <PlaceWeatherPanel
          v-if="hasValidCoordinates(item)"
          :lat="Number(item.lat)"
          :lng="Number(item.lng)"
        />

        <section v-if="hasValidCoordinates(item)" class="map-section">
          <h3>{{ t('map.heading') }}</h3>
          <NaverPlaceMap :title="item.title" :lat="item.lat" :lng="item.lng" />
          <div class="map-actions">
            <a
              v-if="directionsUrl"
              class="map-link map-link-primary"
              :href="directionsUrl"
              :aria-label="t('map.directionsAria', { title: item.title })"
            >
              {{ t('map.directions') }}
            </a>
            <a
              v-if="showWebMapLink"
              class="map-link"
              :href="webMapUrl"
              target="_blank"
              rel="noopener noreferrer"
              :aria-label="t('map.openMapAria', { title: item.title })"
            >
              {{ t('map.openMap') }}
            </a>
          </div>
          <p class="map-notice">{{ t('map.notice') }}</p>
        </section>

        <p
          v-if="
            !period &&
            !item.address &&
            !item.detailAddress &&
            !item.telephone &&
            !hasValidCoordinates(item)
          "
          class="empty-detail"
        >
          {{ t('detail.noDetails') }}
        </p>
      </aside>
    </div>
  </Teleport>
</template>

<style scoped>
:global(body.detail-drawer-open) {
  overflow: hidden;
}
.drawer-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  justify-content: flex-end;
  background: rgba(22, 29, 43, 0.48);
}
.detail-drawer {
  width: min(440px, 92vw);
  max-width: 100%;
  height: 100%;
  min-height: 100dvh;
  overflow-x: hidden;
  overflow-y: auto;
  background: #fff;
  box-shadow: -8px 0 30px rgba(22, 29, 43, 0.18);
  outline: none;
  overscroll-behavior: contain;
}
.drawer-head {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 22px 20px 16px;
}
.drawer-head h2 {
  margin: 2px 0 0;
  font-size: 1.25rem;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.drawer-head .category {
  display: inline-block;
  margin: 0 0 4px;
  color: var(--primary);
  background: rgba(79, 70, 229, 0.1);
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 700;
}
.close-btn {
  min-height: 40px;
  padding: 0 12px;
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: 0;
  border-radius: 8px;
  background: #eef2f9;
  color: #1f2430;
  font: inherit;
  font-size: 0.85rem;
  cursor: pointer;
}
.close-btn span[aria-hidden='true'] {
  font-size: 1.3rem;
  line-height: 1;
}
.close-btn:focus-visible {
  outline: 3px solid rgba(79, 70, 229, 0.3);
  outline-offset: 2px;
}
.hero {
  height: 250px;
  background: #f2f4f7;
}
.hero img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.reaction-actions {
  display: flex;
  gap: 8px;
  padding: 16px 20px 0;
}
.reaction-btn {
  min-height: 30px;
  padding: 4px 8px;
  border: 1px solid #d9dde3;
  border-radius: 6px;
  background: #fff;
  color: #51607a;
  font: inherit;
  font-size: 0.76rem;
  cursor: pointer;
}
.reaction-btn:hover {
  background: rgba(79, 70, 229, 0.06);
}
.reaction-btn.active {
  border-color: var(--primary);
  background: rgba(79, 70, 229, 0.1);
  color: var(--primary);
  font-weight: 700;
}
.image-fallback {
  height: 100%;
  display: grid;
  place-items: center;
  font-size: 3rem;
}
.detail-list {
  margin: 0;
  padding: 20px;
}
.detail-list > div {
  display: grid;
  grid-template-columns: 70px minmax(0, 1fr);
  gap: 12px;
  padding: 12px 0;
  border-bottom: 1px solid #eceef1;
}
.detail-list dt {
  color: #6b7280;
  font-size: 0.84rem;
}
.detail-list dd {
  margin: 0;
  color: #1f2430;
  font-size: 0.9rem;
  overflow-wrap: anywhere;
}
.empty-detail {
  margin: 0;
  padding: 8px 20px 24px;
  color: #8b94a3;
  font-size: 0.9rem;
}
.map-section {
  padding: 0 20px 24px;
}
.map-section h3 {
  margin: 0 0 12px;
  color: #1f2430;
  font-size: 1rem;
}
.map-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}
.map-link {
  min-height: 42px;
  padding: 0 14px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid #cbd3df;
  border-radius: 8px;
  background: #fff;
  color: #1f4f8f;
  font-size: 0.86rem;
  font-weight: 700;
  text-decoration: none;
}
.map-link-primary {
  border-color: #03c75a;
  background: #03c75a;
  color: #fff;
}
.map-link:focus-visible {
  outline: 3px solid rgba(79, 70, 229, 0.3);
  outline-offset: 2px;
}
.map-notice {
  margin: 10px 0 0;
  color: #6b7280;
  font-size: 0.78rem;
  line-height: 1.5;
}
@media (max-width: 560px) {
  .detail-drawer {
    width: 100%;
  }
  .hero {
    height: 220px;
  }
  .map-actions {
    display: grid;
    grid-template-columns: 1fr;
  }
}
</style>
