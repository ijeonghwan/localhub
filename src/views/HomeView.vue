<script setup>
// 홈(랜딩) 페이지. 화면 구성, 추천 지역 및 PopularSearches 포함
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useSeoulPlaces } from '@/composables/useSeoulPlaces.js'
import { useCommunityPosts } from '@/composables/useCommunityPosts.js'
import { useDetailDrawer } from '@/composables/useDetailDrawer.js'
import { usePlaceReactions } from '@/composables/usePlaceReactions.js'
import { fetchVisitSeoulContentDetail } from '@/services/visitSeoulService.js'
import { extractVisitSeoulDetailFields } from '@/utils/visitSeoul.js'
import DataStatisticsSection from '@/components/home/DataStatisticsSection.vue'
import PopularSearches from '@/components/home/PopularSearches.vue'
import { useLocale } from '@/composables/useLocale.js'
import PlaceDetailDrawer from '@/components/PlaceDetailDrawer.vue'

const FEATURED_PLACES_COUNT = 8
const LATEST_POSTS_COUNT = 3

const { places, loading, error, load } = useSeoulPlaces()
const { posts: communityPosts, initializeCommunityPosts } = useCommunityPosts()
const router = useRouter()
const { selectedItem: selectedPlace, openDetail, closeDetail } = useDetailDrawer()
const { initializePlaceReactions, reactionFor, toggleLike, toggleBookmark } = usePlaceReactions()
const { locale, t } = useLocale()
const heroSearch = ref('')

// 커뮤니티 게시글은 이제 서버(Netlify Blobs)가 공유하므로, 모든 방문자에게 동일하게 보인다.
const latestPosts = computed(() =>
  communityPosts.value
    .slice()
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, LATEST_POSTS_COUNT)
    .map((post) => ({
      id: post.id,
      title: post.title,
      body: post.content,
      tag: Array.isArray(post.tags) && post.tags.length ? post.tags[0] : null,
    })),
)

/**
 * 목록에서 최대 count개를 무작위로 뽑는다. (원본 배열은 변경하지 않음)
 * @param {import('@/types/types.js').NormalizedPlace[]} list 원본 목록
 * @param {number} count 뽑을 개수
 * @returns {import('@/types/types.js').NormalizedPlace[]}
 */
function pickRandomPlaces(list, count) {
  const pool = list.slice()
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool.slice(0, count)
}

// places가 새로 로드될 때마다(재방문·재시도 포함) 다시 무작위로 선정한다.
const featuredPlaces = computed(() => pickRandomPlaces(places.value, FEATURED_PLACES_COUNT))

onMounted(() => {
  initializePlaceReactions()
  load()
  initializeCommunityPosts()
})

watch(locale, () => {
  heroSearch.value = ''
  closeDetail()
})

/**
 * Open the drawer immediately, then enrich the selected place with Visit Seoul detail fields.
 * A late response must not overwrite a different place selected while the request was pending.
 * @param {Record<string, unknown>} place featured place selected on the home page
 */
async function openPlaceDetail(place) {
  openDetail(place)
  try {
    const detail = await fetchVisitSeoulContentDetail(place.sourceId ?? place.id)
    const merged = extractVisitSeoulDetailFields(detail)
    if (selectedPlace.value?.id === place.id) {
      selectedPlace.value = { ...selectedPlace.value, ...merged }
    }
  } catch {
    // Keep the drawer usable with the list data when detail enrichment fails.
  }
}

function searchPlaces() {
  const q = heroSearch.value.trim()
  router.push({ path: '/places', query: q ? { q } : {} })
}
</script>

<template>
  <section class="home-visual">
    <div class="home-visual-content">
      <p class="eyebrow">{{ t('home.eyebrow') }}</p>
      <h1>{{ t('home.title') }}</h1>
      <p class="hero-description">{{ t('home.description') }}</p>
      <form class="hero-search" role="search" @submit.prevent="searchPlaces">
        <label class="sr-only" for="hero-search-input">{{ t('home.search.aria') }}</label>
        <input
          id="hero-search-input"
          v-model="heroSearch"
          type="search"
          :placeholder="t('home.search.placeholder')"
        />
        <button type="submit">{{ t('home.search.button') }}</button>
      </form>
      <div class="hero-actions">
        <RouterLink class="primary" to="/community">{{ t('home.actions.community') }}</RouterLink>
        <RouterLink class="secondary" to="/places">{{ t('home.actions.places') }}</RouterLink>
      </div>
    </div>
  </section>

  <section class="home-info-panel">
    <aside class="hero-panel">
      <div class="panel-top">
        <div class="panel-box recommend-box">
          <h2 class="panel-title">{{ t('home.recommendations.title') }}</h2>
          <p v-if="loading && featuredPlaces.length === 0" class="muted">
            {{ t('home.recommendations.loading') }}
          </p>
          <ul v-else class="recommend-list">
            <li v-for="place in featuredPlaces.slice(0, 3)" :key="place.id">
              <RouterLink :to="{ path: '/places', query: { q: place.title } }">
                {{ place.title }}
              </RouterLink>
            </li>
          </ul>
        </div>

        <div class="panel-box popular-box">
          <PopularSearches />
        </div>
      </div>

      <div class="panel-related">
        <p class="panel-note muted">{{ t('home.recommendations.note') }}</p>
      </div>
    </aside>
  </section>

  <section class="section-block">
    <div class="section-head">
      <h2>{{ t('home.places.title') }}</h2>
      <RouterLink to="/places">{{ t('home.places.more') }}</RouterLink>
    </div>
    <p v-if="loading && featuredPlaces.length === 0" class="muted">
      {{ t('home.places.loading') }}
    </p>
    <p v-else-if="error" class="error" role="alert">{{ t('home.places.loadError') }}</p>
    <p v-else-if="featuredPlaces.length === 0" class="muted">{{ t('home.places.empty') }}</p>
    <div v-else class="card-grid">
      <article v-for="place in featuredPlaces" :key="place.id" class="place-card">
        <button
          type="button"
          class="place-card-button"
          :aria-label="t('common.viewDetails', { title: place.title })"
          @click="openPlaceDetail(place)"
        >
          <img
            v-if="place.image"
            :src="place.image"
            :alt="place.title"
            loading="lazy"
            decoding="async"
          />
          <div class="card-body">
            <p class="category">{{ place.category }}</p>
            <h3>{{ place.title }}</h3>
            <p>{{ place.address }}</p>
          </div>
        </button>
      </article>
    </div>
  </section>

  <section class="section-block">
    <DataStatisticsSection
      :places="places"
      :loading="loading"
      :error="error"
      :load="load"
    />
  </section>

  <section class="section-block">
    <div class="section-head">
      <h2>{{ t('home.community.title') }}</h2>
      <RouterLink to="/community">{{ t('home.community.viewAll') }}</RouterLink>
    </div>
    <p v-if="latestPosts.length === 0" class="muted">{{ t('home.community.empty') }}</p>
    <div v-else class="post-list">
      <article v-for="post in latestPosts" :key="post.id" class="post-card">
        <p class="tag">{{ post.tag || t('home.community.defaultTag') }}</p>
        <h3>{{ post.title }}</h3>
        <p>{{ post.body }}</p>
      </article>
    </div>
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
.home-visual {
  position: relative;
  width: 100vw;
  min-height: 600px;
  margin-left: calc(50% - 50vw);
  display: grid;
  place-items: center;
  overflow: hidden;
  background:
    linear-gradient(rgba(8, 16, 32, 0.48), rgba(8, 16, 32, 0.62)),
    url('/seoul-night.jpg') center center / cover no-repeat;
}
.home-visual-content {
  width: min(720px, calc(100% - 40px));
  padding: 56px 0;
  color: #fff;
  text-align: center;
}
.home-visual .eyebrow {
  margin: 0 0 12px;
  color: #a9d8ff;
  font-size: 0.84rem;
  font-weight: 700;
  letter-spacing: 0.12em;
}
.home-visual h1 {
  margin: 0;
  color: #fff;
  font-size: clamp(1.7rem, 3vw, 3rem);
  line-height: 1.18;
}
.home-visual .hero-description {
  margin: 18px auto 28px;
  color: rgba(255, 255, 255, 0.88);
  font-size: 0.9rem;
}
.hero-search {
  display: flex;
  width: min(700px, 100%);
  margin: 0 auto 22px;
  padding: 6px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.82);
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.2);
}
.hero-search input {
  min-width: 0;
  flex: 1;
  padding: 12px 14px;
  border: 0;
  outline: 0;
  background: transparent;
  color: #1f2430;
  font: inherit;
}
.hero-search button {
  padding: 0 20px;
  border: 0;
  border-radius: 8px;
  background: var(--gradient-primary);
  color: #fff;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
.hero-search:focus-within {
  box-shadow:
    0 12px 30px rgba(0, 0, 0, 0.2),
    0 0 0 3px rgba(255, 255, 255, 0.45);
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
.hero-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  justify-content: center;
}
.primary {
  background: var(--gradient-primary);
  color: #fff;
  padding: 10px 18px;
  border-radius: 999px;
  text-decoration: none;
  font-weight: 700;
  box-shadow: var(--shadow-button);
  transition:
    transform var(--transition-fast),
    box-shadow var(--transition-fast);
}
.primary:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-card-hover);
}
.secondary {
  background: #fff;
  color: var(--primary);
  padding: 10px 18px;
  border-radius: 999px;
  text-decoration: none;
  font-weight: 700;
  border: 1px solid rgba(79, 70, 229, 0.25);
  transition: background var(--transition-fast);
}
.secondary:hover {
  background: rgba(79, 70, 229, 0.08);
}

/* 오른쪽 패널: 추천지역 + 인기검색어 포함 */
.home-info-panel {
  margin: 20px 0 32px;
}
.hero-panel {
  background: #fff;
  border-radius: 16px;
  padding: 16px;
  box-shadow: var(--shadow-card);
}
.panel-top {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}
.panel-box {
  flex: 1 1 0;
}

.recommend-box {
  border-right: 1px solid #e5e7eb;
  padding-right: 16px;
}

.panel-box .panel-title,
.popular-searches .section-head h2 {
  font-size: 0.92rem;
  margin: 0 0 8px;
  font-weight: 600;
}
.recommend-list {
  display: grid;
  grid-template-columns: 1fr;
  gap: 10px 18px;
  margin: 0;
  padding-left: 18px;
  color: #51607a;
}
@media (max-width: 480px) {
  .recommend-list {
    grid-template-columns: 1fr;
  }
}
.recommend-list a {
  color: inherit;
  text-decoration: none;
}
.recommend-list a:hover,
.recommend-list a:focus-visible {
  color: var(--primary);
  text-decoration: underline;
}
.recommend-list a:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 2px;
  border-radius: 2px;
}
.panel-related {
  margin-top: 12px;
}
.panel-note {
  margin: 0;
  font-size: 0.78rem;
  color: #6b7280;
}

/* 추천 장소 카드 그리드 */
.section-block {
  margin-bottom: 32px;
}
.section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 12px;
}
.section-head h2 {
  position: relative;
  padding-left: 14px;
}
.section-head h2::before {
  content: '';
  position: absolute;
  left: 0;
  top: 4px;
  bottom: 4px;
  width: 4px;
  border-radius: 999px;
  background: var(--gradient-primary);
}
.section-head a {
  color: var(--primary);
  font-weight: 700;
  text-decoration: none;
}
.card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 16px;
}
.place-card {
  border: 1px solid #e9e7fb;
  border-radius: 14px;
  overflow: hidden;
  background: #fff;
  box-shadow: var(--shadow-card);
  transition:
    transform var(--transition-base),
    box-shadow var(--transition-base);
}
.place-card-button {
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.place-card-button:focus-visible {
  outline: 3px solid rgba(79, 70, 229, 0.35);
  outline-offset: -3px;
}
.place-card:hover,
.place-card:focus-within {
  transform: translateY(-4px);
  box-shadow: var(--shadow-card-hover);
}
.place-card img {
  width: 100%;
  height: 110px;
  object-fit: cover;
  display: block;
  aspect-ratio: 16/9;
}
.card-body {
  padding: 8px 10px;
}

/* 주소 크기 축소 (place card) */
.card-body > p:last-of-type {
  font-size: 0.82rem;
  color: #51607a;
  margin: 4px 0 0;
  line-height: 1.25;
}

.card-body h3 {
  font-size: 1rem; /* 제목 크기 소폭 감소(원하면 더 줄일 수 있음) */
  margin: 6px 0;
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

/* 인기검색어 래퍼가 패널 내부에서 잘 보이게 약간의 여백 */
.popular-searches-wrapper {
  margin-top: 12px;
}

/* 기타 스타일 */
.muted {
  color: #8b94a3;
  font-size: 0.9rem;
}
.error {
  color: #8a1c13;
  font-size: 0.9rem;
}
.post-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 16px;
}
.post-card {
  border: 1px solid #e9e7fb;
  border-top: 3px solid var(--tag-color-1);
  border-radius: 12px;
  padding: 14px;
  background: #fff;
  box-shadow: var(--shadow-card);
  transition:
    transform var(--transition-base),
    box-shadow var(--transition-base);
}
.post-card:hover {
  transform: translateY(-3px);
  box-shadow: var(--shadow-card-hover);
}
.post-card:nth-of-type(2) {
  border-top-color: var(--tag-color-2);
}
.post-card:nth-of-type(3) {
  border-top-color: var(--tag-color-3);
}
.post-card .tag {
  color: var(--primary);
  font-weight: 700;
  font-size: 0.78rem;
  margin: 0 0 6px;
}

/* 반응형: 패널이 위아래로 쌓이도록 */
@media (max-width: 760px) {
  .home-visual {
    min-height: 420px;
  }
  .panel-top {
    grid-template-columns: 1fr;
  }
  .recommend-box {
    border-right: 0;
    border-bottom: 1px solid #e5e7eb;
    padding-right: 0;
    padding-bottom: 16px;
  }
  .hero-search {
    flex-direction: column;
    padding: 8px;
  }
  .hero-search button {
    min-height: 44px;
  }
}
</style>
