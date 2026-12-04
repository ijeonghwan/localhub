import assert from 'node:assert/strict'
import { after, afterEach, before, describe, test } from 'node:test'
import { effectScope, nextTick } from 'vue'
import { createServer } from 'vite'

const originalFetch = globalThis.fetch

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
  // URL query만 바꾼 진입 모듈뿐 아니라 의존 모듈의 모듈 범위 캐시도 테스트마다 격리한다.
  server.moduleGraph.invalidateAll()
})

after(async () => {
  await server.close()
})

async function freshModule(path) {
  moduleSequence += 1
  return server.ssrLoadModule(`${path}?snapshot-unit=${moduleSequence}`)
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  })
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

function festival(id, title, overrides = {}) {
  return {
    id,
    sourceId: id,
    title,
    address: null,
    detailAddress: null,
    districtCode: null,
    image: null,
    telephone: null,
    lng: null,
    lat: null,
    startDate: null,
    endDate: null,
    dateStatus: 'unverified',
    ...overrides,
  }
}

async function waitForCondition(predicate, message = '조건이 제한 시간 안에 충족되어야 합니다.') {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (predicate()) return
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  assert.fail(message)
}

describe('Visit Seoul 정적 스냅샷 서비스', () => {
  test('동일 URL의 진행 중 요청과 성공 결과를 공유한다', async () => {
    const response = createDeferred()
    let fetchCount = 0
    globalThis.fetch = () => {
      fetchCount += 1
      return response.promise
    }

    const { fetchVisitSeoulFestivalsSnapshot } = await freshModule(
      '/src/services/visitSeoulSnapshotService.js',
    )
    const first = fetchVisitSeoulFestivalsSnapshot('ko')
    const second = fetchVisitSeoulFestivalsSnapshot('ko')

    assert.equal(fetchCount, 1)
    response.resolve(jsonResponse({ items: [festival('festival-1', '서울 축제')] }))

    const [firstResult, secondResult] = await Promise.all([first, second])
    assert.strictEqual(firstResult, secondResult)

    const cached = await fetchVisitSeoulFestivalsSnapshot('ko')
    assert.strictEqual(cached, firstResult)
    assert.equal(fetchCount, 1)
  })

  test('실패한 요청은 캐시하지 않고 다음 호출에서 다시 시도한다', async () => {
    let fetchCount = 0
    globalThis.fetch = async () => {
      fetchCount += 1
      return fetchCount === 1
        ? jsonResponse({ error: 'temporary' }, 503)
        : jsonResponse({ items: [festival('festival-retry', '재시도 축제')] })
    }

    const { fetchVisitSeoulFestivalsSnapshot } = await freshModule(
      '/src/services/visitSeoulSnapshotService.js',
    )
    await assert.rejects(fetchVisitSeoulFestivalsSnapshot('ja'), /503/)

    const retried = await fetchVisitSeoulFestivalsSnapshot('ja')
    assert.equal(retried.items[0].title, '재시도 축제')
    assert.equal(fetchCount, 2)
  })

  test('상위 디렉터리로 벗어나는 장소 청크 경로를 fetch 전에 거부한다', async () => {
    let fetchCount = 0
    globalThis.fetch = async () => {
      fetchCount += 1
      return jsonResponse({ items: [] })
    }

    const { fetchVisitSeoulPlacesChunk } = await freshModule(
      '/src/services/visitSeoulSnapshotService.js',
    )

    assert.throws(
      () => fetchVisitSeoulPlacesChunk('en', '../private.json'),
      /청크 경로가 올바르지 않습니다/,
    )
    assert.equal(fetchCount, 0)
  })
})

describe('정적 축제 캘린더 상태', () => {
  test('언어별 요청을 공유하고 이전 언어 로딩을 유지하며 재방문 캐시를 사용한다', async () => {
    const koreanResponse = createDeferred()
    const requestCounts = new Map()
    const koreanFestival = festival('KOP-festival', '서울 여름 축제', {
      sourceId: 'KOP-festival-source',
      address: '서울 중구 세종대로 110',
      detailAddress: '서울광장',
      telephone: '02-120',
      lng: 126.978,
      lat: 37.5665,
      startDate: '20260701',
      endDate: '20260731',
      dateStatus: 'verified',
    })
    const englishFestival = festival('KOP-festival', 'Seoul Summer Festival', {
      sourceId: 'ENP-festival-source',
      address: '110 Sejong-daero, Jung-gu, Seoul',
      startDate: '20260701',
      endDate: '20260731',
      dateStatus: 'verified',
    })

    globalThis.fetch = async (url) => {
      const match = String(url).match(/\/visitseoul\/(ko|en|ja)\/festivals\.json$/)
      const lang = match?.[1]
      assert.ok(lang, `예상하지 못한 스냅샷 URL: ${String(url)}`)
      requestCounts.set(lang, (requestCounts.get(lang) ?? 0) + 1)
      if (lang === 'ko') return koreanResponse.promise
      if (lang === 'en') return jsonResponse({ items: [englishFestival] })
      return jsonResponse({ items: [] })
    }

    const localeModule = await server.ssrLoadModule('/src/composables/useLocale.js')
    localeModule.setLocale('ko')
    const { useFestivalCalendar } = await freshModule(
      '/src/composables/useFestivalCalendar.js',
    )
    const scope = effectScope()
    const states = scope.run(() => [useFestivalCalendar(), useFestivalCalendar()])
    const [firstState, secondState] = states

    try {
      const firstKoreanLoad = firstState.load()
      const secondKoreanLoad = secondState.load()
      assert.equal(requestCounts.get('ko'), 1)
      assert.equal(firstState.loading.value, true)
      assert.equal(secondState.loading.value, true)

      localeModule.setLocale('en')
      await nextTick()
      await waitForCondition(
        () => firstState.festivals.value[0]?.title === 'Seoul Summer Festival',
        '영어 스냅샷이 활성 저장소에 반영되어야 합니다.',
      )
      assert.equal(requestCounts.get('en'), 1)
      assert.equal(firstState.isComplete.value, true)

      koreanResponse.resolve(jsonResponse({ items: [koreanFestival] }))
      await Promise.all([firstKoreanLoad, secondKoreanLoad])
      assert.equal(firstState.festivals.value[0].title, 'Seoul Summer Festival')

      localeModule.setLocale('ko')
      await nextTick()
      assert.equal(firstState.festivals.value[0].title, '서울 여름 축제')
      assert.equal(secondState.festivals.value[0].address, '서울 중구 세종대로 110')
      assert.equal(firstState.festivals.value[0].detailAddress, '서울광장')
      assert.equal(firstState.festivals.value[0].telephone, '02-120')
      assert.equal(firstState.festivals.value[0].lng, 126.978)
      assert.equal(firstState.festivals.value[0].lat, 37.5665)
      assert.equal(firstState.festivals.value[0].startDate, '20260701')
      assert.equal(firstState.festivals.value[0].endDate, '20260731')
      assert.equal(firstState.festivals.value[0].dateStatus, 'verified')
      assert.equal(firstState.hasLoaded.value, true)
      assert.equal(firstState.isComplete.value, true)

      await Promise.all([firstState.load(), secondState.load()])
      assert.equal(requestCounts.get('ko'), 1)
      assert.equal(requestCounts.get('en'), 1)
    } finally {
      scope.stop()
      localeModule.setLocale('ko')
    }
  })
})
