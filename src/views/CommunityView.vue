<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useCommunityPosts } from '@/composables/useCommunityPosts.js'
import { useLocale } from '@/composables/useLocale.js'

const { t } = useLocale()
const router = useRouter()
const currentPage = ref(1)
const pageSize = 10

const {
  filteredPosts,
  availableTags,
  selectedPostId,
  searchQuery,
  selectedTag,
  searchScope,
  showBookmarkedOnly,
  showLikedOnly,
  loading,
  error,
  initializeCommunityPosts,
  reloadCommunityPosts,
  clearFilters,
  formatDate,
} = useCommunityPosts()

const totalPages = computed(() => Math.max(1, Math.ceil(filteredPosts.value.length / pageSize)))
const paginatedPosts = computed(() => {
  const start = (currentPage.value - 1) * pageSize
  return filteredPosts.value.slice(start, start + pageSize)
})

const pageNumbers = computed(() =>
  Array.from({ length: totalPages.value }, (_, index) => index + 1),
)

watch(filteredPosts, () => {
  currentPage.value = 1
})

watch(totalPages, (pageCount) => {
  if (currentPage.value > pageCount) {
    currentPage.value = pageCount
  }
})

onMounted(() => {
  initializeCommunityPosts()
})

function goCreate() {
  router.push({ name: 'community-create' })
}

function openDetail(postId) {
  router.push({ name: 'community-detail', params: { id: postId } })
}

function goPage(page) {
  currentPage.value = page
}
</script>

<template>
  <section class="community-shell">
    <header class="page-header">
      <p class="eyebrow">{{ t('community.eyebrow') }}</p>
      <h1>{{ t('community.title') }}</h1>
      <p>{{ t('community.subtitle') }}</p>
    </header>

    <section class="board-card">
      <div class="board-toolbar">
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
            :placeholder="t('community.searchPlaceholder')"
          />
        </label>

        <div
          class="filter-buttons"
          role="group"
          :aria-label="t('community.statusFilterAria')"
        >
          <button
            class="filter-button"
            :class="{ active: showLikedOnly }"
            type="button"
            :aria-pressed="showLikedOnly"
            @click="showLikedOnly = !showLikedOnly"
          >
            {{ t('community.likedOnly') }}
          </button>
          <button
            class="filter-button"
            :class="{ active: showBookmarkedOnly }"
            type="button"
            :aria-pressed="showBookmarkedOnly"
            @click="showBookmarkedOnly = !showBookmarkedOnly"
          >
            {{ t('community.bookmarkedOnly') }}
          </button>
        </div>

        <button class="write-button" type="button" @click="goCreate">
          <span aria-hidden="true">+</span> {{ t('community.write') }}
        </button>
      </div>

      <div class="advanced-filters">
        <div class="tag-filters" role="group" :aria-label="t('community.tagFilterAria')">
          <button
            type="button"
            class="tag-filter"
            :class="{ active: selectedTag === 'all' }"
            :aria-pressed="selectedTag === 'all'"
            @click="selectedTag = 'all'"
          >
            {{ t('common.all') }}
          </button>
          <button
            v-for="tag in availableTags"
            :key="tag"
            type="button"
            class="tag-filter"
            :class="{ active: selectedTag === tag }"
            :aria-pressed="selectedTag === tag"
            @click="selectedTag = tag"
          >
            {{ tag }}
          </button>
        </div>

        <button class="reset-button" type="button" @click="clearFilters">
          {{ t('community.resetFilters') }}
        </button>
      </div>

      <p v-if="loading" class="state muted" role="status">{{ t('community.loading') }}</p>

      <div v-else-if="error" class="state error" role="alert">
        <p>{{ t('community.loadError') }}</p>
        <button type="button" class="reset-button" @click="reloadCommunityPosts">
          {{ t('common.retry') }}
        </button>
      </div>

      <template v-else>
        <p class="result-count">
          {{ t('community.resultCount', { count: filteredPosts.length }) }}
        </p>

        <div class="table-wrap">
          <table class="post-table">
            <thead>
              <tr>
                <th class="number-column">{{ t('community.columns.number') }}</th>
                <th>{{ t('community.columns.title') }}</th>
                <th class="like-column">{{ t('community.columns.likes') }}</th>
                <th class="bookmark-column">{{ t('community.columns.bookmarks') }}</th>
                <th class="date-column">{{ t('community.columns.date') }}</th>
                <th class="view-column">{{ t('community.columns.views') }}</th>
              </tr>
            </thead>
            <tbody v-if="paginatedPosts.length">
              <tr
                v-for="(post, index) in paginatedPosts"
                :key="post.id"
                :class="{ active: selectedPostId === post.id }"
              >
                <td>{{ filteredPosts.length - ((currentPage - 1) * pageSize + index) }}</td>
                <td class="title-cell">
                  <button
                    type="button"
                    class="post-link"
                    :aria-label="t('community.detailAria', { title: post.title })"
                    @click="openDetail(post.id)"
                  >
                    <span class="post-title">{{ post.title }}</span>
                    <span v-for="tag in post.tags || []" :key="tag" class="tag">{{ tag }}</span>
                  </button>
                </td>
                <td>{{ post.likesCount || 0 }}</td>
                <td>{{ post.bookmarked ? 1 : 0 }}</td>
                <td>{{ formatDate(post.createdAt).slice(0, 12) }}</td>
                <td>{{ post.views || 0 }}</td>
              </tr>
            </tbody>
            <tbody v-else>
              <tr>
                <td class="empty-state" colspan="6">{{ t('community.emptyFiltered') }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <nav
          v-if="filteredPosts.length"
          class="pagination"
          :aria-label="t('community.paginationAria')"
        >
          <button
            type="button"
            :disabled="currentPage === 1"
            :aria-label="t('community.previousPage')"
            @click="goPage(currentPage - 1)"
          >
            ‹
          </button>
          <button
            v-for="page in pageNumbers"
            :key="page"
            type="button"
            :class="{ current: currentPage === page }"
            :aria-current="currentPage === page ? 'page' : undefined"
            @click="goPage(page)"
          >
            {{ page }}
          </button>
          <button
            type="button"
            :disabled="currentPage === totalPages"
            :aria-label="t('community.nextPage')"
            @click="goPage(currentPage + 1)"
          >
            ›
          </button>
        </nav>
      </template>
    </section>
  </section>
</template>

<style scoped>
.community-shell {
  display: flex;
  flex-direction: column;
  gap: 24px;
  min-width: 0;
}

.page-header {
  padding: 8px 4px 0;
}

.eyebrow {
  margin: 0 0 8px;
  color: var(--primary);
  font-size: 0.75rem;
  font-weight: 800;
  letter-spacing: 0.12em;
}

h1 {
  margin: 0;
  color: #17213b;
  font-size: 1.75rem;
  overflow-wrap: anywhere;
}

.page-header > p:last-child {
  margin: 8px 0 0;
  color: #64748b;
  overflow-wrap: anywhere;
}

.board-card {
  overflow: hidden;
  background: #fff;
  border: 1px solid #e4e9f3;
  border-radius: 16px;
  box-shadow: var(--shadow-card);
}

.board-toolbar,
.advanced-filters {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 20px;
  border-bottom: 1px solid #e9edf5;
}

.advanced-filters {
  flex-wrap: wrap;
  padding-block: 12px;
}

.filter-buttons,
.tag-filters {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.filter-buttons { flex: 0 0 auto; }

.tag-filters {
  flex: 1 1 220px;
}

.filter-button,
.tag-filter,
.reset-button {
  min-height: 34px;
  padding: 0 10px;
  border: 1px solid #d8dfec;
  border-radius: 5px;
  background: #fff;
  color: #64748b;
  font: inherit;
  font-size: 0.82rem;
  cursor: pointer;
}

.filter-button:hover,
.tag-filter:hover,
.reset-button:hover {
  border-color: var(--primary-light);
  color: var(--primary);
}

.filter-button.active,
.tag-filter.active {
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
.search-field input {
  border: 1px solid #d9dde3;
  background: #fff;
  font: inherit;
  color: #1f2430;
  font-size: 0.84rem;
}
.search-field:focus-within {
  border-radius: 8px;
  box-shadow: 0 0 0 3px rgba(79, 70, 229, 0.12);
}
.search-field select:focus,
.search-field input:focus {
  border-color: var(--primary);
  outline: 0;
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

.write-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 92px;
  height: 40px;
  padding: 0 14px;
  border: 0;
  border-radius: 999px;
  background: var(--gradient-primary);
  color: #fff;
  font-weight: 700;
  cursor: pointer;
  box-shadow: var(--shadow-button);
  transition:
    transform var(--transition-fast),
    box-shadow var(--transition-fast);
}

.write-button:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-card-hover);
}

.write-button span {
  font-size: 1.2rem;
  font-weight: 400;
  line-height: 1;
}

.result-count {
  margin: 0;
  padding: 12px 20px;
  color: #64748b;
  font-size: 0.85rem;
}

.state {
  padding: 32px 20px;
}
.muted {
  color: #64748b;
  font-size: 0.9rem;
}
.error {
  color: #b91c1c;
  font-size: 0.9rem;
}
.error .reset-button {
  margin-top: 10px;
}

.table-wrap {
  max-width: 100%;
  overflow-x: auto;
}

.post-table {
  width: 100%;
  min-width: 680px;
  border-collapse: collapse;
  table-layout: fixed;
}

.post-table th {
  padding: 14px 12px;
  background: #f7f9fd;
  border-bottom: 1px solid #e4e9f3;
  color: #475569;
  font-size: 0.86rem;
  font-weight: 700;
  text-align: center;
}

.post-table td {
  height: 58px;
  padding: 0 12px;
  border-bottom: 1px solid #edf0f5;
  color: #64748b;
  font-size: 0.9rem;
  text-align: center;
}

.post-table tbody tr {
  transition: background 0.15s ease;
}

.post-table tbody tr:hover,
.post-table tbody tr.active {
  background: rgba(79, 70, 229, 0.06);
}

.number-column {
  width: 70px;
}

.like-column,
.bookmark-column {
  width: 76px;
}

.date-column {
  width: 112px;
}

.view-column {
  width: 70px;
}

.title-cell {
  overflow: hidden;
  text-align: left !important;
}

.post-link {
  display: block;
  width: 100%;
  min-width: 0;
  overflow: hidden;
  padding: 16px 0;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  white-space: nowrap;
  text-overflow: ellipsis;
  cursor: pointer;
}

.post-title {
  margin-right: 8px;
  color: #26334e;
  font-weight: 600;
}

.post-link:hover .post-title {
  color: var(--primary);
}

.tag {
  display: inline-block;
  max-width: 120px;
  margin-right: 4px;
  overflow: hidden;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(79, 70, 229, 0.1);
  color: var(--primary);
  font-size: 0.72rem;
  font-weight: 600;
  text-overflow: ellipsis;
  vertical-align: 1px;
}

.empty-state {
  height: 160px !important;
  color: #64748b !important;
}

.pagination {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
  padding: 22px 16px;
}

.pagination button {
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: #64748b;
  font: inherit;
  cursor: pointer;
}

.pagination button:hover:not(:disabled) {
  background: rgba(79, 70, 229, 0.08);
  color: var(--primary);
}

.pagination button.current {
  background: var(--gradient-primary);
  color: #fff;
  font-weight: 700;
}

.pagination button:disabled {
  color: #cbd5e1;
  cursor: default;
}

.filter-button:focus-visible,
.tag-filter:focus-visible,
.reset-button:focus-visible,
.write-button:focus-visible,
.post-link:focus-visible,
.pagination button:focus-visible {
  outline: 3px solid rgba(79, 70, 229, 0.45);
  outline-offset: 2px;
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

@media (max-width: 760px) {
  .board-toolbar,
  .advanced-filters {
    flex-wrap: wrap;
    padding: 14px;
  }

  .filter-buttons {
    width: 100%;
  }

  .search-field {
    flex: 1 1 220px;
  }

  .write-button {
    min-width: 80px;
    padding: 0 10px;
  }

  .page-header {
    padding-left: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .post-table tbody tr {
    transition: none;
  }
}
</style>
