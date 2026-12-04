import { computed, ref } from 'vue'
import {
  fetchCommunityPosts,
  createCommunityPost,
  updateCommunityPost,
  deleteCommunityPost,
  reactToCommunityPost,
} from '@/services/communityService.js'

// 게시글 자체는 서버(Netlify Blobs)가 모든 방문자에게 공유하는 값이다.
// 좋아요/북마크 여부만 "이 브라우저가 눌렀는지"를 뜻하는 개인화 값이라
// 별도 localStorage 키에 postId 단위로 보관하고, 조회 시 게시글에 병합한다.
const REACTIONS_STORAGE_KEY = 'localmate-seoul-community-reactions'

const posts = ref([])
const loading = ref(false)
/** @type {import('vue').Ref<string|null>} */
const error = ref(null)
const selectedPostId = ref(null)
const searchQuery = ref('')
const selectedTag = ref('all')
const searchScope = ref('title+content')
const showBookmarkedOnly = ref(false)
const showLikedOnly = ref(false)
let initialized = false

function readReactions() {
  try {
    const raw = localStorage.getItem(REACTIONS_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function writeReactions(reactions) {
  try {
    localStorage.setItem(REACTIONS_STORAGE_KEY, JSON.stringify(reactions))
  } catch {
    // 개인화 상태 저장 실패는 무시한다. 좋아요 수 등 공유 값은 서버에 이미 반영되어 있다.
  }
}

function setLocalReaction(postId, patch) {
  const reactions = readReactions()
  reactions[postId] = { ...reactions[postId], ...patch }
  writeReactions(reactions)
}

/**
 * 서버 게시글 목록에 이 브라우저의 좋아요·북마크 상태를 병합한다.
 * @param {Record<string, unknown>[]} serverPosts 서버에서 받은 공개 게시글 목록
 * @returns {Record<string, unknown>[]}
 */
function applyReactions(serverPosts) {
  const reactions = readReactions()
  return serverPosts.map((post) => ({
    ...post,
    liked: Boolean(reactions[post.id]?.liked),
    bookmarked: Boolean(reactions[post.id]?.bookmarked),
  }))
}

function parseTags(value) {
  return value
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean)
}

function formatDate(value) {
  return new Date(value).toLocaleString('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/**
 * 서버에서 게시글 목록을 다시 불러와 상태를 갱신한다.
 * @returns {Promise<void>}
 */
async function reloadCommunityPosts() {
  loading.value = true
  error.value = null
  try {
    const serverPosts = await fetchCommunityPosts()
    posts.value = applyReactions(serverPosts)
    if (!selectedPostId.value && posts.value.length) {
      selectedPostId.value = posts.value[0].id
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : '게시글을 불러오지 못했습니다.'
  } finally {
    loading.value = false
  }
}

/**
 * 세션당 최초 1회만 게시글 목록을 불러온다. (이후 재방문은 로컬 상태를 그대로 사용)
 * @returns {Promise<void>}
 */
async function initializeCommunityPosts() {
  if (initialized) return
  initialized = true
  await reloadCommunityPosts()
}

const filteredPosts = computed(() => {
  const query = searchQuery.value.trim().toLowerCase()

  return posts.value
    .filter((post) => {
      const title = (post.title || '').toLowerCase()
      const content = (post.content || '').toLowerCase()
      const tags = (post.tags || []).join(' ').toLowerCase()

      let matchesQuery = true

      if (query) {
        if (searchScope.value === 'title') {
          matchesQuery = title.includes(query)
        } else if (searchScope.value === 'content') {
          matchesQuery = content.includes(query)
        } else if (searchScope.value === 'title+content') {
          matchesQuery = title.includes(query) || content.includes(query)
        } else if (searchScope.value === 'tag') {
          matchesQuery = tags.includes(query)
        }
      }

      const matchesTag =
        selectedTag.value === 'all' || (post.tags || []).includes(selectedTag.value)
      const matchesBookmark = !showBookmarkedOnly.value || post.bookmarked
      const matchesLiked = !showLikedOnly.value || post.liked

      return matchesQuery && matchesTag && matchesBookmark && matchesLiked
    })
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
})

const availableTags = computed(() => {
  const allTags = posts.value.flatMap((post) => post.tags || [])
  return Array.from(new Set(allTags))
})

const selectedPost = computed(() => {
  return posts.value.find((post) => post.id === selectedPostId.value) || null
})

/**
 * 게시글을 서버에 등록하고 목록 맨 앞에 반영한다.
 * @param {{ title: string, content: string, password: string, tagsInput: string }} payload
 * @returns {Promise<Record<string, unknown>>}
 * @throws {Error} 검증 실패 / 네트워크·서버 오류 시
 */
async function createPost(payload) {
  const created = await createCommunityPost({
    title: payload.title.trim(),
    content: payload.content.trim(),
    password: payload.password.trim(),
    tagsInput: payload.tagsInput,
  })

  const withReactions = { ...created, liked: false, bookmarked: false }
  posts.value.unshift(withReactions)
  selectedPostId.value = withReactions.id

  return withReactions
}

/**
 * 서버에서 비밀번호를 검증한 뒤 게시글 내용을 수정한다.
 * @param {string} postId 게시글 id
 * @param {{ title: string, content: string, password: string, tagsInput: string }} payload
 * @returns {Promise<Record<string, unknown>|null>}
 * @throws {Error} 비밀번호 불일치 / 검증 실패 / 네트워크·서버 오류 시
 */
async function updatePost(postId, payload) {
  const updated = await updateCommunityPost(postId, {
    title: payload.title.trim(),
    content: payload.content.trim(),
    password: payload.password.trim(),
    tagsInput: payload.tagsInput,
  })

  const index = posts.value.findIndex((post) => post.id === postId)
  if (index === -1) return updated

  posts.value[index] = {
    ...updated,
    liked: posts.value[index].liked,
    bookmarked: posts.value[index].bookmarked,
  }

  return posts.value[index]
}

/**
 * 서버에서 비밀번호를 검증한 뒤 게시글을 삭제한다.
 * @param {string} postId 게시글 id
 * @param {string} password 삭제용 비밀번호
 * @returns {Promise<boolean>} 성공 여부
 */
async function deletePost(postId, password) {
  const success = await deleteCommunityPost(postId, password)
  if (!success) return false

  posts.value = posts.value.filter((post) => post.id !== postId)

  if (posts.value.length) {
    selectedPostId.value = posts.value[0].id
  } else {
    selectedPostId.value = null
  }

  return true
}

/**
 * 게시글을 선택하고 조회수를 1 증가시킨다. (조회수 반영 실패는 조용히 무시)
 * @param {string} postId 게시글 id
 * @returns {Promise<void>}
 */
async function selectPost(postId) {
  selectedPostId.value = postId

  const target = posts.value.find((post) => post.id === postId)
  if (!target) return

  try {
    const updated = await reactToCommunityPost(postId, 'view')
    target.views = updated.views
  } catch {
    // 조회수는 핵심 기능이 아니므로 실패해도 화면에 오류를 표시하지 않는다.
  }
}

/**
 * 북마크는 순수하게 이 브라우저만의 개인화 상태라 서버 호출 없이 로컬에만 저장한다.
 * @param {string} postId 게시글 id
 * @returns {void}
 */
function toggleBookmark(postId) {
  const target = posts.value.find((post) => post.id === postId)
  if (!target) return

  target.bookmarked = !target.bookmarked
  setLocalReaction(postId, { bookmarked: target.bookmarked })
}

/**
 * 좋아요는 공유 카운트(likesCount)를 서버에 반영하고, "내가 눌렀는지"만 로컬에 남긴다.
 * 낙관적으로 먼저 반영한 뒤 서버 응답으로 확정하고, 실패하면 되돌린다.
 * @param {string} postId 게시글 id
 * @returns {Promise<void>}
 */
async function toggleLike(postId) {
  const target = posts.value.find((post) => post.id === postId)
  if (!target) return

  const previousLiked = Boolean(target.liked)
  const previousCount = Number(target.likesCount || 0)
  const nextLiked = !previousLiked

  target.liked = nextLiked
  target.likesCount = nextLiked ? previousCount + 1 : Math.max(0, previousCount - 1)
  setLocalReaction(postId, { liked: nextLiked })

  try {
    const updated = await reactToCommunityPost(postId, nextLiked ? 'like' : 'unlike')
    target.likesCount = updated.likesCount
  } catch {
    target.liked = previousLiked
    target.likesCount = previousCount
    setLocalReaction(postId, { liked: previousLiked })
  }
}

function clearFilters() {
  searchQuery.value = ''
  selectedTag.value = 'all'
  searchScope.value = 'title+content'
  showBookmarkedOnly.value = false
  showLikedOnly.value = false
}

export function useCommunityPosts() {
  return {
    posts,
    filteredPosts,
    availableTags,
    selectedPost,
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
    createPost,
    updatePost,
    deletePost,
    selectPost,
    toggleBookmark,
    toggleLike,
    clearFilters,
    formatDate,
    parseTags,
  }
}
