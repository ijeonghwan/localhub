import { ref } from 'vue'

const STORAGE_KEY = 'localmate-place-reactions'
const reactions = ref({})
let initialized = false

function initializePlaceReactions() {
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

function reactionFor(placeId) {
  return reactions.value[placeId] || { liked: false, bookmarked: false }
}

function toggleLike(placeId) {
  const current = reactionFor(placeId)
  reactions.value = { ...reactions.value, [placeId]: { ...current, liked: !current.liked } }
  saveReactions()
}

function toggleBookmark(placeId) {
  const current = reactionFor(placeId)
  reactions.value = {
    ...reactions.value,
    [placeId]: { ...current, bookmarked: !current.bookmarked },
  }
  saveReactions()
}

export function usePlaceReactions() {
  return { initializePlaceReactions, reactionFor, toggleLike, toggleBookmark }
}
