<script setup>
// 홈 화면 공개데이터 통계 섹션.
// 집계는 기존 useChartData(내부적으로 chart.js) 를 재사용하고, 데이터는 상위 HomeView에서 전달받는다.
// 집계 로직을 이 컴포넌트에서 중복 구현하지 않는다.
import { computed, toRef } from 'vue'
import { useChartData } from '@/composables/useChartData.js'
import { useLocale } from '@/composables/useLocale.js'

const props = defineProps({
  places: {
    type: Array,
    default: () => [],
  },
  loading: {
    type: Boolean,
    default: false,
  },
  error: {
    type: String,
    default: null,
  },
  load: {
    type: Function,
    required: true,
  },
})

const places = toRef(props, 'places')
const { numberLocale, t } = useLocale()

// API의 최상위 카테고리(contentTypeId) 기준 집계. useChartData가 countByField를 재사용한다.
const { groupedData, total, isEmpty } = useChartData(places, {
  field: 'contentTypeId',
  datasetLabel: t('home.stats.datasetLabel'),
})

// 현재 언어의 카테고리 라벨을 실제 로드된 데이터에서 도출한다.
const categoryLabels = computed(() => {
  /** @type {Record<string, string>} */
  const map = {}
  for (const place of places.value) {
    const code = place.contentTypeId
    if (code && map[code] === undefined) {
      map[code] =
        typeof place.category === 'string' && place.category !== '' ? place.category : code
    }
  }
  return map
})

// 표시용 통계: 라벨/개수/비율. 0 나눗셈 방지, 폭 0~100 클램프, 유효 숫자 보장.
const stats = computed(() => {
  const totalCount = total.value
  return groupedData.value.map((entry) => {
    const count = Number.isFinite(entry.count) ? entry.count : 0
    const rawPercent = totalCount > 0 ? (count / totalCount) * 100 : 0
    const percent = Math.min(100, Math.max(0, rawPercent))
    return {
      key: entry.key,
      label: categoryLabels.value[entry.key] || entry.key,
      count,
      percent,
      percentText: percent.toFixed(1),
    }
  })
})
</script>

<template>
  <section class="stats-section" :aria-label="t('home.stats.label')">
    <div class="stats-head">
      <h2>{{ t('home.stats.title') }}</h2>
      <p class="desc">{{ t('home.stats.description') }}</p>
    </div>

    <!-- 로딩 -->
    <p v-if="props.loading" class="state muted" role="status">
      {{ t('home.stats.loading') }}
    </p>

    <!-- 오류 + 재시도 -->
    <div v-else-if="props.error" class="state error" role="alert">
      <p>{{ t('home.stats.loadError') }}</p>
      <button type="button" class="retry-btn" @click="props.load()">
        {{ t('home.stats.retry') }}
      </button>
    </div>

    <!-- 빈 상태 -->
    <p v-else-if="isEmpty" class="state muted">{{ t('home.stats.empty') }}</p>

    <!-- 통계 막대 -->
    <div v-else class="stats-body">
      <p class="total">
        <strong>{{ t('home.stats.total', { count: total.toLocaleString(numberLocale) }) }}</strong>
        <span class="muted small">{{ t('home.stats.availableBasis') }}</span>
      </p>
      <ul class="bar-list">
        <li v-for="item in stats" :key="item.key" class="bar-row">
          <div class="bar-label">
            <span class="name">{{ item.label }}</span>
            <span class="value">{{
              t('home.stats.count', {
                count: item.count.toLocaleString(numberLocale),
                percent: item.percentText,
              })
            }}</span>
          </div>
          <div class="bar-track" aria-hidden="true">
            <div class="bar-fill" :style="{ width: item.percent + '%' }"></div>
          </div>
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.stats-section {
  display: block;
}
.stats-head {
  margin-bottom: 12px;
}
.stats-head h2 {
  font-size: 1.15rem;
  margin: 0 0 4px;
}
.desc {
  color: #51607a;
  font-size: 0.85rem;
  margin: 0;
}
.state {
  padding: 20px 4px;
}
.muted {
  color: #8b94a3;
}
.small {
  font-size: 0.8rem;
}
.error {
  color: #8a1c13;
}
.retry-btn {
  margin-top: 10px;
  padding: 8px 16px;
  border: 1px solid #d9dde3;
  border-radius: 8px;
  background: #fff;
  color: #1f2430;
  cursor: pointer;
}
.retry-btn:hover {
  background: rgba(79, 70, 229, 0.08);
  border-color: var(--primary);
  color: var(--primary);
}
.total {
  font-size: 0.9rem;
  color: #1f2430;
  margin: 0 0 14px;
}
.total strong {
  color: var(--primary);
}
.bar-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.bar-label {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 4px;
}
.bar-label .name {
  font-size: 0.88rem;
  font-weight: 500;
  overflow-wrap: anywhere;
}
.bar-label .value {
  flex: 0 0 auto;
  font-size: 0.8rem;
  color: #51607a;
  white-space: nowrap;
}
.bar-track {
  width: 100%;
  height: 10px;
  background: rgba(79, 70, 229, 0.08);
  border-radius: 999px;
  overflow: hidden;
}
.bar-fill {
  height: 100%;
  background: var(--gradient-primary);
  border-radius: 999px;
  min-width: 2px;
  transition: width 0.3s ease;
}
/* 카테고리별로 다른 포인트 컬러를 순환시켜 시각적으로 구분한다 */
.bar-row:nth-of-type(6n + 2) .bar-fill {
  background: var(--tag-color-2);
}
.bar-row:nth-of-type(6n + 3) .bar-fill {
  background: var(--tag-color-3);
}
.bar-row:nth-of-type(6n + 4) .bar-fill {
  background: var(--tag-color-4);
}
.bar-row:nth-of-type(6n + 5) .bar-fill {
  background: var(--tag-color-5);
}
.bar-row:nth-of-type(6n + 6) .bar-fill {
  background: var(--tag-color-6);
}

@media (prefers-reduced-motion: reduce) {
  .bar-fill {
    transition: none;
  }
}
</style>
