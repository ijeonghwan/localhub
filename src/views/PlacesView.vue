<script setup>
// 지역 정보 페이지. nayoon 의 검색·카테고리 필드를 유지하되, 데이터는 공용 서비스에서 가져온다.
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useSeoulPlaces } from '@/composables/useSeoulPlaces.js'
import { useDetailDrawer } from '@/composables/useDetailDrawer.js'
import { usePlaceReactions } from '@/composables/usePlaceReactions.js'
import { useLocale } from '@/composables/useLocale.js'
import { fetchVisitSeoulContentDetail } from '@/services/visitSeoulService.js'
import { extractVisitSeoulDetailFields } from '@/utils/visitSeoul.js'
import { extractPlaceKeywordKeys } from '@/utils/placeKeywords.js'
import PlaceDetailDrawer from '@/components/PlaceDetailDrawer.vue'
import BookmarkIcon from '@/components/BookmarkIcon.vue'

// 한 페이지에 렌더링할 카드 수. (대량 렌더링으로 인한 성능 저하 방지)
const PAGE_SIZE = 12
const ALL_CATEGORIES = '__all__'

const {
  places,
  loading,
  failedSources,
  hasLoaded,
  totalCount,
  loadedCount,
  isBackgroundLoading,
  isInitialLoading,
  isRetrying,
  isPartialFailure,
  isTotalFailure,
  isEmpty,
  load,
} = useSeoulPlaces()
const { selectedItem: selectedPlace, openDetail, closeDetail } = useDetailDrawer()
const { initializePlaceReactions, reactionFor, toggleLike, toggleBookmark } = usePlaceReactions()
const { locale, t } = useLocale()

const searchQuery = ref('')
const searchScope = ref('title+content')
const route = useRoute()
const router = useRouter()
const selectedCategory = ref(ALL_CATEGORIES)
const showLikedOnly = ref(false)
const showBookmarkedOnly = ref(false)
const currentPage = ref(1)
const brokenImages = reactive(new Set())

const categories = computed(() => [
  { value: ALL_CATEGORIES, label: t('common.all') },
  ...[...new Set(places.value.map((place) => place.category).filter(Boolean))].map((category) => ({
    value: category,
    label: category,
  })),
])
const failedSourceText = computed(() =>
  failedSources.value
    .map((source) => {
      const key = Object.hasOwn(DATA_SOURCE_KEYS, source.key) ? source.key : 'unknown'
      return t(`dataSources.${key}`)
    })
    .join(', '),
)

const DATA_SOURCE_KEYS = Object.freeze({
  touristAttractions: true,
  culturalFacilities: true,
  leisureSports: true,
  travelCourses: true,
  accommodations: true,
  festivals: true,
  shopping: true,
  visitSeoul: true,
})

/**
 * 상세 드로어를 열고, Visit Seoul 상세 API로 주소·좌표·연락처를 비동기 보강한다.
 * (목록 응답에는 좌표가 없어서 지도·날씨 표시에 필요)
 * @param {Record<string, unknown>} place 목록의 장소 항목
 */
async function openPlaceDetail(place) {
  openDetail(place)
  try {
    const detail = await fetchVisitSeoulContentDetail(place.sourceId ?? place.id)
    const merged = extractVisitSeoulDetailFields(detail)
    // 사용자가 이미 다른 항목을 열었거나 닫았다면 덮어쓰지 않는다.
    if (selectedPlace.value?.id === place.id) {
      selectedPlace.value = { ...selectedPlace.value, ...merged }
    }
  } catch {
    // 상세 보강 실패 시에도 목록 정보만으로 드로어를 유지한다.
  }
}

// 클릭 핸들러 (카테고리 버튼)
function setCategory(c) {
  selectedCategory.value = c
}

// 기본 필터 로직 (제목·주소 검색 + 카테고리)
const filteredPlaces = computed(() => {
  const term = searchQuery.value.trim().toLowerCase()
  return places.value.filter((place) => {
    const title = (place.title || '').toLowerCase()
    const content = [place.category, place.summary, place.address]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
    const matchesQuery =
      !term ||
      (searchScope.value === 'title' && title.includes(term)) ||
      (searchScope.value === 'content' && content.includes(term)) ||
      (searchScope.value === 'title+content' && (title.includes(term) || content.includes(term)))
    const matchesCategory =
      selectedCategory.value === ALL_CATEGORIES || place.category === selectedCategory.value
    const reaction = reactionFor(place.id)
    return (
      matchesQuery &&
      matchesCategory &&
      (!showLikedOnly.value || reaction.liked) &&
      (!showBookmarkedOnly.value || reaction.bookmarked)
    )
  })
})

const totalPages = computed(() => Math.max(1, Math.ceil(filteredPlaces.value.length / PAGE_SIZE)))
const paginatedPlaces = computed(() => {
  const page = Math.min(currentPage.value, totalPages.value)
  const start = (page - 1) * PAGE_SIZE
  return filteredPlaces.value.slice(start, start + PAGE_SIZE)
})
const pageNumbers = computed(() => {
  const start = Math.max(1, currentPage.value - 2)
  const end = Math.min(totalPages.value, start + 4)
  return Array.from({ length: end - start + 1 }, (_, index) => start + index)
})

watch([searchQuery, searchScope, selectedCategory, showLikedOnly, showBookmarkedOnly], () => {
  currentPage.value = 1
})
watch(totalPages, (nextTotalPages) => {
  currentPage.value = Math.min(currentPage.value, nextTotalPages)
})
watch(locale, () => {
  searchQuery.value = ''
  selectedCategory.value = ALL_CATEGORIES
  currentPage.value = 1
  closeDetail()
  if (Object.hasOwn(route.query, 'q')) {
    const query = { ...route.query }
    delete query.q
    void router.replace({ path: route.path, query })
  }
})

onMounted(() => {
  initializePlaceReactions()
  load()
})

function togglePlaceLike(event, placeId) {
  event.stopPropagation()
  toggleLike(placeId)
  currentPage.value = 1
}

function togglePlaceBookmark(event, placeId) {
  event.stopPropagation()
  toggleBookmark(placeId)
  currentPage.value = 1
}

function goToPage(page) {
  currentPage.value = Math.min(Math.max(1, page), totalPages.value)
}

watch(
  () => route.query.q,
  (q) => {
    searchQuery.value = q ? String(q) : ''
  },
  { immediate: true },
)

/* ---------- Helpers for new card UI ---------- */

/**
 * 결정적 난수 기반 별점 생성 (3.5 ~ 5.0), place.id 에 따라 항상 같은 값 반환
 * @param {string} id
 * @returns {number} 소수 첫째자리까지
 */
function getRating(id) {
  if (!id) return 4.2
  let seed = 7
  for (let i = 0; i < id.length; i++) {
    seed = (seed * 31 + id.charCodeAt(i)) % 100000
  }
  const v = (seed % 150) / 100 // 0 ~ 1.49
  const rating = Math.min(5, 3.5 + v)
  return Math.round(rating * 10) / 10
}

/**
 * 별 출력용 배열 (filled 여부) — 템플릿에서 사용
 * @param {number} rating
 * @returns {boolean[]}
 */
function starsArray(rating) {
  const rounded = Math.round(rating) // nearest integer for filled stars
  return Array.from({ length: 5 }, (_, i) => i < rounded)
}

function placeKeywords(place) {
  return extractPlaceKeywordKeys(place).map((key) => ({
    key,
    label: t(`placeKeywords.${key}`),
  }))
}
</script>

<template>
  <section class="intro">
    <p class="eyebrow">{{ t('places.eyebrow') }}</p>
    <h1>{{ t('places.title') }}</h1>
    <p>{{ t('places.subtitle') }}</p>
  </section>

  <!-- 카테고리 버튼: 검색창 바로 위 -->
  <section class="category-filters" :aria-label="t('places.categoryAria')">
    <div class="filters-inner">
      <button
        v-for="c in categories"
        :key="c.value"
        :class="['cat-btn', { active: selectedCategory === c.value }]"
        @click="setCategory(c.value)"
        type="button"
      >
        {{ c.label }}
      </button>
    </div>
  </section>

  <section class="toolbar">
    <label class="search-field">
      <span class="sr-only">{{ t('common.searchScope') }}</span>
      <select v-model="searchScope" :aria-label="t('common.searchScope')">
        <option value="title">{{ t('common.title') }}</option>
        <option value="content">{{ t('common.content') }}</option>
        <option value="title+content">{{ t('common.titleAndContent') }}</option>
      </select>
      <input
        v-model="searchQuery"
        :placeholder="t('places.searchPlaceholder')"
        :aria-label="t('places.searchAria')"
      />
    </label>
    <button
      type="button"
      class="filter-btn"
      :class="{ active: showLikedOnly }"
      :aria-pressed="showLikedOnly"
      @click="showLikedOnly = !showLikedOnly"
    >
      {{ t('places.likedOnly') }}
    </button>
    <button
      type="button"
      class="filter-btn"
      :class="{ active: showBookmarkedOnly }"
      :aria-pressed="showBookmarkedOnly"
      @click="showBookmarkedOnly = !showBookmarkedOnly"
    >
      {{ t('places.bookmarkedOnly') }}
    </button>
  </section>

  <section class="section-block">
    <p v-if="!hasLoaded || isInitialLoading" class="state muted" role="status">
      {{ t('places.initialLoading') }}
    </p>
    <div v-else-if="isRetrying && places.length === 0" class="state muted" role="status">
      <p>{{ t('places.retryLoading') }}</p>
      <button type="button" class="retry-btn" disabled>{{ t('places.retryLoadingButton') }}</button>
    </div>
    <div v-else-if="isTotalFailure" class="state error" role="alert">
      <p>{{ t('places.loadError') }}</p>
      <p class="failed-sources">
        {{ t('places.failedSources', { sources: failedSourceText }) }}
      </p>
      <button type="button" class="retry-btn" :disabled="loading" @click="load()">
        {{ t('places.retryAll') }}
      </button>
    </div>
    <template v-else>
      <div v-if="isBackgroundLoading" class="data-notice retrying-notice" role="status">
        <p>{{ t('places.loadingProgress', { loaded: loadedCount, total: totalCount }) }}</p>
      </div>
      <div v-else-if="isRetrying" class="data-notice retrying-notice" role="status">
        <p>{{ t('places.retryingWithData') }}</p>
      </div>
      <div v-else-if="isPartialFailure" class="data-notice partial-warning" role="status">
        <p>{{ t('places.partialWarning') }}</p>
        <p class="failed-sources">
          <strong>{{ t('places.failedSources', { sources: failedSourceText }) }}</strong>
        </p>
        <button type="button" class="retry-btn" :disabled="loading" @click="load()">
          {{ t('places.retryAll') }}
        </button>
      </div>
      <p class="result-count">
        {{ t('places.resultCount', { count: filteredPlaces.length }) }}
      </p>
      <p v-if="isEmpty" class="muted">
        {{ isPartialFailure ? t('places.emptyPartial') : t('places.emptyAll') }}
      </p>
      <p v-else-if="paginatedPlaces.length === 0" class="muted">
        {{ t('places.emptyFiltered') }}
      </p>
      <div v-else class="card-grid">
        <article v-for="place in paginatedPlaces" :key="place.id" class="place-card">
          <button
            type="button"
            class="card-button"
            :aria-label="t('places.detailAria', { title: place.title })"
            @click="openPlaceDetail(place)"
          >
            <img
              v-if="place.image && !brokenImages.has(place.id)"
              :src="place.image"
              :alt="place.title"
              loading="lazy"
              @error="brokenImages.add(place.id)"
            />
            <div v-else class="card-image-fallback" role="img" :aria-label="t('common.noImage')">
              <span aria-hidden="true">📍</span>
              <span>{{ t('common.noImage') }}</span>
            </div>
            <div class="card-body">
              <p v-if="place.category" class="category">{{ place.category }}</p>
              <h3 class="place-title">{{ place.title }}</h3>

              <!-- 별점 -->
              <div class="place-meta">
                <div
                  class="rating"
                  role="img"
                  :aria-label="t('places.ratingAria', { rating: getRating(place.id) })"
                >
                  <span class="stars" aria-hidden="true">
                    <span
                      v-for="(f, i) in starsArray(getRating(place.id))"
                      :key="i"
                      class="star"
                      :class="{ filled: f }"
                      >★</span
                    >
                  </span>
                  <span class="rating-num">{{ getRating(place.id).toFixed(1) }}</span>
                </div>

                <!-- 주소 -->
                <p v-if="place.address" class="address">{{ place.address }}</p>

                <!-- 키워드 -->
                <div class="keywords">
                  <span v-for="keyword in placeKeywords(place)" :key="keyword.key" class="tag">
                    {{ keyword.label }}
                  </span>
                </div>
              </div>
            </div>
          </button>
          <div class="card-actions" :aria-label="t('places.reactionAria')">
            <button
              type="button"
              class="reaction-btn"
              :class="{ active: reactionFor(place.id).liked }"
              :aria-pressed="reactionFor(place.id).liked"
              :aria-label="reactionFor(place.id).liked ? t('common.liked') : t('common.like')"
              @click="togglePlaceLike($event, place.id)"
            >
              {{ reactionFor(place.id).liked ? '♥' : '♡' }} {{ t('common.like') }}
            </button>
            <button
              type="button"
              class="reaction-btn"
              :class="{ active: reactionFor(place.id).bookmarked }"
              :aria-pressed="reactionFor(place.id).bookmarked"
              :aria-label="reactionFor(place.id).bookmarked ? t('common.bookmarked') : t('common.bookmark')"
              @click="togglePlaceBookmark($event, place.id)"
            >
              <BookmarkIcon :filled="reactionFor(place.id).bookmarked" />{{
                t('common.bookmark')
              }}
            </button>
          </div>
        </article>
      </div>
      <nav
        v-if="filteredPlaces.length > PAGE_SIZE"
        class="pagination"
        :aria-label="t('places.paginationAria')"
      >
        <button type="button" :disabled="currentPage === 1" @click="goToPage(currentPage - 1)">
          {{ t('common.previous') }}
        </button>
        <button
          v-for="page in pageNumbers"
          :key="page"
          type="button"
          :class="{ active: currentPage === page }"
          :aria-current="currentPage === page ? 'page' : undefined"
          @click="goToPage(page)"
        >
          {{ page }}
        </button>
        <button
          type="button"
          :disabled="currentPage === totalPages"
          @click="goToPage(currentPage + 1)"
        >
          {{ t('common.next') }}
        </button>
      </nav>
    </template>
  </section>
  <PlaceDetailDrawer
    v-if="selectedPlace"
    :item="selectedPlace"
    :category="selectedPlace.category"
    :liked="reactionFor(selectedPlace.id).liked"
    :bookmarked="reactionFor(selectedPlace.id).bookmarked"
    :enable-reactions="true"
    @close="closeDetail"
    @toggle-like="toggleLike(selectedPlace.id)"
    @toggle-bookmark="toggleBookmark(selectedPlace.id)"
  />
</template>

<style scoped>
.intro {
  margin-bottom: 20px;
}
.intro .eyebrow {
  margin: 0 0 8px;
  color: #4f46e5;
  font-size: 0.75rem;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}
.intro h1 {
  font-size: 1.4rem;
  margin: 0 0 8px;
}
.intro p {
  color: #51607a;
  margin: 0;
}

/* 카테고리 필터 스타일 */
.category-filters {
  margin-bottom: 12px;
}
.category-filters .filters-inner {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.cat-btn {
  background: #fff;
  border: 1px solid #e2e6ec;
  color: #1f2430;
  padding: 6px 12px;
  border-radius: 999px;
  cursor: pointer;
  font-size: 0.9rem;
  font-weight: 600;
  transition:
    background var(--transition-fast),
    box-shadow var(--transition-fast);
}
.cat-btn:hover {
  background: rgba(79, 70, 229, 0.08);
}
.cat-btn.active {
  background: var(--gradient-primary);
  color: #fff;
  border-color: transparent;
  box-shadow: var(--shadow-button);
}

/* 툴바 (검색창 등) */
.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px 12px;
  margin: 0 0 8px;
}
.search-field {
  display: flex;
  min-height: 38px;
}
.search-field select,
.search-field input {
  border: 1px solid #d9dde3;
  background: #fff;
  color: #1f2430;
  font: inherit;
  font-size: 0.84rem;
}
.search-field select {
  border-radius: 8px 0 0 8px;
  padding: 0 8px;
}
.search-field input {
  width: min(240px, 46vw);
  border-left: 0;
  border-radius: 0 8px 8px 0;
  padding: 0 10px;
}
.filter-btn {
  min-height: 34px;
  padding: 0 10px;
  border: 1px solid #d9dde3;
  border-radius: 7px;
  background: #fff;
  color: #51607a;
  font: inherit;
  font-size: 0.84rem;
  cursor: pointer;
}
.filter-btn.active {
  border-color: var(--primary);
  background: rgba(79, 70, 229, 0.1);
  color: var(--primary);
  font-weight: 700;
}
.sr-only {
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
.result-count {
  color: #51607a;
  font-size: 0.85rem;
  margin: 0 0 12px;
}
.state {
  text-align: center;
  padding: 28px 12px;
}
.state p,
.data-notice p {
  margin: 0;
}
.data-notice {
  margin-bottom: 14px;
  padding: 12px 14px;
  border: 1px solid #d9dde3;
  border-radius: 8px;
  font-size: 0.86rem;
}
.partial-warning {
  border-color: #e4b95f;
  background: #fff8e8;
  color: #6f4d08;
}
.retrying-notice {
  border-color: #b9c8e8;
  background: #eef4ff;
  color: #284d8f;
}
.failed-sources {
  margin-top: 6px !important;
  overflow-wrap: anywhere;
}
.retry-btn {
  margin-top: 10px;
  padding: 8px 14px;
  border: 1px solid #c8ced8;
  border-radius: 8px;
  background: #fff;
  color: #1f2430;
  font: inherit;
  cursor: pointer;
}
.retry-btn:hover:not(:disabled) {
  background: rgba(79, 70, 229, 0.08);
  border-color: var(--primary);
  color: var(--primary);
}
.retry-btn:focus-visible {
  outline: 3px solid rgba(79, 70, 229, 0.3);
  outline-offset: 2px;
}
.retry-btn:disabled {
  cursor: wait;
  opacity: 0.65;
}
.card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 16px;
}
.place-card {
  display: flex;
  flex-direction: column;
  border: 1px solid #e9e7fb;
  border-radius: 14px;
  overflow: hidden;
  background: #fff;
  box-shadow: var(--shadow-card);
  transition:
    transform 160ms ease,
    box-shadow 160ms ease,
    border-color 160ms ease;
  will-change: transform;
}
.place-card:hover {
  transform: translateY(-6px) scale(1.02);
  border-color: rgba(79, 70, 229, 0.35);
  box-shadow: var(--shadow-card-hover);
}
.card-button {
  flex: 1;
  width: 100%;
  height: auto;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  font: inherit;
  cursor: pointer;
}
.card-button:focus-visible {
  outline: 3px solid rgba(79, 70, 229, 0.35);
  outline-offset: -3px;
}
.place-card img {
  width: 100%;
  height: 120px;
  object-fit: cover;
  display: block;
}
.card-image-fallback {
  width: 100%;
  height: 120px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  background: #f2f4f7;
  color: #6b7280;
  font-size: 0.78rem;
}
.card-image-fallback span[aria-hidden='true'] {
  font-size: 1.6rem;
}
.card-body {
  padding: 10px 12px;
}
.card-body .category {
  display: inline-block;
  color: var(--primary);
  background: rgba(79, 70, 229, 0.1);
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 700;
  margin: 0 0 4px;
}
/* 제목 */
.place-title {
  font-size: 0.98rem;
  margin: 0 0 6px;
  overflow-wrap: anywhere;
}

/* place meta: rating, address, keywords */
.place-meta {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.rating {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.86rem;
  color: #51607a;
}
.stars {
  display: inline-flex;
  gap: 2px;
}
.star {
  font-size: 0.95rem;
  color: #d6dadd; /* 비활성 색 */
  line-height: 1;
}
.star.filled {
  color: var(--accent-gold);
}
.rating-num {
  color: #374151;
  font-weight: 600;
  font-size: 0.85rem;
}
/* 주소 */
.address {
  color: #51607a;
  font-size: 0.82rem;
  margin: 0;
  overflow-wrap: anywhere;
}
.card-actions {
  display: flex;
  gap: 6px;
  padding: 0 12px 12px;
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
.pagination {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 24px;
}
.pagination button {
  min-width: 34px;
  min-height: 34px;
  padding: 0 8px;
  border: 1px solid #d9dde3;
  border-radius: 7px;
  background: #fff;
  color: #51607a;
  font: inherit;
  cursor: pointer;
}
.pagination button.active {
  border-color: transparent;
  background: var(--gradient-primary);
  color: #fff;
  box-shadow: var(--shadow-sm);
}
.pagination button:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}
/* 키워드 태그 */
.keywords {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.tag {
  background: rgba(79, 70, 229, 0.08);
  color: var(--primary);
  padding: 4px 8px;
  border-radius: 999px;
  font-size: 0.78rem;
  font-weight: 600;
  border: 1px solid transparent;
}
.tag:nth-of-type(2) {
  background: rgba(14, 165, 164, 0.1);
  color: var(--accent-teal);
}
.tag:nth-of-type(3) {
  background: rgba(245, 158, 11, 0.12);
  color: #b45309;
}

/* 호버 / 포커스에 대한 접근성 유지 */
.place-card:focus-within {
  transform: translateY(-6px) scale(1.02);
  box-shadow: var(--shadow-card-hover);
}

/* 반응형 조정 */
@media (max-width: 480px) {
  .place-card img {
    height: 100px;
  }
  .place-title {
    font-size: 0.95rem;
  }
  .rating {
    font-size: 0.82rem;
  }
}
.muted {
  color: #8b94a3;
  font-size: 0.9rem;
}
.error {
  color: #8a1c13;
  font-size: 0.9rem;
}
</style>
