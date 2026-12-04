/**
 * @file 커뮤니티 게시글을 모든 방문자가 함께 볼 수 있도록 Netlify Blobs에 저장·조회하는 Netlify Function.
 * 비밀번호는 평문으로 저장하지 않고 해시로만 보관하며, 목록·상세 응답에는 절대 포함하지 않는다.
 */
import { getStore } from '@netlify/blobs'
import { createHash, randomUUID } from 'node:crypto'

const STORE_NAME = 'community-posts'
const POSTS_KEY = 'posts'

const MAX_TITLE_LENGTH = 120
const MAX_CONTENT_LENGTH = 5000
const MAX_TAGS = 10
const MAX_TAG_LENGTH = 30

/**
 * JSON 응답을 생성한다.
 * @param {number} status HTTP 상태 코드
 * @param {Record<string, unknown>} data 응답 본문
 * @returns {Response}
 */
function jsonResponse(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  })
}

/**
 * 비밀번호를 저장·비교용 해시로 변환한다. (원문은 어디에도 저장하지 않는다)
 * @param {string} password 원문 비밀번호
 * @returns {string} sha256 해시(hex)
 */
function hashPassword(password) {
  return createHash('sha256').update(password).digest('hex')
}

function getPostsStore() {
  return getStore(STORE_NAME)
}

/**
 * 저장된 전체 게시글 목록을 읽는다. (내부 전용, passwordHash 포함)
 * @returns {Promise<Array<Record<string, unknown>>>}
 */
async function readPosts() {
  const store = getPostsStore()
  const posts = await store.get(POSTS_KEY, { type: 'json' })
  return Array.isArray(posts) ? posts : []
}

/**
 * 전체 게시글 목록을 저장한다.
 * @param {Array<Record<string, unknown>>} posts
 * @returns {Promise<void>}
 */
async function writePosts(posts) {
  const store = getPostsStore()
  await store.setJSON(POSTS_KEY, posts)
}

/**
 * 내부 저장 레코드에서 passwordHash를 제거한 공개용 필드만 남긴다.
 * @param {Record<string, unknown>} post 내부 저장 레코드
 * @returns {Record<string, unknown>} 공개용 게시글
 */
function toPublicPost(post) {
  const { passwordHash: _passwordHash, ...publicFields } = post
  return publicFields
}

/**
 * 쉼표로 구분된 태그 입력 문자열을 정리된 태그 배열로 변환한다.
 * @param {unknown} tagsInput 원본 태그 입력 문자열
 * @returns {string[]}
 */
function normalizeTags(tagsInput) {
  if (typeof tagsInput !== 'string') return []
  return tagsInput
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean)
    .slice(0, MAX_TAGS)
    .map((tag) => tag.slice(0, MAX_TAG_LENGTH))
}

/**
 * 게시글 작성·수정 요청 본문의 제목·내용·비밀번호·태그를 검증한다.
 * @param {unknown} body 파싱된 요청 본문
 * @returns {{ ok: true, title: string, content: string, password: string, tags: string[] } | { ok: false, error: string }}
 */
function validateContent(body) {
  const title = typeof body?.title === 'string' ? body.title.trim() : ''
  const content = typeof body?.content === 'string' ? body.content.trim() : ''
  const password = typeof body?.password === 'string' ? body.password : ''

  if (!title || !content || !password) {
    return { ok: false, error: '제목, 내용, 비밀번호를 모두 입력해 주세요.' }
  }
  if (title.length > MAX_TITLE_LENGTH) {
    return { ok: false, error: '제목이 너무 깁니다.' }
  }
  if (content.length > MAX_CONTENT_LENGTH) {
    return { ok: false, error: '내용이 너무 깁니다.' }
  }

  return { ok: true, title, content, password, tags: normalizeTags(body?.tagsInput) }
}

async function handleGet() {
  const posts = await readPosts()
  return jsonResponse(200, { posts: posts.map(toPublicPost) })
}

/**
 * @param {Request} req
 * @returns {Promise<Response>}
 */
async function handleCreate(req) {
  let body
  try {
    body = await req.json()
  } catch {
    return jsonResponse(400, { error: '요청 형식이 올바르지 않습니다.' })
  }

  const validation = validateContent(body)
  if (!validation.ok) {
    return jsonResponse(400, { error: validation.error })
  }

  const now = new Date().toISOString()
  /** @type {Record<string, unknown>} */
  const post = {
    id: randomUUID(),
    title: validation.title,
    content: validation.content,
    passwordHash: hashPassword(validation.password),
    tags: validation.tags,
    likesCount: 0,
    views: 0,
    createdAt: now,
    updatedAt: now,
  }

  const posts = await readPosts()
  posts.unshift(post)
  await writePosts(posts)

  return jsonResponse(201, { post: toPublicPost(post) })
}

/**
 * 좋아요/조회수 같은 공개 반응 또는 비밀번호 검증이 필요한 내용 수정을 처리한다.
 * @param {Request} req
 * @returns {Promise<Response>}
 */
async function handleUpdate(req) {
  let body
  try {
    body = await req.json()
  } catch {
    return jsonResponse(400, { error: '요청 형식이 올바르지 않습니다.' })
  }

  const id = typeof body?.id === 'string' ? body.id : ''
  if (!id) {
    return jsonResponse(400, { error: '요청 형식이 올바르지 않습니다.' })
  }

  const posts = await readPosts()
  const index = posts.findIndex((post) => post.id === id)
  if (index === -1) {
    return jsonResponse(404, { error: '게시글을 찾을 수 없습니다.' })
  }

  const target = posts[index]

  // 좋아요·조회수는 비밀번호 없이 가능한 공개 상호작용이다.
  if (body?.action === 'like' || body?.action === 'unlike' || body?.action === 'view') {
    if (body.action === 'like') target.likesCount = Number(target.likesCount || 0) + 1
    if (body.action === 'unlike')
      target.likesCount = Math.max(0, Number(target.likesCount || 0) - 1)
    if (body.action === 'view') target.views = Number(target.views || 0) + 1

    posts[index] = target
    await writePosts(posts)
    return jsonResponse(200, { post: toPublicPost(target) })
  }

  // 그 외 요청은 비밀번호로 검증하는 내용 수정이다.
  const password = typeof body?.password === 'string' ? body.password : ''
  if (hashPassword(password) !== target.passwordHash) {
    return jsonResponse(403, { error: '비밀번호가 일치하지 않습니다.' })
  }

  const validation = validateContent(body)
  if (!validation.ok) {
    return jsonResponse(400, { error: validation.error })
  }

  target.title = validation.title
  target.content = validation.content
  target.tags = validation.tags
  target.updatedAt = new Date().toISOString()

  posts[index] = target
  await writePosts(posts)

  return jsonResponse(200, { post: toPublicPost(target) })
}

/**
 * @param {Request} req
 * @returns {Promise<Response>}
 */
async function handleDelete(req) {
  let body
  try {
    body = await req.json()
  } catch {
    return jsonResponse(400, { error: '요청 형식이 올바르지 않습니다.' })
  }

  const id = typeof body?.id === 'string' ? body.id : ''
  const password = typeof body?.password === 'string' ? body.password : ''
  if (!id) {
    return jsonResponse(400, { error: '요청 형식이 올바르지 않습니다.' })
  }

  const posts = await readPosts()
  const index = posts.findIndex((post) => post.id === id)
  if (index === -1) {
    return jsonResponse(404, { error: '게시글을 찾을 수 없습니다.' })
  }

  if (hashPassword(password) !== posts[index].passwordHash) {
    return jsonResponse(403, { error: '비밀번호가 일치하지 않습니다.' })
  }

  posts.splice(index, 1)
  await writePosts(posts)

  return jsonResponse(200, { success: true })
}

/**
 * 커뮤니티 게시글 CRUD 및 공개 반응(좋아요·조회수)을 처리하는 Netlify Function 핸들러.
 * @param {Request} req 표준 요청 객체
 * @returns {Promise<Response>}
 */
export default async function handler(req) {
  switch (req.method) {
    case 'GET':
      return handleGet()
    case 'POST':
      return handleCreate(req)
    case 'PATCH':
      return handleUpdate(req)
    case 'DELETE':
      return handleDelete(req)
    default:
      return jsonResponse(405, { error: '허용되지 않은 요청 방식입니다.' })
  }
}
