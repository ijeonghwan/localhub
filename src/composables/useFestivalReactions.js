import { computed, ref } from 'vue'

const STORAGE_KEY = 'localmate-festival-reactions'
const reactions = ref({})
let initialized = false

function initializeFestivalReactions() {
  if (initialized) return
  initialized = true

  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
    reactions.value = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
  } catch {
    reactions.value = {}
  }
}

function saveReactions() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(reactions.value))
}

function reactionFor(festivalId) {
  return reactions.value[festivalId] || { liked: false, bookmarked: false }
}

function toggleLike(festivalId) {
  const current = reactionFor(festivalId)
  reactions.value = {
    ...reactions.value,
    [festivalId]: { ...current, liked: !current.liked },
  }
  saveReactions()
}

function toggleBookmark(festivalId) {
  const current = reactionFor(festivalId)
  reactions.value = {
    ...reactions.value,
    [festivalId]: { ...current, bookmarked: !current.bookmarked },
  }
  saveReactions()
}

export function useFestivalReactions() {
  const bookmarkedCount = computed(
    () => Object.values(reactions.value).filter((reaction) => reaction.bookmarked).length,
  )

  return {
    reactions,
    bookmarkedCount,
    initializeFestivalReactions,
    reactionFor,
    toggleLike,
    toggleBookmark,
  }
}
