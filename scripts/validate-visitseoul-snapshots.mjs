/* global process */
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(SCRIPT_DIR, '..')
const snapshotRoot = path.resolve(
  ROOT_DIR,
  process.argv[2] ?? path.join('public', 'data', 'visitseoul'),
)
const locales = ['ko', 'en', 'ja']

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

async function readJson(...segments) {
  const filePath = path.resolve(snapshotRoot, ...segments)
  const relative = path.relative(snapshotRoot, filePath)
  assert(
    relative !== '' && !path.isAbsolute(relative) && !relative.startsWith(`..${path.sep}`),
    '스냅샷 경로가 루트를 벗어났습니다.',
  )
  return JSON.parse(await readFile(filePath, 'utf8'))
}

function assertSnapshotMeta(value, locale, generatedAt, label) {
  assert(isRecord(value), `${label} 객체가 필요합니다.`)
  assert(value.schemaVersion === 1, `${label} schemaVersion이 올바르지 않습니다.`)
  assert(value.locale === locale, `${label} locale이 올바르지 않습니다.`)
  assert(value.generatedAt === generatedAt, `${label} generatedAt이 일치하지 않습니다.`)
}

const manifest = await readJson('manifest.json')
assert(manifest.schemaVersion === 1, 'manifest schemaVersion이 올바르지 않습니다.')
assert(Number.isFinite(Date.parse(manifest.generatedAt)), 'manifest generatedAt이 올바르지 않습니다.')
assert(isRecord(manifest.locales), 'manifest locales가 필요합니다.')

const report = {}
const expectedFiles = new Set(['manifest.json'])

for (const locale of locales) {
  const indexPath = path.join(locale, 'places', 'index.json')
  const festivalsPath = path.join(locale, 'festivals.json')
  expectedFiles.add(indexPath)
  expectedFiles.add(festivalsPath)

  const index = await readJson(locale, 'places', 'index.json')
  assertSnapshotMeta(index, locale, manifest.generatedAt, `${locale} 장소 인덱스`)
  assert(Number.isInteger(index.totalCount) && index.totalCount >= 0, `${locale} 장소 건수 오류`)
  assert(Number.isInteger(index.chunkSize) && index.chunkSize > 0, `${locale} 청크 크기 오류`)
  assert(Array.isArray(index.chunks), `${locale} 청크 목록 오류`)

  const placeIds = new Set()
  const categories = new Set()
  let localizedTitleCount = 0
  let placeCount = 0
  let firstPlaceTitle = null

  for (const chunkReference of index.chunks) {
    assert(isRecord(chunkReference), `${locale} 청크 참조 오류`)
    assert(
      typeof chunkReference.file === 'string' && /^chunk-\d{3}\.json$/u.test(chunkReference.file),
      `${locale} 청크 파일명 오류`,
    )
    expectedFiles.add(path.join(locale, 'places', chunkReference.file))
    const chunk = await readJson(locale, 'places', chunkReference.file)
    assertSnapshotMeta(chunk, locale, manifest.generatedAt, `${locale} ${chunkReference.file}`)
    assert(Array.isArray(chunk.items), `${locale} 청크 항목 오류`)
    assert(chunk.count === chunk.items.length, `${locale} 청크 자체 건수 불일치`)
    assert(chunkReference.count === chunk.items.length, `${locale} 청크 인덱스 건수 불일치`)
    assert(chunk.items.length <= index.chunkSize, `${locale} 청크 크기 초과`)

    for (const item of chunk.items) {
      assert(isRecord(item), `${locale} 장소 항목 객체 오류`)
      assert(typeof item.id === 'string' && item.id !== '', `${locale} 장소 ID 오류`)
      assert(typeof item.title === 'string' && item.title !== '', `${locale} 장소 제목 오류`)
      assert(typeof item.category === 'string' && item.category !== '', `${locale} 장소 분류 오류`)
      assert(!placeIds.has(item.id), `${locale} 장소 ID 중복: ${item.id}`)
      placeIds.add(item.id)
      categories.add(item.category)
      if (
        (locale === 'ko' && /[가-힣]/u.test(item.title)) ||
        (locale === 'en' && /[A-Za-z]/u.test(item.title) && !/[가-힣]/u.test(item.title)) ||
        (locale === 'ja' && /[\u3040-\u30ff\u3400-\u9fff]/u.test(item.title))
      ) {
        localizedTitleCount += 1
      }
      placeCount += 1
      firstPlaceTitle ??= item.title
    }
  }

  assert(placeCount === index.totalCount, `${locale} 장소 인덱스 총합 불일치`)
  assert(manifest.locales[locale]?.placesCount === placeCount, `${locale} manifest 장소 건수 불일치`)
  assert(localizedTitleCount / placeCount > 0.5, `${locale} 장소 제목의 언어 검증에 실패했습니다.`)

  const festivals = await readJson(locale, 'festivals.json')
  assertSnapshotMeta(festivals, locale, manifest.generatedAt, `${locale} 축제`)
  assert(Array.isArray(festivals.items), `${locale} 축제 항목 오류`)
  assert(festivals.totalCount === festivals.items.length, `${locale} 축제 자체 건수 불일치`)
  assert(
    manifest.locales[locale]?.festivalCount === festivals.items.length,
    `${locale} manifest 축제 건수 불일치`,
  )

  const festivalIds = new Set()
  for (const item of festivals.items) {
    assert(isRecord(item), `${locale} 축제 항목 객체 오류`)
    assert(typeof item.id === 'string' && item.id !== '', `${locale} 축제 ID 오류`)
    assert(typeof item.title === 'string' && item.title !== '', `${locale} 축제 제목 오류`)
    assert(!festivalIds.has(item.id), `${locale} 축제 ID 중복: ${item.id}`)
    festivalIds.add(item.id)
  }

  report[locale] = {
    places: placeCount,
    chunks: index.chunks.length,
    festivals: festivals.items.length,
    verifiedFestivalDates: festivals.items.filter((item) => item.dateStatus === 'verified').length,
    festivalAddresses: festivals.items.filter(
      (item) => typeof item.address === 'string' && item.address !== '',
    ).length,
    festivalCoordinates: festivals.items.filter(
      (item) => Number.isFinite(item.lat) && Number.isFinite(item.lng),
    ).length,
    localizedTitles: localizedTitleCount,
    categories: [...categories].sort(),
    firstPlaceTitle,
  }
}

const actualFiles = (await readdir(snapshotRoot, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
  .map((entry) => path.relative(snapshotRoot, path.join(entry.parentPath, entry.name)))
const unexpectedFiles = actualFiles.filter((file) => !expectedFiles.has(file))
const missingFiles = [...expectedFiles].filter((file) => !actualFiles.includes(file))
assert(unexpectedFiles.length === 0, `예상하지 않은 JSON 파일: ${unexpectedFiles.join(', ')}`)
assert(missingFiles.length === 0, `누락된 JSON 파일: ${missingFiles.join(', ')}`)

console.log(
  JSON.stringify(
    {
      generatedAt: manifest.generatedAt,
      files: actualFiles.length,
      report,
    },
    null,
    2,
  ),
)
