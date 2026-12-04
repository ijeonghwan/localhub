/**
 * @file 다수의 비동기 작업을 배치 단위로 나눠 순차 실행하는 순수 유틸.
 * Visit Seoul API처럼 대량 동시 요청에서 불안정한 업스트림의 부하를 분산시키는 데 쓴다.
 */

/**
 * 입력 목록을 지정한 배치 크기로 나눠, 배치 안에서는 병렬로, 배치 사이에는 순차로 실행한다.
 * @template T, R
 * @param {T[]} items 처리할 입력 목록
 * @param {(item: T) => Promise<R>} task 항목 하나를 처리하는 함수
 * @param {number} batchSize 한 번에 동시 실행할 최대 개수
 * @returns {Promise<PromiseSettledResult<R>[]>} items 와 같은 순서의 결과 목록
 */
export async function runInBatches(items, task, batchSize) {
  const results = []
  for (let start = 0; start < items.length; start += batchSize) {
    const batch = items.slice(start, start + batchSize)
    const settled = await Promise.allSettled(batch.map(task))
    results.push(...settled)
  }
  return results
}

/**
 * 배치 실행 후 실패한 항목만 모아 다시 시도하는 과정을 반복한다.
 * (Visit Seoul API처럼 개별 요청 실패율이 높은 업스트림에서, 매 라운드마다
 * 실패 목록이 줄어드는 경향을 이용해 최종 성공률을 끌어올린다)
 *
 * @template T, R
 * @param {T[]} items 처리할 입력 목록
 * @param {(item: T) => Promise<R>} task 항목 하나를 처리하는 함수
 * @param {{ batchSize: number, maxSweeps: number }} options 배치 크기와 최대 재시도 라운드 수
 * @returns {Promise<{ succeeded: Map<T, R>, failed: T[] }>} 성공 결과(입력값 → 결과)와 끝까지 실패한 입력값 목록
 */
export async function runWithRetrySweeps(items, task, { batchSize, maxSweeps }) {
  const succeeded = new Map()
  let remaining = items

  for (let sweep = 1; sweep <= maxSweeps && remaining.length > 0; sweep += 1) {
    const settled = await runInBatches(remaining, task, batchSize)
    const stillFailed = []
    settled.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        succeeded.set(remaining[index], result.value)
      } else {
        stillFailed.push(remaining[index])
      }
    })
    remaining = stillFailed
  }

  return { succeeded, failed: remaining }
}
