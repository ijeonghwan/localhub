<script setup>
// 서울 축제 캘린더 화면. 데이터 로직은 useFestivalCalendar 컴포저블에 위임하고,
// 표시용 순수 함수(getFestivalStatus, formatFestivalDate)만 유틸에서 가져온다.
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useFestivalCalendar } from '@/composables/useFestivalCalendar.js'
import { useDetailDrawer } from '@/composables/useDetailDrawer.js'
import { useFestivalReactions } from '@/composables/useFestivalReactions.js'
import { useLocale } from '@/composables/useLocale.js'
import { getFestivalStatus, formatFestivalDate } from '@/utils/festival.js'
import PlaceDetailDrawer from '@/components/PlaceDetailDrawer.vue'
import BookmarkIcon from '@/components/BookmarkIcon.vue'
import FestivalBanner from '@/components/home/FestivalBanner.vue'

// 날짜 미확인 목록은 많을 수 있으므로 표시 개수를 제한한다.
const UNVERIFIED_LIMIT = 30
const ITEMS_PER_PAGE = 9

const {
  festivals,
  visibleFestivals,
  loading,
  error,
  isEmpty,
  selectedYear,
  selectedMonth,
  summary,
  load,
  goToPreviousMonth,
  goToNextMonth,
} = useFestivalCalendar()
const { selectedItem: selectedFestival, openDetail, closeDetail } = useDetailDrawer()
const { bookmarkedCount, initializeFestivalReactions, reactionFor, toggleLike, toggleBookmark } =
  useFestivalReactions()
const { locale, t } = useLocale()

// 이미지 로드 실패한 축제 id 를 기록해 대체 표시로 전환한다. (reactive Set)
const brokenImages = reactive(new Set())
const searchQuery = ref('')
const searchScope = ref('title+content')
const showLikedOnly = ref(false)
const showBookmarkedOnly = ref(false)
const currentPage = ref(1)

// 상태 코드 → 번역 키/스타일. 색상 외에 텍스트로도 상태를 전달한다.
const STATUS_META = {
  upcoming: { labelKey: 'festivals.status.upcoming', className: 'status-upcoming' },
  ongoing: { labelKey: 'festivals.status.ongoing', className: 'status-ongoing' },
  ended: { labelKey: 'festivals.status.ended', className: 'status-ended' },
  unverified: { labelKey: 'festivals.status.unverified', className: 'status-ended' },
  invalid: { labelKey: 'festivals.status.invalid', className: 'status-ended' },
}

/**
 * 축제의 진행 상태 메타(라벨/클래스)를 반환한다.
 * @param {import('@/types/types.js').NormalizedFestival} festival
 */
function statusMeta(festival) {
  const meta = STATUS_META[getFestivalStatus(festival)] || STATUS_META.invalid
  return { label: t(meta.labelKey), className: meta.className }
}

/**
 * 기간 표시 문자열을 만든다. 단일일이면 하루만, 다일이면 시작~종료를 표시한다.
 * @param {import('@/types/types.js').NormalizedFestival} festival
 * @returns {string}
 */
function dateRangeText(festival) {
  const start = formatFestivalDate(festival.startDate)
  const end = formatFestivalDate(festival.endDate)
  if (!start) {
    return t('festivals.periodTbd')
  }
  if (!end || start === end) {
    return start
  }
  return `${start} ~ ${end}`
}

/**
 * 검색 계약을 유지하기 위해 로케일과 무관한 ISO 기간 문자열을 만든다.
 * @param {import('@/types/types.js').NormalizedFestival} festival
 * @returns {string}
 */
function dateRangeSearchText(festival) {
  const start = formatFestivalDate(festival.startDate)
  const end = formatFestivalDate(festival.endDate)
  if (!start) return ''
  if (!end || start === end) return start
  return `${start} ~ ${end}`
}

// 날짜가 확인되지 않은(미검증) 축제. 달력에는 표시하지 않고 별도 섹션에 안내한다.
const unverifiedFestivals = computed(() =>
  festivals.value.filter((festival) => festival.dateStatus === 'unverified'),
)
function searchableContent(festival) {
  return [
    festival.address,
    festival.detailAddress,
    festival.telephone,
    dateRangeSearchText(festival),
    dateRangeText(festival),
    statusMeta(festival).label,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
}

function matchesFilters(festival) {
  const query = searchQuery.value.trim().toLowerCase()
  const title = festival.title.toLowerCase()
  const content = searchableContent(festival)
  const reaction = reactionFor(festival.id)

  const matchesSearch =
    !query ||
    (searchScope.value === 'title' && title.includes(query)) ||
    (searchScope.value === 'content' && content.includes(query)) ||
    (searchScope.value === 'title+content' && (title.includes(query) || content.includes(query)))

  return (
    matchesSearch &&
    (!showLikedOnly.value || reaction.liked) &&
    (!showBookmarkedOnly.value || reaction.bookmarked)
  )
}

const filteredFestivals = computed(() => visibleFestivals.value.filter(matchesFilters))
const filteredUnverifiedFestivals = computed(() => unverifiedFestivals.value.filter(matchesFilters))
const totalPages = computed(() =>
  Math.max(1, Math.ceil(filteredFestivals.value.length / ITEMS_PER_PAGE)),
)
const pagedFestivals = computed(() => {
  const page = Math.min(currentPage.value, totalPages.value)
  const start = (page - 1) * ITEMS_PER_PAGE
  return filteredFestivals.value.slice(start, start + ITEMS_PER_PAGE)
})
const displayedUnverified = computed(() =>
  filteredUnverifiedFestivals.value.slice(0, UNVERIFIED_LIMIT),
)

const hasActiveFilters = computed(
  () => searchQuery.value.trim() !== '' || showLikedOnly.value || showBookmarkedOnly.value,
)

const errorMessage = computed(() =>
  error.value === '축제 데이터 형식이 올바르지 않습니다.'
    ? t('festivals.invalidData')
    : t('festivals.loadError'),
)

watch(
  [searchQuery, searchScope, showLikedOnly, showBookmarkedOnly, selectedYear, selectedMonth],
  () => {
    currentPage.value = 1
  },
)

watch(locale, () => {
  searchQuery.value = ''
  closeDetail()
  load()
})

onMounted(() => {
  initializeFestivalReactions()
  load()
})

/**
 * 상세 정보가 포함된 정적 축제 스냅샷 항목으로 드로어를 연다.
 * @param {import('@/types/types.js').NormalizedFestival} festival 목록의 축제 항목
 */
function openFestivalDetail(festival) {
  openDetail(festival)
}

function toggleFestivalLike(event, festivalId) {
  event.stopPropagation()
  toggleLike(festivalId)
}

function toggleFestivalBookmark(event, festivalId) {
  event.stopPropagation()
  toggleBookmark(festivalId)
}

function clearFilters() {
  searchQuery.value = ''
  searchScope.value = 'title+content'
  showLikedOnly.value = false
  showBookmarkedOnly.value = false
}

function goToPage(page) {
  currentPage.value = Math.min(Math.max(1, page), totalPages.value)
}
</script>

<template>
  <main class="festival-view">
    <FestivalBanner />

    <header class="page-head">
      <p class="eyebrow">{{ t('home.eyebrow') }}</p>
      <h1>{{ t('festivals.title') }}</h1>
      <p class="subtitle">{{ t('festivals.subtitle') }}</p>
    </header>

    <div class="month-nav">
      <button
        type="button"
        class="nav-btn"
        :aria-label="t('festivals.previousMonth')"
        @click="goToPreviousMonth"
      >
        ◀
      </button>
      <span class="month-label" aria-live="polite">
        {{ t('festivals.monthLabel', { year: selectedYear, month: selectedMonth }) }}
      </span>
      <button
        type="button"
        class="nav-btn"
        :aria-label="t('festivals.nextMonth')"
        @click="goToNextMonth"
      >
        ▶
      </button>
    </div>

    <p v-if="!loading && !error" class="summary">
      {{
        t('festivals.summary', {
          visible: summary.visibleInMonth,
          total: summary.total,
          verified: summary.verified,
          unverified: summary.unverified,
        })
      }}
    </p>
    <p v-if="!loading && !error" class="reaction-summary">
      {{ t('festivals.bookmarkedCount', { count: bookmarkedCount }) }}
    </p>

    <form v-if="!loading && !error" class="search-form" @submit.prevent>
      <label class="search-field">
        <span class="sr-only">{{ t('common.searchScope') }}</span>
        <select v-model="searchScope" :aria-label="t('common.searchScope')">
          <option value="title">{{ t('common.title') }}</option>
          <option value="content">{{ t('common.content') }}</option>
          <option value="title+content">{{ t('common.titleAndContent') }}</option>
        </select>
        <input
          v-model="searchQuery"
          type="search"
          :placeholder="t('festivals.searchPlaceholder')"
          :aria-label="t('festivals.searchAria')"
        />
      </label>
      <button
        type="button"
        class="filter-btn"
        :class="{ active: showLikedOnly }"
        :aria-pressed="showLikedOnly"
        @click="showLikedOnly = !showLikedOnly"
      >
        {{ t('festivals.likedOnly') }}
      </button>

      <button
        type="button"
        class="filter-btn"
        :class="{ active: showBookmarkedOnly }"
        :aria-pressed="showBookmarkedOnly"
        @click="showBookmarkedOnly = !showBookmarkedOnly"
      >
        {{ t('festivals.bookmarkedOnly') }}
      </button>
      <button v-if="hasActiveFilters" type="button" class="clear-btn" @click="clearFilters">
        {{ t('common.clear') }}
      </button>
    </form>
    <p v-if="!loading && !error" class="result-count" aria-live="polite">
      {{ t('festivals.resultCount', { count: filteredFestivals.length }) }}
    </p>

    <!-- 로딩 -->
    <p v-if="loading" class="state muted" role="status">{{ t('festivals.loading') }}</p>

    <!-- 오류 + 재시도 -->
    <div v-else-if="error" class="state error" role="alert">
      <p>{{ errorMessage }}</p>
      <button type="button" class="retry-btn" @click="load">{{ t('common.retry') }}</button>
    </div>

    <!-- 이번 달 빈 상태 -->
    <p v-else-if="isEmpty" class="state muted">
      {{ t('festivals.emptyMonth', { month: selectedMonth }) }}
    </p>

    <!-- 축제 목록 -->
    <p v-else-if="filteredFestivals.length === 0" class="state muted">
      {{ t('festivals.emptyFiltered') }}
    </p>

    <ul v-else class="festival-list">
      <li
        v-for="festival in pagedFestivals"
        :key="festival.id"
        class="festival-card"
        tabindex="0"
        role="button"
        :aria-label="t('common.viewDetails', { title: festival.title })"
        @click="openFestivalDetail(festival)"
        @keydown.enter="openFestivalDetail(festival)"
        @keydown.space.prevent="openFestivalDetail(festival)"
      >
        <div class="thumb">
          <img
            v-if="festival.image && !brokenImages.has(festival.id)"
            :src="festival.image"
            :alt="festival.title"
            loading="lazy"
            @error="brokenImages.add(festival.id)"
          />
          <div v-else class="thumb-fallback" aria-hidden="true">🎪</div>
        </div>
        <div class="card-body">
          <div class="card-top">
            <h2 class="card-title">{{ festival.title }}</h2>
            <span class="status-badge" :class="statusMeta(festival).className">
              {{ statusMeta(festival).label }}
            </span>
          </div>
          <p class="card-date">📅 {{ dateRangeText(festival) }}</p>
          <p v-if="festival.address" class="card-meta">📍 {{ festival.address }}</p>
          <p v-if="festival.telephone" class="card-meta">☎ {{ festival.telephone }}</p>
          <div class="card-actions" :aria-label="t('festivals.reactionAria')">
            <button
              type="button"
              class="reaction-btn"
              :class="{ active: reactionFor(festival.id).liked }"
              :aria-pressed="reactionFor(festival.id).liked"
              :aria-label="reactionFor(festival.id).liked ? t('common.liked') : t('common.like')"
              @click="toggleFestivalLike($event, festival.id)"
              @keydown.stop
            >
              {{ reactionFor(festival.id).liked ? '♥' : '♡' }} {{ t('common.like') }}
            </button>
            <button
              type="button"
              class="reaction-btn"
              :class="{ active: reactionFor(festival.id).bookmarked }"
              :aria-pressed="reactionFor(festival.id).bookmarked"
              :aria-label="
                reactionFor(festival.id).bookmarked ? t('common.bookmarked') : t('common.bookmark')
              "
              @click="toggleFestivalBookmark($event, festival.id)"
              @keydown.stop
            >
              <BookmarkIcon :filled="reactionFor(festival.id).bookmarked" />{{ t('common.bookmark') }}
            </button>
          </div>
        </div>
      </li>
    </ul>

    <nav
      v-if="!loading && !error && filteredFestivals.length > ITEMS_PER_PAGE"
      class="pagination"
      :aria-label="t('festivals.paginationAria')"
    >
      <button
        type="button"
        :disabled="currentPage === 1"
        :aria-label="t('festivals.previousPage')"
        @click="goToPage(currentPage - 1)"
      >
        {{ t('common.previous') }}
      </button>
      <button
        v-for="page in totalPages"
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
        :aria-label="t('festivals.nextPage')"
        @click="goToPage(currentPage + 1)"
      >
        {{ t('common.next') }}
      </button>
    </nav>

    <!-- 날짜가 확인되지 않은 축제 (별도 섹션) -->
    <section
      v-if="!loading && !error && filteredUnverifiedFestivals.length"
      class="unverified-block"
      :aria-label="t('festivals.unverifiedAria')"
    >
      <h2 class="unverified-head">
        {{ t('festivals.unverifiedTitle') }}
        <span class="count">{{ filteredUnverifiedFestivals.length }}</span>
      </h2>
      <p class="muted small">{{ t('festivals.unverifiedDescription') }}</p>
      <ul class="unverified-list">
        <li
          v-for="festival in displayedUnverified"
          :key="festival.id"
          class="unverified-item"
          tabindex="0"
          role="button"
          :aria-label="t('common.viewDetails', { title: festival.title })"
          @click="openFestivalDetail(festival)"
          @keydown.enter="openFestivalDetail(festival)"
          @keydown.space.prevent="openFestivalDetail(festival)"
        >
          <span class="uv-title">{{ festival.title }}</span>
          <span v-if="festival.address" class="uv-addr">{{ festival.address }}</span>
          <span class="uv-actions" :aria-label="t('festivals.reactionAria')">
            <button
              type="button"
              class="reaction-btn"
              :class="{ active: reactionFor(festival.id).liked }"
              :aria-pressed="reactionFor(festival.id).liked"
              :aria-label="reactionFor(festival.id).liked ? t('common.liked') : t('common.like')"
              @click="toggleFestivalLike($event, festival.id)"
              @keydown.stop
            >
              {{ reactionFor(festival.id).liked ? '♥' : '♡' }}
            </button>
            <button
              type="button"
              class="reaction-btn"
              :class="{ active: reactionFor(festival.id).bookmarked }"
              :aria-pressed="reactionFor(festival.id).bookmarked"
              :aria-label="
                reactionFor(festival.id).bookmarked ? t('common.bookmarked') : t('common.bookmark')
              "
              @click="toggleFestivalBookmark($event, festival.id)"
              @keydown.stop
            >
              <BookmarkIcon :filled="reactionFor(festival.id).bookmarked" />
            </button>
          </span>
        </li>
      </ul>
      <p v-if="filteredUnverifiedFestivals.length > UNVERIFIED_LIMIT" class="muted small">
        {{
          t('festivals.unverifiedMore', {
            count: filteredUnverifiedFestivals.length - UNVERIFIED_LIMIT,
          })
        }}
      </p>
    </section>
    <PlaceDetailDrawer
      v-if="selectedFestival"
      :item="selectedFestival"
      :period="dateRangeText(selectedFestival)"
      :status="statusMeta(selectedFestival).label"
      :liked="reactionFor(selectedFestival.id).liked"
      :bookmarked="reactionFor(selectedFestival.id).bookmarked"
      :enable-reactions="true"
      @close="closeDetail"
      @toggle-like="toggleLike(selectedFestival.id)"
      @toggle-bookmark="toggleBookmark(selectedFestival.id)"
    />
  </main>
</template>

<style scoped>
.festival-view {
  display: block;
}
.page-head {
  margin-bottom: 16px;
}
.page-head .eyebrow {
  margin: 0 0 8px;
  color: #4f46e5;
  font-size: 0.75rem;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.page-head h1 {
  font-size: 1.4rem;
  margin: 0 0 6px;
}
.subtitle {
  color: #51607a;
  font-size: 0.88rem;
  margin: 0;
}
.month-nav {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16px;
  margin-bottom: 12px;
}
.nav-btn {
  width: 40px;
  height: 40px;
  border: 1px solid #d9dde3;
  border-radius: 8px;
  background: #fff;
  color: #1f2430;
  font-size: 0.9rem;
  cursor: pointer;
}
.nav-btn:hover {
  background: rgba(79, 70, 229, 0.08);
  border-color: var(--primary-light);
  color: var(--primary);
}
.month-label {
  font-size: 1.1rem;
  font-weight: 700;
  min-width: 140px;
  text-align: center;
}
.summary {
  text-align: center;
  color: #51607a;
  font-size: 0.85rem;
  margin: 0 0 20px;
}
.summary strong {
  color: var(--primary);
}
.reaction-summary {
  margin: -12px 0 20px;
  text-align: center;
  color: #51607a;
  font-size: 0.82rem;
}
.search-form {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px 12px;
  margin: 0 0 8px;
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
.search-field {
  display: flex;
  min-height: 38px;
}
.search-field select,
.search-field input,
.clear-btn {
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
.filter-check {
  color: #51607a;
  font-size: 0.84rem;
  white-space: nowrap;
}
.clear-btn {
  min-height: 34px;
  border-radius: 7px;
  padding: 0 10px;
  cursor: pointer;
}
.result-count {
  margin: 0 0 16px;
  color: #51607a;
  text-align: center;
  font-size: 0.82rem;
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
.state {
  text-align: center;
  padding: 32px 12px;
}
.muted {
  color: #8b94a3;
}
.small {
  font-size: 0.82rem;
}
.error {
  color: #8a1c13;
}
.retry-btn {
  margin-top: 10px;
  padding: 8px 16px;
  border: 1px solid #d9dde3;
  border-radius: 8px;
  background: #fff;
  color: #1f2430;
  cursor: pointer;
}
.retry-btn:hover {
  background: rgba(79, 70, 229, 0.08);
  border-color: var(--primary);
  color: var(--primary);
}
.festival-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 16px;
}
.festival-card {
  display: flex;
  gap: 12px;
  border: 1px solid #e9e7fb;
  border-radius: 14px;
  overflow: hidden;
  background: #fff;
  cursor: pointer;
  box-shadow: var(--shadow-card);
  transition:
    transform var(--transition-base),
    box-shadow var(--transition-base),
    border-color var(--transition-base);
}
.festival-card:hover,
.unverified-item:hover {
  transform: translateY(-4px);
  border-color: rgba(79, 70, 229, 0.35);
  box-shadow: var(--shadow-card-hover);
}
.festival-card:focus-visible,
.unverified-item:focus-visible {
  outline: 3px solid rgba(79, 70, 229, 0.35);
  outline-offset: 2px;
}
.pagination {
  display: flex;
  justify-content: center;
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
}
.pagination button:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}
.thumb {
  flex: 0 0 96px;
  width: 96px;
  height: 96px;
  background: #f2f4f7;
}
.thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.thumb-fallback {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.8rem;
}
.card-body {
  flex: 1 1 auto;
  min-width: 0;
  padding: 10px 12px 10px 0;
}
.card-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}
.card-title {
  font-size: 0.95rem;
  margin: 0;
  /* 긴 제목이 넘치지 않도록 두 줄로 제한 */
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.status-badge {
  flex: 0 0 auto;
  font-size: 0.72rem;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
  white-space: nowrap;
}
.status-upcoming {
  background: rgba(79, 70, 229, 0.1);
  color: var(--primary);
}
.status-ongoing {
  background: rgba(14, 165, 164, 0.12);
  color: var(--accent-teal);
}
.status-ended {
  background: #eceef1;
  color: #6b7280;
}
.card-date {
  margin: 8px 0 4px;
  font-size: 0.82rem;
  color: #1f2430;
}
.card-meta {
  margin: 2px 0;
  font-size: 0.8rem;
  color: #51607a;
  overflow-wrap: anywhere;
}
.card-actions,
.uv-actions {
  display: flex;
  gap: 6px;
  margin-top: 10px;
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
.unverified-block {
  margin-top: 32px;
  border-top: 1px solid #e2e6ec;
  padding-top: 20px;
}
.unverified-head {
  font-size: 1rem;
  margin: 0 0 6px;
}
.unverified-head .count {
  display: inline-block;
  font-size: 0.78rem;
  background: #eceef1;
  color: #6b7280;
  border-radius: 999px;
  padding: 1px 8px;
  margin-left: 4px;
}
.unverified-list {
  list-style: none;
  margin: 12px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.unverified-item {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px;
  padding: 8px 10px;
  border: 1px solid #eceef1;
  border-radius: 8px;
  background: #fafbfc;
  cursor: pointer;
}
.uv-title {
  font-size: 0.88rem;
  font-weight: 500;
}
.uv-addr {
  font-size: 0.78rem;
  color: #8b94a3;
  overflow-wrap: anywhere;
}
.uv-actions {
  margin: 0 0 0 auto;
}

@media (max-width: 480px) {
  .festival-list {
    grid-template-columns: 1fr;
  }
  .month-label {
    min-width: 110px;
    font-size: 1rem;
  }
}
</style>
