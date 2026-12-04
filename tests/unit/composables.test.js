import assert from 'node:assert/strict'
import { after, afterEach, before, describe, test } from 'node:test'
import { createServer } from 'vite'
import { effectScope, nextTick } from 'vue'

const REACTIONS_KEY = 'localmate-seoul-community-reactions'
const originalFetch = globalThis.fetch
const originalLocalStorageDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')

let server
let moduleSequence = 0

before(async () => {
  server = await createServer({
    appType: 'custom',
    logLevel: 'silent',
    server: { middlewareMode: true },
  })
})

afterEach(() => {
  globalThis.fetch = originalFetch
  restoreLocalStorage()
})

after(async () => {
  await server.close()
})

function createMemoryStorage(initialEntries = {}) {
  const values = new Map(Object.entries(initialEntries))

  return {
    get length() {
      return values.size
    },
    clear() {
      values.clear()
    },
    getItem(key) {
      return values.has(String(key)) ? values.get(String(key)) : null
    },
    key(index) {
      return [...values.keys()][index] ?? null
    },
    removeItem(key) {
      values.delete(String(key))
    },
    setItem(key, value) {
      values.set(String(key), String(value))
    },
  }
}

function installLocalStorage(storage) {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    enumerable: true,
    value: storage,
    writable: true,
  })
}

function restoreLocalStorage() {
  if (originalLocalStorageDescriptor) {
    Object.defineProperty(globalThis, 'localStorage', originalLocalStorageDescriptor)
  } else {
    delete globalThis.localStorage
  }
}

async function freshModule(path) {
  moduleSequence += 1
  return server.ssrLoadModule(`${path}?unit=${moduleSequence}`)
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function snapshotPlace(id, title, category, extra = {}) {
  return {
    id,
    sourceId: id,
    title,
    address: null,
    contentTypeId: category,
    districtCode: null,
    image: 'https://example.com/image.jpg',
    lng: null,
    lat: null,
    category,
    summary: `${title} 요약`,
    ...extra,
  }
}

async function freshSeoulPlacesModule() {
  const graph = server.environments.ssr.moduleGraph
  const snapshotModule = await graph.getModuleByUrl('/src/services/visitSeoulSnapshotService.js')
  if (snapshotModule) graph.invalidateModule(snapshotModule)
  return freshModule('/src/composables/useSeoulPlaces.js')
}

function createDeferred() {
  let resolve
  let reject
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

async function waitForCondition(predicate, message = '조건이 제한 시간 안에 충족되어야 합니다.') {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (predicate()) return
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  assert.fail(message)
}

describe('커뮤니티 공유 게시글 상태', () => {
  const serverPost = (id, title, extra = {}) => ({
    id,
    title,
    content: `${title} 내용`,
    tags: ['추천'],
    likesCount: 0,
    views: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...extra,
  })

  test('initialize가 서버 게시글을 불러와 이 브라우저의 반응 상태를 병합한다', async () => {
    const storage = createMemoryStorage({
      [REACTIONS_KEY]: JSON.stringify({ 'post-1': { liked: true, bookmarked: true } }),
    })
    installLocalStorage(storage)
    globalThis.fetch = async () =>
      jsonResponse({ posts: [serverPost('post-1', '공유 글'), serverPost('post-2', '둘째 글')] })
    const { useCommunityPosts } = await freshModule('/src/composables/useCommunityPosts.js')
    const community = useCommunityPosts()

    await community.initializeCommunityPosts()

    assert.equal(community.posts.value.length, 2)
    assert.equal(community.posts.value[0].liked, true)
    assert.equal(community.posts.value[0].bookmarked, true)
    assert.equal(community.posts.value[1].liked, false)
    assert.equal(community.selectedPostId.value, 'post-1')
    assert.equal(community.error.value, null)
  })

  test('글 생성·수정·삭제가 서버 응답을 상태에 반영한다', async () => {
    const storage = createMemoryStorage()
    installLocalStorage(storage)
    globalThis.fetch = async (url, options = {}) => {
      const method = options.method ?? 'GET'
      if (method === 'GET') return jsonResponse({ posts: [] })
      if (method === 'POST') {
        const body = JSON.parse(options.body)
        assert.equal(body.title, '새 장소 추천')
        return jsonResponse({ post: serverPost('new-post', body.title) }, 201)
      }
      if (method === 'PATCH') {
        const body = JSON.parse(options.body)
        return jsonResponse({ post: serverPost('new-post', body.title, { tags: ['정보'] }) })
      }
      if (method === 'DELETE') {
        const body = JSON.parse(options.body)
        return body.password === '2222'
          ? jsonResponse({ success: true })
          : jsonResponse({ error: '비밀번호가 일치하지 않습니다.' }, 403)
      }
      return jsonResponse({ error: 'unexpected' }, 500)
    }
    const { useCommunityPosts } = await freshModule('/src/composables/useCommunityPosts.js')
    const community = useCommunityPosts()
    await community.initializeCommunityPosts()

    const created = await community.createPost({
      title: '새 장소 추천',
      content: '산책하기 좋아요.',
      password: '2222',
      tagsInput: '추천',
    })
    assert.equal(created.id, 'new-post')
    assert.equal(community.posts.value.length, 1)

    const updated = await community.updatePost('new-post', {
      title: '수정된 장소',
      content: '수정된 내용',
      password: '2222',
      tagsInput: '정보',
    })
    assert.equal(updated.title, '수정된 장소')
    assert.deepEqual(updated.tags, ['정보'])

    assert.equal(await community.deletePost('new-post', 'wrong'), false)
    assert.equal(community.posts.value.length, 1)
    assert.equal(await community.deletePost('new-post', '2222'), true)
    assert.equal(community.posts.value.length, 0)
    assert.equal(community.selectedPostId.value, null)
  })

  test('좋아요는 낙관적으로 반영하고 서버 실패 시 되돌린다', async () => {
    const storage = createMemoryStorage()
    installLocalStorage(storage)
    let failLike = false
    globalThis.fetch = async (url, options = {}) => {
      const method = options.method ?? 'GET'
      if (method === 'GET') return jsonResponse({ posts: [serverPost('post-1', '공유 글')] })
      if (method === 'PATCH') {
        if (failLike) return jsonResponse({ error: '오류' }, 500)
        return jsonResponse({ post: serverPost('post-1', '공유 글', { likesCount: 1 }) })
      }
      return jsonResponse({ error: 'unexpected' }, 500)
    }
    const { useCommunityPosts } = await freshModule('/src/composables/useCommunityPosts.js')
    const community = useCommunityPosts()
    await community.initializeCommunityPosts()

    await community.toggleLike('post-1')
    assert.equal(community.posts.value[0].liked, true)
    assert.equal(community.posts.value[0].likesCount, 1)
    assert.equal(JSON.parse(storage.getItem(REACTIONS_KEY))['post-1'].liked, true)

    failLike = true
    await community.toggleLike('post-1')
    // 실패한 unlike 요청은 이전 상태(liked=true, count=1)로 되돌아간다.
    assert.equal(community.posts.value[0].liked, true)
    assert.equal(community.posts.value[0].likesCount, 1)
  })
})

describe('Places Visit Seoul 데이터 신뢰성 상태', () => {
  test('첫 청크를 즉시 노출하고 나머지 청크는 백그라운드에서 완성한다', async () => {
    const secondChunk = createDeferred()
    const secondChunkRequested = createDeferred()

    globalThis.fetch = async (url) => {
      const pathname = new URL(String(url), 'http://localhost').pathname
      if (pathname.endsWith('/index.json')) {
        return jsonResponse({ totalCount: 60, chunks: ['chunk-001.json', 'chunk-002.json'] })
      }
      if (pathname.endsWith('/chunk-002.json')) {
        secondChunkRequested.resolve()
        return secondChunk.promise
      }
      return jsonResponse({
        items: [snapshotPlace('KOP1', '먼저 보이는 장소', '문화관광')],
      })
    }

    const { useSeoulPlaces } = await freshSeoulPlacesModule()
    const placesState = useSeoulPlaces()
    const loading = placesState.load()

    await secondChunkRequested.promise
    assert.deepEqual(placesState.places.value.map(({ id }) => id), ['KOP1'])
    assert.equal(placesState.hasLoaded.value, true)
    assert.equal(placesState.loading.value, true)
    assert.equal(placesState.isInitialLoading.value, false)
    assert.equal(placesState.isBackgroundLoading.value, true)
    assert.equal(placesState.isRetrying.value, false)
    assert.equal(placesState.loadedCount.value, 1)
    assert.equal(placesState.totalCount.value, 60)

    secondChunk.resolve(
      jsonResponse({ items: [snapshotPlace('KOP2', '나중에 합쳐지는 장소', '쇼핑')] }),
    )
    await loading

    assert.deepEqual(placesState.places.value.map(({ id }) => id), ['KOP1', 'KOP2'])
    assert.equal(placesState.loading.value, false)
    assert.equal(placesState.isBackgroundLoading.value, false)
    assert.equal(placesState.isComplete.value, true)
  })

  test('각 청크 응답이 도착할 때마다 인덱스 순서로 장소 목록을 갱신한다', async () => {
    const chunkResponses = new Map([
      [2, createDeferred()],
      [3, createDeferred()],
      [4, createDeferred()],
    ])
    const chunkRequests = new Map([
      [2, createDeferred()],
      [3, createDeferred()],
      [4, createDeferred()],
    ])

    globalThis.fetch = async (url) => {
      const pathname = new URL(String(url), 'http://localhost').pathname
      if (pathname.endsWith('/index.json')) {
        return jsonResponse({
          totalCount: 160,
          chunks: ['chunk-001.json', 'chunk-002.json', 'chunk-003.json', 'chunk-004.json'],
        })
      }
      if (pathname.endsWith('/chunk-001.json')) {
        return jsonResponse({ items: [snapshotPlace('KOP1', '첫 청크 장소', '문화관광')] })
      }

      const chunk = Number(pathname.match(/chunk-(\d+)\.json$/)?.[1])
      chunkRequests.get(chunk).resolve()
      return chunkResponses.get(chunk).promise
    }

    const { useSeoulPlaces } = await freshSeoulPlacesModule()
    const placesState = useSeoulPlaces()
    const loading = placesState.load()
    await Promise.all([...chunkRequests.values()].map(({ promise }) => promise))

    const resolveChunk = (chunk) => {
      chunkResponses
        .get(chunk)
        .resolve(jsonResponse({ items: [snapshotPlace(`KOP${chunk}`, `${chunk} 청크 장소`, '쇼핑')] }))
    }

    assert.deepEqual(placesState.places.value.map(({ id }) => id), ['KOP1'])
    assert.equal(placesState.isBackgroundLoading.value, true)

    resolveChunk(4)
    await waitForCondition(() => placesState.loadedCount.value === 2)
    assert.deepEqual(placesState.places.value.map(({ id }) => id), ['KOP1', 'KOP4'])
    assert.equal(placesState.loading.value, true)

    resolveChunk(2)
    await waitForCondition(() => placesState.loadedCount.value === 3)
    assert.deepEqual(placesState.places.value.map(({ id }) => id), ['KOP1', 'KOP2', 'KOP4'])
    assert.equal(placesState.isComplete.value, false)

    resolveChunk(3)
    await loading

    assert.deepEqual(placesState.places.value.map(({ id }) => id), [
      'KOP1',
      'KOP2',
      'KOP3',
      'KOP4',
    ])
    assert.equal(placesState.loadedCount.value, 4)
    assert.equal(placesState.isBackgroundLoading.value, false)
    assert.equal(placesState.isComplete.value, true)
  })

  test('같은 언어의 여러 인스턴스는 진행 중 요청과 완료된 세션 캐시를 공유한다', async () => {
    const indexResponse = createDeferred()
    let indexRequestCount = 0
    let chunkRequestCount = 0
    globalThis.fetch = async (url) => {
      const pathname = new URL(String(url), 'http://localhost').pathname
      if (pathname.endsWith('/index.json')) {
        indexRequestCount += 1
        return indexResponse.promise
      }
      chunkRequestCount += 1
      return jsonResponse({ items: [snapshotPlace('KOP-shared', '공유 장소', '문화관광')] })
    }

    const { useSeoulPlaces } = await freshSeoulPlacesModule()
    const homeState = useSeoulPlaces()
    const statisticsState = useSeoulPlaces()

    const homeLoading = homeState.load()
    const statisticsLoading = statisticsState.load()
    assert.equal(indexRequestCount, 1)

    indexResponse.resolve(jsonResponse({ totalCount: 1, chunks: ['chunk-001.json'] }))
    await Promise.all([homeLoading, statisticsLoading])

    assert.deepEqual(homeState.places.value, statisticsState.places.value)
    assert.equal(homeState.places.value[0].id, 'KOP-shared')
    assert.equal(chunkRequestCount, 1)
    await statisticsState.load()
    assert.equal(indexRequestCount, 1)
    assert.equal(chunkRequestCount, 1)
  })

  test('언어 변경 시 해당 언어 캐시로 전환하고 기존 언어 결과도 재사용한다', async () => {
    const localeModule = await server.ssrLoadModule('/src/composables/useLocale.js')
    localeModule.setLocale('ko')
    const localizedItems = {
      ko: snapshotPlace('KOP-shopping', '서울 쇼핑 장소', '쇼핑'),
      en: snapshotPlace('KOP-shopping', 'Seoul Shopping Place', 'Shopping', {
        sourceId: 'ENP-shopping',
      }),
      ja: snapshotPlace('KOP-shopping', 'ソウルのショッピングスポット', 'ショッピング', {
        sourceId: 'JPP-shopping',
      }),
    }
    const requestCounts = new Map()
    globalThis.fetch = async (url) => {
      const pathname = new URL(String(url), 'http://localhost').pathname
      const [, , , lang, , file] = pathname.split('/')
      const key = `${lang}:${file}`
      requestCounts.set(key, (requestCounts.get(key) ?? 0) + 1)
      return file === 'index.json'
        ? jsonResponse({ totalCount: 1, chunks: ['chunk-001.json'] })
        : jsonResponse({ items: [localizedItems[lang]] })
    }

    const { useSeoulPlaces } = await freshSeoulPlacesModule()
    const scope = effectScope()
    const placesState = scope.run(() => useSeoulPlaces())

    try {
      await placesState.load()
      assert.equal(placesState.places.value[0].id, 'KOP-shopping')
      assert.equal(placesState.places.value[0].category, '쇼핑')

      localeModule.setLocale('en')
      await nextTick()
      await waitForCondition(() => placesState.places.value[0]?.title === 'Seoul Shopping Place')
      assert.equal(placesState.places.value[0].id, 'KOP-shopping')
      assert.equal(placesState.places.value[0].sourceId, 'ENP-shopping')
      assert.equal(placesState.places.value[0].category, 'Shopping')
      assert.equal(requestCounts.get('en:index.json'), 1)
      assert.equal(requestCounts.get('en:chunk-001.json'), 1)

      localeModule.setLocale('ja')
      await nextTick()
      await waitForCondition(
        () => placesState.places.value[0]?.title === 'ソウルのショッピングスポット',
      )
      assert.equal(placesState.places.value[0].id, 'KOP-shopping')
      assert.equal(placesState.places.value[0].sourceId, 'JPP-shopping')
      assert.equal(placesState.places.value[0].category, 'ショッピング')
      assert.equal(requestCounts.get('ja:index.json'), 1)
      assert.equal(requestCounts.get('ja:chunk-001.json'), 1)

      localeModule.setLocale('ko')
      await nextTick()
      assert.equal(placesState.places.value[0].id, 'KOP-shopping')
      assert.equal(requestCounts.get('ko:index.json'), 1)
      assert.equal(requestCounts.get('ko:chunk-001.json'), 1)
    } finally {
      scope.stop()
      localeModule.setLocale('ko')
    }
  })

  test('언어를 바꿔도 이전 언어의 지역정보 로딩을 백그라운드에서 완료한다', async () => {
    const localeModule = await server.ssrLoadModule('/src/composables/useLocale.js')
    localeModule.setLocale('ko')
    const koreanSecondChunk = createDeferred()
    const koreanSecondChunkRequested = createDeferred()
    const requestCounts = new Map()

    globalThis.fetch = async (url) => {
      const pathname = new URL(String(url), 'http://localhost').pathname
      const [, , , lang, , file] = pathname.split('/')
      const key = `${lang}:${file}`
      requestCounts.set(key, (requestCounts.get(key) ?? 0) + 1)

      if (file === 'index.json') {
        return jsonResponse({
          totalCount: lang === 'ko' ? 60 : 1,
          chunks: lang === 'ko' ? ['chunk-001.json', 'chunk-002.json'] : ['chunk-001.json'],
        })
      }
      if (lang === 'ko' && file === 'chunk-002.json') {
        koreanSecondChunkRequested.resolve()
        return koreanSecondChunk.promise
      }
      if (lang === 'ko') {
        return jsonResponse({ items: [snapshotPlace('KOP-bg-1', '한국어 첫 장소', '문화관광')] })
      }
      return jsonResponse({
        items: [
          snapshotPlace('KOP-bg-en', 'English place', 'Shopping', {
            sourceId: 'ENP-bg-1',
          }),
        ],
      })
    }

    const { useSeoulPlaces } = await freshSeoulPlacesModule()
    const scope = effectScope()
    const placesState = scope.run(() => useSeoulPlaces())

    try {
      const koreanLoading = placesState.load()
      await koreanSecondChunkRequested.promise
      assert.equal(placesState.places.value[0].title, '한국어 첫 장소')
      assert.equal(placesState.isBackgroundLoading.value, true)

      localeModule.setLocale('en')
      await nextTick()
      await waitForCondition(
        () => placesState.places.value[0]?.title === 'English place',
        '영어 저장소가 독립적으로 로드되어야 합니다.',
      )

      koreanSecondChunk.resolve(
        jsonResponse({ items: [snapshotPlace('KOP-bg-2', '한국어 두 번째 장소', '쇼핑')] }),
      )
      await koreanLoading
      assert.equal(placesState.places.value[0].title, 'English place')

      localeModule.setLocale('ko')
      await nextTick()
      assert.deepEqual(placesState.places.value.map(({ id }) => id), ['KOP-bg-1', 'KOP-bg-2'])
      assert.equal(placesState.isComplete.value, true)
      assert.equal(requestCounts.get('ko:index.json'), 1)
      assert.equal(requestCounts.get('ko:chunk-001.json'), 1)
      assert.equal(requestCounts.get('ko:chunk-002.json'), 1)
    } finally {
      scope.stop()
      localeModule.setLocale('ko')
    }
  })

  test('비짓서울 카테고리 배열과 언어별 누락 카테고리를 안전하게 정규화한다', async () => {
    const {
      extractCategoryName,
      isVisitSeoulFestivalCategory,
      normalizeVisitSeoulListItem,
    } = await freshModule('/src/utils/visitSeoul.js')

    assert.equal(extractCategoryName([' ショッピング ', '専門商店街']), 'ショッピング')
    assert.equal(extractCategoryName([' ショッピング ', '専門商店街'], 'last'), '専門商店街')
    assert.equal(extractCategoryName([null, 1, ' Culture ', {}]), 'Culture')
    assert.equal(isVisitSeoulFestivalCategory(' 축제/공연/행사 > 축제'), true)
    assert.equal(isVisitSeoulFestivalCategory(' Festivals/Events/Performances > Festivals'), true)
    assert.equal(isVisitSeoulFestivalCategory(' イベント・公演 > イベント'), true)
    assert.equal(isVisitSeoulFestivalCategory(' 문화관광 > 공연장'), false)

    const english = normalizeVisitSeoulListItem({
      cid: 'ENP-fallback',
      post_sj: 'English Place',
      lang_code_id: 'en',
      com_ctgry_sn: 'category-id',
      multi_lang_list: [
        { lang_code_id: 'ko', cid: 'KOP-fallback' },
        { lang_code_id: 'en', cid: 'ENP-fallback' },
      ],
    })
    const japanese = normalizeVisitSeoulListItem({
      cid: 'JPP-fallback',
      post_sj: '日本語スポット',
      lang_code_id: 'ja',
    })
    const requestedEnglish = normalizeVisitSeoulListItem(
      { cid: 'ENP-request-fallback', post_sj: 'Requested English Place' },
      'en',
    )

    assert.equal(english.category, 'Seoul Picks')
    assert.equal(english.contentTypeId, 'Seoul Picks')
    assert.equal(english.id, 'KOP-fallback')
    assert.equal(english.sourceId, 'ENP-fallback')
    assert.equal(japanese.category, 'ソウルのおすすめ')
    assert.equal(requestedEnglish.category, 'Seoul Picks')
  })

  test('여러 청크를 합치고 canonical id 중복을 인덱스 순서로 제거한다', async () => {
    globalThis.fetch = async (url) => {
      const pathname = new URL(String(url), 'http://localhost').pathname
      if (pathname.endsWith('/index.json')) {
        return jsonResponse({ totalCount: 3, chunks: ['chunk-001.json', 'chunk-002.json'] })
      }
      return pathname.endsWith('/chunk-001.json')
        ? jsonResponse({ items: [snapshotPlace('KOP1', '서울 전시', '문화관광')] })
        : jsonResponse({
            items: [
              snapshotPlace('KOP1', '중복 서울 전시', '문화관광'),
              snapshotPlace('KOP2', '서울 쇼핑', '쇼핑'),
            ],
          })
    }
    const { useSeoulPlaces } = await freshSeoulPlacesModule()
    const placesState = useSeoulPlaces()

    const loading = placesState.load()
    assert.equal(placesState.isInitialLoading.value, true)
    await loading

    assert.deepEqual(
      placesState.places.value.map(({ id, category }) => ({ id, category })),
      [
        { id: 'KOP1', category: '문화관광' },
        { id: 'KOP2', category: '쇼핑' },
      ],
    )
    assert.equal(placesState.places.value[0].title, '서울 전시')
    assert.equal(placesState.totalCount.value, 3)
    assert.equal(placesState.loadedCount.value, 2)
    assert.deepEqual(placesState.failedSources.value, [])
    assert.equal(placesState.error.value, null)
    assert.equal(placesState.isPartialFailure.value, false)
    assert.equal(placesState.isTotalFailure.value, false)
    assert.equal(placesState.isEmpty.value, false)
  })

  test('일부 청크 실패 시 성공 항목과 안전한 실패 소스 정보를 함께 유지한다', async () => {
    globalThis.fetch = async (url) => {
      const pathname = new URL(String(url), 'http://localhost').pathname
      if (pathname.endsWith('/index.json')) {
        return jsonResponse({ totalCount: 60, chunks: ['chunk-001.json', 'chunk-002.json'] })
      }
      if (pathname.endsWith('/chunk-002.json')) {
        return jsonResponse({ internal: 'upstream detail' }, 503)
      }
      return jsonResponse({ items: [snapshotPlace('KOP1', '부분 성공 장소', '문화관광')] })
    }
    const { useSeoulPlaces } = await freshSeoulPlacesModule()
    const placesState = useSeoulPlaces()

    await placesState.load()

    assert.equal(placesState.places.value.length, 1)
    assert.equal(placesState.places.value[0].title, '부분 성공 장소')
    assert.deepEqual(placesState.failedSources.value, [
      { key: 'visitSeoul', label: '비짓서울 관광정보' },
    ])
    assert.equal(placesState.error.value, null)
    assert.equal(placesState.isPartialFailure.value, true)
    assert.equal(placesState.isTotalFailure.value, false)
    assert.equal(JSON.stringify(placesState.failedSources.value).includes('upstream detail'), false)
  })

  test('부분 실패 재시도에서 이전에 성공한 청크의 장소를 잃지 않는다', async () => {
    const thirdChunk = createDeferred()
    const thirdChunkRequested = createDeferred()
    let secondChunkRequests = 0
    let thirdChunkRequests = 0
    globalThis.fetch = async (url) => {
      const pathname = new URL(String(url), 'http://localhost').pathname
      if (pathname.endsWith('/index.json')) {
        return jsonResponse({
          totalCount: 110,
          chunks: ['chunk-001.json', 'chunk-002.json', 'chunk-003.json'],
        })
      }
      if (pathname.endsWith('/chunk-001.json')) {
        return jsonResponse({ items: [snapshotPlace('KOP1', '첫 청크 장소', '문화관광')] })
      }
      if (pathname.endsWith('/chunk-002.json')) {
        secondChunkRequests += 1
        return jsonResponse({ items: [snapshotPlace('KOP2', '두 번째 청크 장소', '쇼핑')] })
      }

      thirdChunkRequests += 1
      if (thirdChunkRequests <= 4) {
        return jsonResponse({}, 503)
      }
      thirdChunkRequested.resolve()
      return thirdChunk.promise
    }

    const { useSeoulPlaces } = await freshSeoulPlacesModule()
    const placesState = useSeoulPlaces()

    await placesState.load()
    assert.deepEqual(placesState.places.value.map(({ id }) => id), ['KOP1', 'KOP2'])
    assert.equal(placesState.isPartialFailure.value, true)

    const retry = placesState.load()
    await thirdChunkRequested.promise
    assert.deepEqual(placesState.places.value.map(({ id }) => id), ['KOP1', 'KOP2'])
    assert.equal(placesState.isRetrying.value, true)

    thirdChunk.resolve(
      jsonResponse({ items: [snapshotPlace('KOP3', '세 번째 청크 장소', '쇼핑')] }),
    )
    await retry
    assert.deepEqual(placesState.places.value.map(({ id }) => id), [
      'KOP1',
      'KOP2',
      'KOP3',
    ])
    assert.equal(secondChunkRequests, 1)
    assert.equal(thirdChunkRequests, 5)
    assert.equal(placesState.isPartialFailure.value, false)
    assert.equal(placesState.isComplete.value, true)
  })

  test('전체 실패와 정상 빈 결과를 서로 다른 상태로 구분한다', async () => {
    globalThis.fetch = async () => jsonResponse({}, 500)
    const { useSeoulPlaces } = await freshSeoulPlacesModule()
    const failedState = useSeoulPlaces()

    await failedState.load()

    assert.deepEqual(failedState.places.value, [])
    assert.equal(failedState.failedSources.value.length, 1)
    assert.equal(failedState.error.value, '장소 정보를 불러오지 못했습니다.')
    assert.equal(failedState.isTotalFailure.value, true)
    assert.equal(failedState.isEmpty.value, false)

    globalThis.fetch = async () => jsonResponse({ totalCount: 0, chunks: [] })
    const { useSeoulPlaces: useEmptyPlaces } = await freshSeoulPlacesModule()
    const emptyState = useEmptyPlaces()
    await emptyState.load()

    assert.equal(emptyState.isTotalFailure.value, false)
    assert.equal(emptyState.isEmpty.value, true)
    assert.equal(emptyState.error.value, null)
  })

  test('실패 후 재시도 성공을 반영하고 로딩 중 중복 요청을 막는다', async () => {
    const retryIndex = createDeferred()
    let indexRequestCount = 0
    let chunkRequestCount = 0
    globalThis.fetch = async (url) => {
      const pathname = new URL(String(url), 'http://localhost').pathname
      if (pathname.endsWith('/index.json')) {
        indexRequestCount += 1
        return indexRequestCount === 1 ? jsonResponse({}, 503) : retryIndex.promise
      }
      chunkRequestCount += 1
      return jsonResponse({ items: [snapshotPlace('KOP-retry', '재시도 성공 장소', '문화관광')] })
    }
    const { useSeoulPlaces } = await freshSeoulPlacesModule()
    const placesState = useSeoulPlaces()

    await placesState.load()
    assert.equal(placesState.isTotalFailure.value, true)

    const retry = placesState.load()
    const duplicate = placesState.load()
    assert.equal(placesState.isRetrying.value, true)
    assert.equal(indexRequestCount, 2)

    retryIndex.resolve(jsonResponse({ totalCount: 1, chunks: ['chunk-001.json'] }))
    await Promise.all([retry, duplicate])

    assert.equal(indexRequestCount, 2)
    assert.equal(chunkRequestCount, 1)
    assert.equal(placesState.loading.value, false)
    assert.equal(placesState.isRetrying.value, false)
    assert.equal(placesState.isTotalFailure.value, false)
    assert.equal(placesState.places.value[0].id, 'KOP-retry')
    assert.deepEqual(placesState.failedSources.value, [])
  })
})

describe('챗봇 대화 상태', () => {
  test('성공 응답을 순서대로 추가하고 최근 20개 history만 전송한다', async () => {
    const requests = []
    globalThis.fetch = async (url, options) => {
      assert.equal(String(url), '/.netlify/functions/chat')
      const body = JSON.parse(options.body)
      requests.push(body)
      const reply = requests.length === 11 ? '긴'.repeat(2105) : `답변-${requests.length}`
      return jsonResponse({ reply })
    }
    const { useChatbot } = await freshModule('/src/composables/useChatbot.js')
    const chatbot = useChatbot()

    for (let index = 1; index <= 12; index += 1) {
      chatbot.input.value = ` 질문-${index} `
      assert.equal(chatbot.canSend.value, true)
      await chatbot.sendMessage()
    }

    assert.equal(requests[0].message, '질문-1')
    assert.equal(requests[0].locale, 'ko')
    assert.deepEqual(requests[0].history, [])
    assert.equal(requests.at(-1).history.length, 20)
    assert.equal(requests.at(-1).history.at(-1).content.length, 2000)
    assert.equal(requests.at(-1).history.at(-1).role, 'assistant')
    assert.equal(chatbot.messages.value.length, 24)
    assert.equal(chatbot.messages.value.at(-2).content, '질문-12')
    assert.equal(chatbot.messages.value.at(-1).content, '답변-12')
    assert.equal(chatbot.loading.value, false)
    assert.equal(chatbot.error.value, null)
    assert.equal(chatbot.canSend.value, false)
  })

  test('서버 실패 시 pending 메시지를 제거하고 입력값과 안전한 오류를 복원한다', async () => {
    globalThis.fetch = async () => jsonResponse({ error: '잠시 후 다시 시도해 주세요.' }, 502)
    const { useChatbot } = await freshModule('/src/composables/useChatbot.js')
    const chatbot = useChatbot()
    chatbot.input.value = '실패할 질문'

    await chatbot.sendMessage()

    assert.deepEqual(chatbot.messages.value, [])
    assert.equal(chatbot.input.value, '실패할 질문')
    assert.equal(chatbot.error.value, '챗봇 응답을 불러오지 못했습니다.')
    assert.equal(chatbot.loading.value, false)
  })

  test('진행 중 중복 전송을 차단하고 취소된 늦은 응답을 무시한다', async () => {
    const deferred = createDeferred()
    let requestCount = 0
    let capturedSignal
    globalThis.fetch = async (_url, options) => {
      requestCount += 1
      capturedSignal = options.signal
      return deferred.promise
    }
    const { useChatbot } = await freshModule('/src/composables/useChatbot.js')
    const chatbot = useChatbot()
    chatbot.input.value = '취소할 질문'

    const pending = chatbot.sendMessage()
    await chatbot.sendMessage()
    assert.equal(requestCount, 1)
    assert.equal(chatbot.loading.value, true)
    assert.equal(chatbot.messages.value.length, 1)

    chatbot.cancel()
    assert.equal(capturedSignal.aborted, true)
    assert.equal(chatbot.loading.value, false)
    assert.equal(chatbot.input.value, '취소할 질문')
    assert.deepEqual(chatbot.messages.value, [])

    deferred.resolve(jsonResponse({ reply: '늦게 도착한 응답' }))
    await pending
    assert.deepEqual(chatbot.messages.value, [])
    assert.equal(chatbot.error.value, null)
  })

  test('빈 입력은 네트워크 요청 없이 한국어 오류로 안내한다', async () => {
    let requestCount = 0
    globalThis.fetch = async () => {
      requestCount += 1
      return jsonResponse({ reply: '호출되면 안 됨' })
    }
    const { useChatbot } = await freshModule('/src/composables/useChatbot.js')
    const chatbot = useChatbot()
    chatbot.input.value = '   '

    await chatbot.sendMessage()

    assert.equal(requestCount, 0)
    assert.equal(chatbot.error.value, '메시지를 입력해 주세요.')
  })
})

describe('UI 언어 상태', () => {
  test('저장된 언어를 복원하고 번역·보간·언어 변경을 안전하게 처리한다', async () => {
    const storage = createMemoryStorage({ 'localhub-locale': 'en' })
    installLocalStorage(storage)
    const { useLocale } = await freshModule('/src/composables/useLocale.js')
    const localeState = useLocale()

    assert.equal(localeState.locale.value, 'en')
    assert.equal(localeState.numberLocale.value, 'en-US')
    assert.equal(localeState.t('layout.nav.places'), 'Places')
    assert.equal(localeState.t('places.resultCount', { count: 3 }), 'Results: 3')
    assert.equal(localeState.t('placeKeywords.restaurant'), 'Restaurants')
    assert.equal(localeState.t('popular.keywords.cafe'), 'Cafe')
    assert.equal(localeState.t('community.title'), 'Community Posts')
    assert.equal(
      localeState.t('community.subtitle'),
      'Share stories from around Seoul and find the information you need.',
    )
    assert.equal(localeState.t('community.likedOnly'), 'Liked posts')
    assert.equal(localeState.t('common.titleAndContent'), 'Title + content')

    assert.equal(localeState.setLocale('ja'), true)
    assert.equal(localeState.locale.value, 'ja')
    assert.equal(localeState.numberLocale.value, 'ja-JP')
    assert.equal(storage.getItem('localhub-locale'), 'ja')
    assert.equal(localeState.t('layout.nav.places'), 'スポット')
    assert.equal(localeState.t('placeKeywords.restaurant'), 'グルメ')
    assert.equal(localeState.t('popular.keywords.cafe'), 'カフェ')
    assert.equal(localeState.t('community.title'), '投稿一覧')
    assert.equal(
      localeState.t('community.subtitle'),
      'ソウル各地のストーリーを共有し、必要な情報を探してみましょう。',
    )
    assert.equal(localeState.t('community.bookmarkedOnly'), 'ブックマークした投稿')
    assert.equal(localeState.t('common.all'), 'すべて')
    assert.equal(
      localeState.t('community.detailAria', { title: '영장류 GOAT' }),
      '「영장류 GOAT」の投稿詳細を見る',
    )

    assert.equal(localeState.setLocale('fr'), false)
    assert.equal(localeState.locale.value, 'ja')
    assert.equal(localeState.t('missing.translation'), 'missing.translation')
  })

  test('한국어·영어·일본어 번역 사전이 같은 키 구조를 가진다', async () => {
    const { messages } = await freshModule('/src/i18n/messages.js')

    function collectKeys(value, prefix = '') {
      return Object.entries(value).flatMap(([key, entry]) => {
        const path = prefix ? `${prefix}.${key}` : key
        return typeof entry === 'string' ? [path] : collectKeys(entry, path)
      })
    }

    const koreanKeys = collectKeys(messages.ko).sort()
    assert.deepEqual(collectKeys(messages.en).sort(), koreanKeys)
    assert.deepEqual(collectKeys(messages.ja).sort(), koreanKeys)
  })
})

describe('상세 드로어 상태', () => {
  test('선택 객체를 열고 닫는다', async () => {
    const { useDetailDrawer } = await freshModule('/src/composables/useDetailDrawer.js')
    const drawer = useDetailDrawer()
    const place = { id: 'place-1', title: '선택한 장소' }

    drawer.openDetail(place)
    assert.deepEqual(drawer.selectedItem.value, place)

    drawer.closeDetail()
    assert.equal(drawer.selectedItem.value, null)
  })
})
