<script setup>
import { computed, onMounted, watch } from 'vue'

import { useLocale } from '@/composables/useLocale.js'
import { useWeather } from '@/composables/useWeather.js'
import { getWeatherConditionKey, getWeatherEmoji } from '@/utils/weather.js'

const props = defineProps({
  lat: { type: Number, required: true },
  lng: { type: Number, required: true },
})

const { t, numberLocale } = useLocale()
const { weather, loading, error, view, isEmpty, setView, load } = useWeather()

/** @type {import('@/types/types.js').WeatherView[]} */
const views = ['current', 'hourly', 'daily']

const weekdayFormatter = computed(
  () => new Intl.DateTimeFormat(numberLocale.value, { weekday: 'short' }),
)

/**
 * 시간별 예보 시각 문자열(YYYY-MM-DDTHH:mm)에서 표시용 시각만 추출한다.
 * 문자열을 그대로 잘라 쓰므로 브라우저 시간대 차이로 인한 오차가 없다.
 * @param {string} isoTime Open-Meteo 시각 문자열 (Asia/Seoul 기준)
 * @returns {string}
 */
function formatHourLabel(isoTime) {
  const hour = typeof isoTime === 'string' ? isoTime.slice(11, 16) : ''
  return hour || '--:--'
}

/**
 * 일별 예보 날짜 문자열(YYYY-MM-DD)을 "M/D (요일)" 형태로 변환한다.
 * @param {string} isoDate Open-Meteo 날짜 문자열 (Asia/Seoul 기준)
 * @returns {string}
 */
function formatDayLabel(isoDate) {
  if (typeof isoDate !== 'string' || isoDate.length < 10) return isoDate ?? ''
  const [year, month, day] = isoDate.split('-').map(Number)
  if (!year || !month || !day) return isoDate
  const localDate = new Date(year, month - 1, day)
  const weekday = weekdayFormatter.value.format(localDate)
  return `${month}/${day} (${weekday})`
}

/**
 * 기온(섭씨)을 표시용 문자열로 변환한다. 값이 없으면 빈 자리표시자를 반환한다.
 * @param {number|null} value 기온(섭씨)
 * @returns {string}
 */
function formatTemperature(value) {
  return Number.isFinite(value) ? `${Math.round(value)}°` : '--°'
}

/**
 * WMO 날씨 코드에 대응하는 이모지를 반환한다.
 * @param {number|null} code WMO 날씨 코드
 * @returns {string}
 */
function emojiFor(code) {
  return getWeatherEmoji(getWeatherConditionKey(code))
}

/**
 * WMO 날씨 코드에 대응하는 번역된 상태 라벨을 반환한다.
 * @param {number|null} code WMO 날씨 코드
 * @returns {string}
 */
function conditionLabelFor(code) {
  return t(`weather.conditions.${getWeatherConditionKey(code)}`)
}

function reload() {
  load(props.lat, props.lng)
}

onMounted(reload)

watch(
  () => [props.lat, props.lng],
  ([nextLat, nextLng], previous) => {
    if (previous && nextLat === previous[0] && nextLng === previous[1]) return
    reload()
  },
)
</script>

<template>
  <section class="weather-section" :aria-label="t('weather.heading')">
    <div class="weather-head">
      <h3>{{ t('weather.heading') }}</h3>
      <div class="view-tabs" role="tablist">
        <button
          v-for="v in views"
          :key="v"
          type="button"
          role="tab"
          :aria-selected="view === v"
          :class="['tab-btn', { active: view === v }]"
          @click="setView(v)"
        >
          {{ t(`weather.tabs.${v}`) }}
        </button>
      </div>
    </div>

    <p v-if="loading" class="state muted" role="status">{{ t('weather.loading') }}</p>

    <div v-else-if="error" class="state error" role="alert">
      <p>{{ error }}</p>
      <button type="button" class="retry-btn" @click="reload">{{ t('weather.retry') }}</button>
    </div>

    <p v-else-if="isEmpty || !weather" class="state muted">{{ t('weather.empty') }}</p>

    <div v-else class="weather-body">
      <div v-if="view === 'current'" class="current-view">
        <span class="current-emoji" aria-hidden="true">{{
          emojiFor(weather.current.weatherCode)
        }}</span>
        <div class="current-main">
          <p class="current-temp">{{ formatTemperature(weather.current.temperatureC) }}</p>
          <p class="current-condition">{{ conditionLabelFor(weather.current.weatherCode) }}</p>
        </div>
        <ul class="current-meta">
          <li>
            {{
              t('weather.feelsLike', {
                value: Math.round(weather.current.apparentTemperatureC ?? 0),
              })
            }}
          </li>
          <li>{{ t('weather.humidity', { value: weather.current.humidityPercent ?? '--' }) }}</li>
          <li>{{ t('weather.wind', { value: weather.current.windSpeedKph ?? '--' }) }}</li>
        </ul>
      </div>

      <ul v-else-if="view === 'hourly'" class="hourly-list">
        <li v-for="hour in weather.hourly" :key="hour.time" class="hourly-item">
          <span class="hourly-time">{{ formatHourLabel(hour.time) }}</span>
          <span class="hourly-emoji" aria-hidden="true">{{ emojiFor(hour.weatherCode) }}</span>
          <span class="hourly-temp">{{ formatTemperature(hour.temperatureC) }}</span>
          <span class="hourly-precip">
            {{ t('weather.precipitation', { value: hour.precipitationProbabilityPercent ?? 0 }) }}
          </span>
        </li>
      </ul>

      <ul v-else class="daily-list">
        <li v-for="day in weather.daily" :key="day.date" class="daily-item">
          <span class="daily-date">{{ formatDayLabel(day.date) }}</span>
          <span class="daily-emoji" aria-hidden="true">{{ emojiFor(day.weatherCode) }}</span>
          <span class="daily-condition">{{ conditionLabelFor(day.weatherCode) }}</span>
          <span class="daily-range">
            {{ formatTemperature(day.minTemperatureC) }} /
            {{ formatTemperature(day.maxTemperatureC) }}
          </span>
          <span class="daily-precip">
            {{ t('weather.precipitation', { value: day.precipitationProbabilityPercent ?? 0 }) }}
          </span>
        </li>
      </ul>
    </div>

    <p class="weather-notice">{{ t('weather.notice') }}</p>
  </section>
</template>

<style scoped>
.weather-section {
  padding: 0 20px 24px;
}
.weather-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 12px;
}
.weather-head h3 {
  margin: 0;
  color: #1f2430;
  font-size: 1rem;
}
.view-tabs {
  display: flex;
  gap: 6px;
}
.tab-btn {
  min-height: 34px;
  padding: 0 12px;
  border: 1px solid #cbd3df;
  border-radius: 999px;
  background: #fff;
  color: #51607a;
  font: inherit;
  font-size: 0.82rem;
  cursor: pointer;
}
.tab-btn.active {
  border-color: transparent;
  background: var(--gradient-primary);
  color: #fff;
  font-weight: 700;
  box-shadow: var(--shadow-button);
}
.tab-btn:focus-visible {
  outline: 3px solid rgba(79, 70, 229, 0.3);
  outline-offset: 2px;
}
.state {
  padding: 16px 0;
}
.muted {
  color: #8b94a3;
  font-size: 0.9rem;
}
.error {
  color: #8a1c13;
  font-size: 0.9rem;
}
.retry-btn {
  margin-top: 8px;
  min-height: 38px;
  padding: 0 16px;
  border: 1px solid #d9dde3;
  border-radius: 8px;
  background: #fff;
  color: #1f2430;
  cursor: pointer;
}
.retry-btn:hover {
  background: rgba(79, 70, 229, 0.08);
}
.current-view {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  padding: 8px 0;
}
.current-emoji {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 64px;
  height: 64px;
  border-radius: 50%;
  background: var(--gradient-accent);
  font-size: 2rem;
  line-height: 1;
  box-shadow: var(--shadow-sm);
}
.current-temp {
  margin: 0;
  font-size: 1.6rem;
  font-weight: 700;
  color: #1f2430;
}
.current-condition {
  margin: 2px 0 0;
  color: #51607a;
  font-size: 0.85rem;
}
.current-meta {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  color: #51607a;
  font-size: 0.82rem;
}
.hourly-list {
  list-style: none;
  margin: 0;
  padding: 4px 0;
  display: flex;
  gap: 14px;
  overflow-x: auto;
}
.hourly-item {
  flex: 0 0 auto;
  min-width: 64px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  text-align: center;
}
.hourly-time {
  font-size: 0.78rem;
  color: #51607a;
}
.hourly-emoji {
  font-size: 1.3rem;
}
.hourly-temp {
  font-size: 0.88rem;
  font-weight: 700;
  color: #1f2430;
}
.hourly-precip {
  font-size: 0.72rem;
  color: var(--primary);
}
.daily-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.daily-item {
  display: grid;
  grid-template-columns: 72px 28px 1fr auto;
  align-items: center;
  gap: 10px;
  padding: 8px 0;
  border-bottom: 1px solid #eceef1;
  font-size: 0.85rem;
}
.daily-date {
  color: #1f2430;
  font-weight: 600;
}
.daily-emoji {
  font-size: 1.2rem;
  text-align: center;
}
.daily-condition {
  color: #51607a;
}
.daily-range {
  color: #1f2430;
  font-weight: 600;
  white-space: nowrap;
}
.daily-precip {
  grid-column: 3 / span 2;
  color: var(--primary);
  font-size: 0.78rem;
}
.weather-notice {
  margin: 12px 0 0;
  color: #6b7280;
  font-size: 0.78rem;
  line-height: 1.5;
}
@media (max-width: 560px) {
  .daily-item {
    grid-template-columns: 64px 24px 1fr;
  }
  .daily-precip {
    grid-column: 1 / -1;
  }
}
</style>
