/* global process */
import assert from 'node:assert/strict'
import { afterEach, describe, test } from 'node:test'

import handler from '../../netlify/functions/visitseoul.js'

const originalFetch = globalThis.fetch
const originalApiKey = {
  exists: Object.hasOwn(process.env, 'VISITSEOUL_API_KEY'),
  value: process.env.VISITSEOUL_API_KEY,
}

afterEach(() => {
  globalThis.fetch = originalFetch
  if (originalApiKey.exists) {
    process.env.VISITSEOUL_API_KEY = originalApiKey.value
  } else {
    delete process.env.VISITSEOUL_API_KEY
  }
})

function functionRequest(query) {
  return new Request(`http://localhost/.netlify/functions/visitseoul?${query}`)
}

function upstreamResponse(data = []) {
  return new Response(
    JSON.stringify({
      result_code: 200,
      result_message: 'OK',
      data,
      paging: { page_no: 1, page_size: 50, total_count: data.length },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  )
}

describe('Netlify Visit Seoul Function 다국어 요청', () => {
  test('영어와 일본어 쿼리를 업스트림 lang_code_id에 그대로 전달한다', async () => {
    process.env.VISITSEOUL_API_KEY = 'unit-test-visitseoul-key'

    for (const lang of ['en', 'ja']) {
      let capturedUrl = null
      let capturedOptions = null
      globalThis.fetch = async (url, options) => {
        capturedUrl = String(url)
        capturedOptions = options
        return upstreamResponse([{ cid: `${lang}-place`, lang_code_id: lang }])
      }

      const response = await handler(functionRequest(`resource=list&lang=${lang}&page=2`))
      const body = await response.json()
      const upstreamBody = JSON.parse(capturedOptions.body)

      assert.equal(response.status, 200)
      assert.equal(capturedUrl, 'https://api-call.visitseoul.net/api/v1/contents/list')
      assert.equal(capturedOptions.method, 'POST')
      assert.equal(upstreamBody.lang_code_id, lang)
      assert.equal(upstreamBody.page_no, 2)
      assert.equal(body.data[0].lang_code_id, lang)
    }
  })

  test('지원하지 않는 언어는 업스트림 호출 없이 거부한다', async () => {
    process.env.VISITSEOUL_API_KEY = 'unit-test-visitseoul-key'
    let requestCount = 0
    globalThis.fetch = async () => {
      requestCount += 1
      return upstreamResponse()
    }

    const response = await handler(functionRequest('resource=list&lang=fr&page=1'))

    assert.equal(response.status, 400)
    assert.equal(requestCount, 0)
  })

  test('카테고리 조회 GET 요청에는 body를 추가하지 않는다', async () => {
    process.env.VISITSEOUL_API_KEY = 'unit-test-visitseoul-key'
    let capturedOptions = null
    globalThis.fetch = async (_url, options) => {
      capturedOptions = options
      return upstreamResponse([])
    }

    const response = await handler(functionRequest('resource=categories'))

    assert.equal(response.status, 200)
    assert.equal(capturedOptions.method, 'GET')
    assert.equal(Object.hasOwn(capturedOptions, 'body'), false)
  })
})
