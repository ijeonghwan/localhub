import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { extractItems, normalizePublicData, normalizeRecord } from '../../src/utils/normalize.js'
import {
  createNaverDestinationName,
  createNaverDirectionsUrl,
  createNaverMapSearchUrl,
  isValidSeoulCoordinate,
  normalizeSeoulCoordinates,
} from '../../src/utils/naverMap.js'
import { loadNaverMaps, NAVER_MAP_LOADER_ERROR_CODES } from '../../src/services/naverMapLoader.js'
import { extractPlaceKeywordKeys } from '../../src/utils/placeKeywords.js'
import {
  countByField,
  createChartData,
  createFieldChartData,
  createSummary,
  getSupportedGroupFields,
} from '../../src/utils/chart.js'
import {
  createFestivalSummary,
  filterFestivalsByDate,
  filterFestivalsByMonth,
  formatFestivalDate,
  getFestivalStatus,
  isValidFestivalDate,
  normalizeFestivalData,
  normalizeFestivalRecord,
  parseFestivalDate,
} from '../../src/utils/festival.js'

describe('공개데이터 정규화', () => {
  test('유효한 필드만 표준 형태로 변환하고 원본은 변경하지 않는다', () => {
    const raw = {
      contentType: '관광지',
      items: [
        {
          contentid: 'place-1',
          title: '경복궁',
          addr1: '서울 종로구',
          contenttypeid: '12',
          lDongSignguCd: '11110',
          firstimage: 'https://example.com/palace.jpg',
          mapx: '126.9769',
          mapy: '37.5796',
          ignored: '원본 전용 필드',
        },
        { contentid: 'missing-title' },
      ],
    }
    const original = structuredClone(raw)

    assert.deepEqual(normalizePublicData(raw), [
      {
        id: 'place-1',
        title: '경복궁',
        address: '서울 종로구',
        contentTypeId: '12',
        districtCode: '11110',
        image: 'https://example.com/palace.jpg',
        lng: 126.9769,
        lat: 37.5796,
      },
    ])
    assert.deepEqual(raw, original)
  })

  test('누락된 선택 필드와 잘못된 좌표는 null로 정규화한다', () => {
    assert.deepEqual(
      normalizeRecord({
        contentid: 'place-2',
        title: '좌표 미확인 장소',
        mapx: 'not-a-number',
        mapy: '',
      }),
      {
        id: 'place-2',
        title: '좌표 미확인 장소',
        address: null,
        contentTypeId: null,
        districtCode: null,
        image: null,
        lng: null,
        lat: null,
      },
    )
    assert.equal(normalizeRecord(null), null)
    assert.equal(normalizeRecord({ contentid: 'place-3', title: '' }), null)
  })

  test('정상 빈 배열과 지원하지 않는 최상위 구조를 구분한다', () => {
    assert.deepEqual(extractItems({ items: [] }), [])
    assert.throws(() => extractItems(null), /데이터 형식이 올바르지 않습니다/)
    assert.throws(() => extractItems({ items: {} }), /데이터 형식이 올바르지 않습니다/)
  })
})

describe('통계 데이터 계산', () => {
  const places = [
    {
      id: '1',
      contentTypeId: '12',
      districtCode: '11110',
      image: 'image.jpg',
      lng: 126.9,
      lat: 37.5,
    },
    {
      id: '2',
      contentTypeId: '14',
      districtCode: '11110',
      image: null,
      lng: null,
      lat: 37.5,
    },
    {
      id: '3',
      contentTypeId: '12',
      districtCode: ' ',
      image: '',
      lng: 127,
      lat: 37.6,
    },
  ]

  test('허용된 필드를 집계하고 차트 계약으로 변환한다', () => {
    const original = structuredClone(places)
    const grouped = countByField(places, 'contentTypeId')

    assert.deepEqual(grouped, [
      { key: '12', count: 2 },
      { key: '14', count: 1 },
    ])
    assert.deepEqual(createChartData(grouped, { datasetLabel: '유형별 장소' }), {
      labels: ['12', '14'],
      datasets: [{ label: '유형별 장소', data: [2, 1] }],
    })
    assert.deepEqual(createFieldChartData(places, 'districtCode'), {
      labels: ['11110'],
      datasets: [{ label: '장소 수', data: [2] }],
    })
    assert.deepEqual(places, original)
  })

  test('요약 통계와 빈 차트 상태를 안전하게 계산한다', () => {
    assert.deepEqual(createSummary(places), {
      total: 3,
      withImage: 1,
      withoutImage: 2,
      withCoordinates: 2,
    })
    assert.deepEqual(createChartData([]), { labels: [], datasets: [] })

    const fields = getSupportedGroupFields()
    fields.push('unexpected')
    assert.deepEqual(getSupportedGroupFields(), ['contentTypeId', 'districtCode'])
  })

  test('지원하지 않는 집계와 잘못된 차트 항목은 오류로 처리한다', () => {
    assert.throws(() => countByField(places, 'title'), /지원하지 않는 집계 기준입니다/)
    assert.throws(
      () => createChartData([{ key: '12', count: Number.NaN }]),
      /차트 데이터 형식이 올바르지 않습니다/,
    )
  })
})

describe('축제 날짜와 캘린더 계산', () => {
  test('실재하는 YYYYMMDD 날짜만 검증하고 표시 형식으로 변환한다', () => {
    assert.equal(isValidFestivalDate('20240229'), true)
    assert.equal(isValidFestivalDate('20230229'), false)
    assert.equal(isValidFestivalDate('20241301'), false)
    assert.equal(formatFestivalDate('20260715'), '2026-07-15')
    assert.equal(formatFestivalDate('20260230'), null)

    const parsed = parseFestivalDate('20260715')
    assert.ok(parsed instanceof Date)
    assert.equal(parsed.getFullYear(), 2026)
    assert.equal(parsed.getMonth(), 6)
    assert.equal(parsed.getDate(), 15)
  })

  test('검증·미확인·오류 기간을 구분해 정규화하고 원본을 보존한다', () => {
    const raw = {
      items: [
        {
          contentid: 'festival-1',
          title: '서울 여름축제',
          addr1: '서울 중구',
          mapx: '126.978',
          mapy: '37.5665',
          eventstartdate: '20260710',
          eventenddate: '20260720',
        },
        {
          contentid: 'festival-2',
          title: '날짜 미확인 축제',
          mapx: 'not-a-number',
          mapy: '',
          eventstartdate: '',
          eventenddate: '',
        },
        {
          contentid: 'festival-3',
          title: '기간 오류 축제',
          eventstartdate: '20260720',
          eventenddate: '20260710',
        },
        { contentid: 'missing-title' },
      ],
    }
    const original = structuredClone(raw)
    const normalized = normalizeFestivalData(raw)

    assert.equal(normalized.length, 3)
    assert.deepEqual(
      normalized.map(({ dateStatus, startDate, endDate }) => ({
        dateStatus,
        startDate,
        endDate,
      })),
      [
        { dateStatus: 'verified', startDate: '20260710', endDate: '20260720' },
        { dateStatus: 'unverified', startDate: null, endDate: null },
        { dateStatus: 'invalid', startDate: null, endDate: null },
      ],
    )
    assert.deepEqual(
      normalized.map(({ lat, lng }) => ({ lat, lng })),
      [
        { lat: 37.5665, lng: 126.978 },
        { lat: null, lng: null },
        { lat: null, lng: null },
      ],
    )
    assert.deepEqual(raw, original)
    assert.equal(normalizeFestivalRecord({ contentid: 'festival-4' }), null)
  })

  test('월·일 필터와 기준일 상태를 기간 경계 포함으로 계산한다', () => {
    const festivals = [
      {
        id: 'late',
        title: '늦게 시작',
        dateStatus: 'verified',
        startDate: '20260720',
        endDate: '20260802',
      },
      {
        id: 'early',
        title: '먼저 시작',
        dateStatus: 'verified',
        startDate: '20260628',
        endDate: '20260701',
      },
      {
        id: 'unknown',
        title: '미확인',
        dateStatus: 'unverified',
        startDate: null,
        endDate: null,
      },
    ]

    assert.deepEqual(
      filterFestivalsByMonth(festivals, 2026, 7).map(({ id }) => id),
      ['early', 'late'],
    )
    assert.deepEqual(
      filterFestivalsByDate(festivals, '20260701').map(({ id }) => id),
      ['early'],
    )
    assert.equal(getFestivalStatus(festivals[1], new Date(2026, 5, 27)), 'upcoming')
    assert.equal(getFestivalStatus(festivals[1], new Date(2026, 6, 1)), 'ongoing')
    assert.equal(getFestivalStatus(festivals[1], new Date(2026, 6, 2)), 'ended')
    assert.equal(getFestivalStatus(festivals[2], new Date(2026, 6, 1)), 'unverified')
  })

  test('캘린더 요약에서 날짜 상태별 실제 항목 수를 센다', () => {
    const festivals = [
      { dateStatus: 'verified' },
      { dateStatus: 'verified' },
      { dateStatus: 'unverified' },
      { dateStatus: 'invalid' },
    ]

    assert.deepEqual(createFestivalSummary(festivals, 1), {
      total: 4,
      verified: 2,
      unverified: 1,
      invalid: 1,
      visibleInMonth: 1,
    })
    assert.throws(() => filterFestivalsByMonth(festivals, 2026, 13), /연도와 월을 확인해 주세요/)
  })
})

describe('NAVER 지도 유틸', () => {
  test('지도 목적지명은 제목을 제외하고 주소와 상세주소를 중복 없이 합친다', () => {
    assert.equal(
      createNaverDestinationName({
        title: '서울시립미술관 난지미술창작스튜디오 20주년 기념전 《사랑의 기원》',
        address: ' 서울 중구 덕수궁길 61 (서소문동, 서울시립미술관) ',
        detailAddress: ' (서소문동,서울시립미술관) ',
      }),
      '서울 중구 덕수궁길 61 (서소문동, 서울시립미술관)',
    )

    assert.equal(
      createNaverDestinationName({
        title: '장소명',
        address: '서울 중구 덕수궁길 61',
        detailAddress: '본관 2층',
      }),
      '서울 중구 덕수궁길 61 본관 2층',
    )

    assert.equal(
      createNaverDestinationName({
        title: '장소명',
        address: '서울 중구 덕수궁길 61',
        detailAddress: '서울 중구 덕수궁길 61 본관 2층',
      }),
      '서울 중구 덕수궁길 61 본관 2층',
    )
  })

  test('지도 목적지명은 주소 정보가 없을 때만 제목을 사용한다', () => {
    assert.equal(
      createNaverDestinationName({
        title: '장소명',
        address: null,
        detailAddress: ' 별관 ',
      }),
      '별관',
    )
    assert.equal(createNaverDestinationName({ title: ' 장소명 ', address: null }), '장소명')
    assert.equal(createNaverDestinationName({ title: '  ' }), null)
  })

  test('서울권 좌표를 숫자로 정규화하고 범위 밖 좌표를 거부한다', () => {
    assert.deepEqual(normalizeSeoulCoordinates('37.5665', '126.978'), {
      lat: 37.5665,
      lng: 126.978,
    })
    assert.equal(isValidSeoulCoordinate(37.715, 127.269), true)
    assert.equal(isValidSeoulCoordinate(35.1796, 129.0756), false)
    assert.equal(isValidSeoulCoordinate('', 126.978), false)
    assert.equal(isValidSeoulCoordinate(Number.NaN, 126.978), false)
  })

  test('공식 nmap URL Scheme에 목적지와 앱 식별자를 안전하게 담는다', () => {
    const url = createNaverDirectionsUrl({
      lat: 37.5665,
      lng: 126.978,
      name: '서울 시청 & 광장',
      appName: 'https://localhub.example',
      mode: 'public',
    })

    assert.ok(url?.startsWith('nmap://route/public?'))
    const parsed = new URL(url)
    assert.equal(parsed.searchParams.get('dlat'), '37.5665')
    assert.equal(parsed.searchParams.get('dlng'), '126.978')
    assert.equal(parsed.searchParams.get('dname'), '서울 시청 & 광장')
    assert.equal(parsed.searchParams.get('appname'), 'https://localhub.example')
  })

  test('유효하지 않은 길찾기 입력은 URL을 만들지 않는다', () => {
    assert.equal(createNaverDirectionsUrl({ lat: 37.5665, lng: 126.978, appName: '' }), null)
    assert.equal(
      createNaverDirectionsUrl({
        lat: 37.5665,
        lng: 126.978,
        appName: 'https://localhub.example',
        mode: 'flight',
      }),
      null,
    )
  })

  test('웹 지도 검색어는 경로에서 안전하게 인코딩한다', () => {
    const url = createNaverMapSearchUrl('서울 시청 & 광장?')

    assert.equal(
      url,
      'https://map.naver.com/p/search/%EC%84%9C%EC%9A%B8%20%EC%8B%9C%EC%B2%AD%20%26%20%EA%B4%91%EC%9E%A5%3F',
    )
    assert.equal(createNaverMapSearchUrl('  '), null)
  })

  test('브라우저가 아닌 환경에서는 SDK를 호출하지 않고 안전한 오류를 반환한다', async () => {
    await assert.rejects(
      loadNaverMaps({ clientId: 'public-client-id', language: 'ko' }),
      (error) => error?.code === NAVER_MAP_LOADER_ERROR_CODES.browserUnavailable,
    )
  })

  test('동시 SDK 요청을 공유하고 준비 콜백 이후 Map 생성자를 기다린다', async () => {
    const scripts = []
    const timers = []
    const fakeWindow = {
      naver: undefined,
      setTimeout: (callback, delay) => {
        timers.push({ callback, delay, canceled: false })
        return timers.length
      },
      clearTimeout: (timerId) => {
        if (timers[timerId - 1]) timers[timerId - 1].canceled = true
      },
    }
    const fakeDocument = {
      getElementById: () => null,
      createElement: () => ({
        addEventListener: () => {},
        remove: () => {},
      }),
      head: {
        append: (script) => scripts.push(script),
      },
    }

    globalThis.window = fakeWindow
    globalThis.document = fakeDocument

    try {
      const first = loadNaverMaps({ clientId: 'public-client-id', language: 'ja' })
      const second = loadNaverMaps({ clientId: 'public-client-id', language: 'ja' })

      assert.strictEqual(first, second)
      assert.equal(scripts.length, 1)

      const sdkUrl = new URL(scripts[0].src)
      assert.equal(sdkUrl.origin, 'https://oapi.map.naver.com')
      assert.equal(sdkUrl.searchParams.get('ncpKeyId'), 'public-client-id')
      assert.equal(sdkUrl.searchParams.get('language'), 'ja')

      let resolved = false
      first.then(() => {
        resolved = true
      })

      fakeWindow.naver = { maps: {} }
      fakeWindow[sdkUrl.searchParams.get('callback')]()
      await Promise.resolve()

      assert.equal(resolved, false)
      const readinessTimer = timers.find(({ delay }) => delay < 100)
      assert.ok(readinessTimer)

      fakeWindow.naver.maps.Map = class {}
      readinessTimer.callback()

      assert.strictEqual(await first, fakeWindow.naver.maps)
    } finally {
      delete globalThis.window
      delete globalThis.document
    }
  })
})

describe('장소 카드 다국어 키워드', () => {
  test('한국어·영어·일본어 텍스트에서 같은 의미 키를 추출한다', () => {
    assert.deepEqual(
      extractPlaceKeywordKeys({
        title: '로맨틱 카페',
        category: '음식',
        summary: '데이트에 좋은 디저트 공간',
      }),
      ['food', 'cafe', 'date'],
    )
    assert.deepEqual(
      extractPlaceKeywordKeys({
        title: 'Romantic Cafe',
        category: 'Cuisine',
        summary: 'A dessert spot for couples',
      }),
      ['food', 'cafe', 'date'],
    )
    assert.deepEqual(
      extractPlaceKeywordKeys({
        title: 'ロマンチックなカフェ',
        category: '料理',
        summary: 'カップルのデートにおすすめ',
      }),
      ['food', 'cafe', 'date'],
    )
  })

  test('맛집·쇼핑·체험 태그를 언어별 표현에서 식별하고 최대 개수를 지킨다', () => {
    assert.deepEqual(extractPlaceKeywordKeys({ title: '동네 맛집 음식점' }), [
      'restaurant',
      'food',
    ])
    assert.deepEqual(extractPlaceKeywordKeys({ title: 'Local Restaurant' }), ['restaurant'])
    assert.deepEqual(extractPlaceKeywordKeys({ title: '人気グルメ' }), ['restaurant'])
    assert.deepEqual(
      extractPlaceKeywordKeys({
        title: '百貨店ワークショップ',
        category: 'ショッピング',
      }),
      ['shopping', 'experience'],
    )
    assert.deepEqual(extractPlaceKeywordKeys({ category: 'Experiential Tourism' }), ['experience'])
    assert.deepEqual(
      extractPlaceKeywordKeys({
        title: 'Romantic Cafe Restaurant',
        category: 'Shopping Experience Programs',
        summary: 'Food',
      }),
      ['shopping', 'experience', 'cafe'],
    )
    assert.deepEqual(extractPlaceKeywordKeys({ title: 'Parking Information' }), [])
    assert.deepEqual(extractPlaceKeywordKeys({ title: 'Park Hyatt Seoul' }), [])
    assert.deepEqual(
      extractPlaceKeywordKeys(
        { title: '카페 맛집', category: '음식', summary: '데이트 야경 명소' },
        2,
      ),
      ['food', 'cafe'],
    )
    assert.deepEqual(extractPlaceKeywordKeys(null), [])
  })
})
