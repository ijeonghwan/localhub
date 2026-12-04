/**
 * @file 장소 제목·카테고리·요약에서 언어 독립적인 카드 키워드 키를 추출한다.
 * 표시 문구는 i18n에서 번역해 데이터 언어와 UI 언어를 분리한다.
 */

const KEYWORD_RULES = Object.freeze([
  {
    key: 'cafe',
    terms: [
      '카페',
      '커피',
      '디저트',
      '베이커리',
      'cafe',
      'café',
      'coffee',
      'dessert',
      'bakery',
      'カフェ',
      'コーヒー',
      '喫茶',
      'スイーツ',
      'デザート',
    ],
  },
  {
    key: 'restaurant',
    terms: [
      '맛집',
      '식당',
      '음식점',
      '레스토랑',
      'restaurant',
      'restaurants',
      'eatery',
      'dining',
      'レストラン',
      '飲食店',
      'グルメ',
    ],
  },
  {
    key: 'food',
    terms: [
      '음식',
      '요리',
      '한식',
      '양식',
      '일식',
      '중식',
      'food',
      'cuisine',
      'dish',
      '料理',
      '韓国料理',
      '日本料理',
      '中華料理',
    ],
  },
  {
    key: 'date',
    terms: [
      '데이트',
      '로맨틱',
      '연인',
      'date spot',
      'romantic',
      'couple',
      'デート',
      'ロマンチック',
      'カップル',
    ],
  },
  {
    key: 'nightView',
    terms: [
      '야경',
      '전망대',
      '전망',
      'night view',
      'night views',
      'observatory',
      'skyline',
      '夜景',
      '展望台',
      '展望',
    ],
  },
  {
    key: 'walk',
    terms: [
      '산책',
      '산책로',
      '공원',
      '둘레길',
      'walking',
      'trail',
      'promenade',
      'public park',
      'urban park',
      'city park',
      'parks',
      '散歩',
      '遊歩道',
      '公園',
    ],
  },
  {
    key: 'relaxation',
    terms: [
      '힐링',
      '휴식',
      '자연',
      '숲',
      'relaxation',
      'nature',
      'forest',
      '癒し',
      '癒やし',
      'リラックス',
      '自然',
      '森林',
      'の森',
    ],
  },
  {
    key: 'exhibition',
    terms: [
      '전시',
      '미술',
      '갤러리',
      '뮤지엄',
      '박물관',
      'exhibition',
      'exhibitions',
      'gallery',
      'museum',
      'museums',
      'art center',
      '展示',
      '美術',
      'ギャラリー',
      'ミュージアム',
      '博物館',
    ],
  },
  {
    key: 'traditionalMarket',
    terms: ['전통시장', 'traditional market', 'traditional markets', '伝統市場'],
  },
  {
    key: 'shopping',
    terms: [
      '쇼핑',
      '전문매장',
      '백화점',
      'shopping',
      'specialty shop',
      'specialty shops',
      'department store',
      'department stores',
      'ショッピング',
      '専門商店',
      '百貨店',
    ],
  },
  {
    key: 'experience',
    terms: [
      '체험관광',
      '체험',
      '워크숍',
      'experience program',
      'experience programs',
      'experience',
      'experiential tourism',
      'experiential',
      'workshop',
      'activity',
      'activities',
      '体験観光',
      '体験',
      'ワークショップ',
    ],
  },
])
const LATIN_TERM_PATTERNS = new Map()

function normalizeText(value) {
  return typeof value === 'string' ? value.normalize('NFKC').toLowerCase() : ''
}

function matchesTerm(text, term) {
  const normalizedTerm = normalizeText(term)
  if (/[a-z]/.test(normalizedTerm)) {
    if (!LATIN_TERM_PATTERNS.has(normalizedTerm)) {
      const escaped = normalizedTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      LATIN_TERM_PATTERNS.set(
        normalizedTerm,
        new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, 'u'),
      )
    }
    return LATIN_TERM_PATTERNS.get(normalizedTerm).test(text)
  }
  return text.includes(normalizedTerm)
}

/**
 * 다국어 장소 텍스트에서 최대 limit개의 의미 키를 추출한다.
 *
 * @param {{ title?: unknown, category?: unknown, summary?: unknown, address?: unknown }} place
 * @param {number} [limit]
 * @returns {string[]}
 */
export function extractPlaceKeywordKeys(place, limit = 3) {
  if (place === null || typeof place !== 'object') return []
  const safeLimit = Number.isInteger(limit) && limit > 0 ? limit : 3
  const category = normalizeText(place.category)
  const haystack = [place.title, place.category, place.summary, place.address]
    .map(normalizeText)
    .filter(Boolean)
    .join(' ')
  if (haystack === '') return []

  const keys = []
  const seen = new Set()
  // 먼저 카테고리에서 의미를 뽑아 쇼핑·체험 같은 핵심 분류가 일반 문구에 밀리지 않게 한다.
  for (const source of [category, haystack]) {
    for (const rule of KEYWORD_RULES) {
      if (!seen.has(rule.key) && rule.terms.some((term) => matchesTerm(source, term))) {
        seen.add(rule.key)
        keys.push(rule.key)
        if (keys.length >= safeLimit) return keys
      }
    }
  }
  return keys
}
