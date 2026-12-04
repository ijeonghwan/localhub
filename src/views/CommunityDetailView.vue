<script setup>
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useCommunityPosts } from '@/composables/useCommunityPosts.js'
import BookmarkIcon from '@/components/BookmarkIcon.vue'

const route = useRoute()
const router = useRouter()

const {
  posts,
  initializeCommunityPosts,
  selectPost,
  toggleBookmark,
  toggleLike,
  deletePost,
  formatDate,
} = useCommunityPosts()

const password = ref('')
const showModal = ref(false)
const passwordInput = ref(null)
let lastTrigger = null

onMounted(async () => {
  await initializeCommunityPosts()

  if (route.params.id) {
    selectPost(route.params.id)
  }
})

const post = computed(() => {
  return posts.value.find((item) => item.id === route.params.id) || null
})

function openDeleteModal(event) {
  password.value = ''
  lastTrigger = event.currentTarget
  showModal.value = true
  nextTick(() => passwordInput.value?.focus())
}

function closeDeleteModal() {
  showModal.value = false
  password.value = ''
  nextTick(() => lastTrigger?.focus())
}

async function confirmDelete() {
  if (!post.value) return

  const success = await deletePost(post.value.id, password.value.trim())

  if (!success) {
    alert('비밀번호가 일치하지 않아 삭제할 수 없습니다.')
    return
  }

  showModal.value = false
  alert('게시글이 삭제되었습니다.')
  router.push('/community')
}
</script>

<template>
  <section v-if="post" class="detail-shell">
    <header class="page-header">
      <div>
        <p class="eyebrow">게시글 상세</p>
        <h1>{{ post.title }}</h1>
      </div>

      <div class="button-row">
        <button
          class="ghost-button"
          type="button"
          @click="router.push(`/community/${post.id}/edit`)"
        >
          수정
        </button>
        <button class="ghost-button" type="button" @click="openDeleteModal($event)">삭제</button>
        <button class="ghost-button" type="button" @click="router.push('/community')">목록</button>
      </div>
    </header>

    <article class="card">
      <div class="meta-row">
        <span>작성 {{ formatDate(post.createdAt) }}</span>
        <span>조회수 {{ post.views || 0 }}</span>
        <span>좋아요 {{ post.likesCount || 0 }}</span>
        <span>북마크 {{ post.bookmarked ? 1 : 0 }}</span>
      </div>

      <div class="tag-row">
        <span v-for="tag in post.tags || []" :key="tag" class="tag-chip">{{ tag }}</span>
      </div>

      <p class="content">{{ post.content }}</p>

      <div class="button-row">
        <button
          class="reaction-btn"
          :class="{ active: post.liked === true }"
          type="button"
          :aria-pressed="post.liked === true"
          @click="toggleLike(post.id)"
        >
          {{ post.liked ? '♥' : '♡' }} 좋아요
        </button>
        <button
          class="reaction-btn"
          :class="{ active: post.bookmarked === true }"
          type="button"
          :aria-pressed="post.bookmarked === true"
          @click="toggleBookmark(post.id)"
        >
          <BookmarkIcon :filled="post.bookmarked" />북마크
        </button>
      </div>
    </article>
  </section>

  <div v-else class="empty-state">존재하지 않는 게시글입니다.</div>

  <div
    v-if="showModal"
    class="modal-overlay"
    @click.self="closeDeleteModal"
    @keydown.esc="closeDeleteModal"
  >
    <div
      class="modal-card"
      role="dialog"
      aria-modal="true"
      aria-labelledby="community-password-dialog-title"
    >
      <h3 id="community-password-dialog-title">게시글 삭제</h3>
      <p>삭제를 위해 비밀번호를 입력하세요.</p>

      <label class="modal-password">
        비밀번호
        <input
          ref="passwordInput"
          v-model="password"
          type="password"
          autocomplete="current-password"
          @keydown.enter="confirmDelete"
        />
      </label>

      <div class="modal-actions">
        <button class="ghost-button" type="button" @click="closeDeleteModal">취소</button>
        <button class="primary-button" type="button" @click="confirmDelete">삭제</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.detail-shell {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}

.page-header > :first-child {
  min-width: 0;
}

.page-header h1 {
  overflow-wrap: anywhere;
}

.eyebrow {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--primary);
  margin: 0 0 6px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.card {
  background: #fff;
  border: 1px solid #e9eef9;
  border-radius: 20px;
  padding: 20px;
}

.meta-row,
.button-row,
.tag-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.meta-row {
  color: #64748b;
  font-size: 0.9rem;
  margin-bottom: 12px;
}

.content {
  white-space: pre-wrap;
  line-height: 1.8;
  color: #334155;
  margin: 14px 0;
  overflow-wrap: anywhere;
}

.tag-chip {
  padding: 4px 8px;
  background: rgba(79, 70, 229, 0.1);
  border-radius: 999px;
  color: var(--primary);
  font-size: 0.8rem;
}

.ghost-button,
.primary-button {
  border: none;
  border-radius: 999px;
  padding: 8px 12px;
  cursor: pointer;
  font-weight: 600;
}

.ghost-button {
  background: rgba(79, 70, 229, 0.1);
  color: var(--primary);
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

.primary-button {
  background: var(--gradient-primary);
  color: #fff;
  box-shadow: var(--shadow-button);
}

.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.35);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  z-index: 1000;
}

.modal-card {
  width: min(100%, 360px);
  background: #fff;
  border-radius: 16px;
  padding: 20px;
  box-shadow: 0 10px 30px rgba(15, 23, 42, 0.2);
}

.modal-card h3 {
  margin: 0 0 8px;
}

.modal-card p {
  margin: 0 0 12px;
  color: #475569;
}

.modal-password {
  display: flex;
  flex-direction: column;
  gap: 6px;
  color: #334155;
  font-weight: 600;
}

.modal-card input {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid #dfe7ff;
  border-radius: 10px;
  box-sizing: border-box;
  margin-bottom: 12px;
}

.ghost-button:focus-visible,
.primary-button:focus-visible,
.modal-card input:focus-visible {
  outline: 3px solid rgba(79, 117, 255, 0.45);
  outline-offset: 2px;
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.empty-state {
  padding: 24px;
  text-align: center;
  color: #64748b;
  background: #fff;
  border-radius: 16px;
  border: 1px dashed #dfe7ff;
}
</style>
