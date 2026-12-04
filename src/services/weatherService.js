/**
 * @file Open-Meteo(무료, API 키 불필요) 날씨 예보를 브라우저에서 직접 호출하는 서비스 계층.
 * 서버측 시크릿이 필요 없는 공개 API 이므로 Netlify Function 을 거치지 않는다.
 */

const WEATHER_API_URL = 'https://api.open-meteo.com/v1/forecast'
const FORECAST_DAYS = 7
const HOURLY_HOURS = 24

/**
 * 값을 유한한 숫자 또는 null 로 변환한다.
 * @param {unknown} value 원본 값
 * @returns {number|null}
 */
function toFiniteOrNull(value) {
  const num = Number(value)
  return Number.isFinite(num) ? num : null
}

/**
 * Open-Meteo 원본 응답을 앱에서 쓰기 좋은 구조로 정규화한다.
 * @param {unknown} data Open-Meteo 원본 JSON
 * @returns {import('@/types/types.js').NormalizedWeather}
 * @throws {Error} 필수 구획(current/hourly/daily)이 없을 때
 */
function normalizeWeatherResponse(data) {
  const current = data?.current
  const hourly = data?.hourly
  const daily = data?.daily

  if (!current || !hourly || !daily) {
    throw new Error('날씨 데이터 형식이 올바르지 않습니다.')
  }

  const hourlyTimes = Array.isArray(hourly.time) ? hourly.time : []
  const startIndex = Math.max(
    0,
    hourlyTimes.findIndex((time) => typeof time === 'string' && time >= current.time),
  )

  const normalizedCurrent = {
    time: typeof current.time === 'string' ? current.time : null,
    temperatureC: toFiniteOrNull(current.temperature_2m),
    apparentTemperatureC: toFiniteOrNull(current.apparent_temperature),
    humidityPercent: toFiniteOrNull(current.relative_humidity_2m),
    windSpeedKph: toFiniteOrNull(current.wind_speed_10m),
    weatherCode: toFiniteOrNull(current.weather_code),
  }

  const normalizedHourly = hourlyTimes
    .slice(startIndex, startIndex + HOURLY_HOURS)
    .map((time, offset) => {
      const i = startIndex + offset
      return {
        time,
        temperatureC: toFiniteOrNull(hourly.temperature_2m?.[i]),
        precipitationProbabilityPercent: toFiniteOrNull(hourly.precipitation_probability?.[i]),
        weatherCode: toFiniteOrNull(hourly.weather_code?.[i]),
      }
    })

  const dailyTimes = Array.isArray(daily.time) ? daily.time : []
  const normalizedDaily = dailyTimes.map((date, i) => ({
    date,
    weatherCode: toFiniteOrNull(daily.weather_code?.[i]),
    minTemperatureC: toFiniteOrNull(daily.temperature_2m_min?.[i]),
    maxTemperatureC: toFiniteOrNull(daily.temperature_2m_max?.[i]),
    precipitationProbabilityPercent: toFiniteOrNull(daily.precipitation_probability_max?.[i]),
  }))

  return { current: normalizedCurrent, hourly: normalizedHourly, daily: normalizedDaily }
}

/**
 * 좌표 기준 현재 날씨·시간별 예보·주간 예보를 불러온다.
 *
 * @param {{ lat: unknown, lng: unknown, signal?: AbortSignal }} options 조회 옵션
 * @returns {Promise<import('@/types/types.js').NormalizedWeather>} 정규화된 날씨 데이터
 * @throws {Error} 좌표가 유효하지 않음 / 요청 취소 / 네트워크·서버 오류 / 응답 형식 오류 시 (모두 한국어 메시지)
 */
export async function fetchWeatherForecast({ lat, lng, signal } = {}) {
  const latitude = Number(lat)
  const longitude = Number(lng)
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    throw new Error('날씨를 조회할 좌표가 올바르지 않습니다.')
  }

  const url = new URL(WEATHER_API_URL)
  url.searchParams.set('latitude', String(latitude))
  url.searchParams.set('longitude', String(longitude))
  url.searchParams.set(
    'current',
    'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m',
  )
  url.searchParams.set('hourly', 'temperature_2m,weather_code,precipitation_probability')
  url.searchParams.set(
    'daily',
    'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
  )
  url.searchParams.set('timezone', 'Asia/Seoul')
  url.searchParams.set('forecast_days', String(FORECAST_DAYS))

  let response
  try {
    response = await fetch(url.toString(), { signal })
  } catch (err) {
    if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
      throw new Error('날씨 요청이 취소되었습니다.', { cause: err })
    }
    throw new Error('날씨 정보를 불러오지 못했습니다.', { cause: err })
  }

  if (!response.ok) {
    throw new Error('날씨 정보를 불러오지 못했습니다.')
  }

  let data
  try {
    data = await response.json()
  } catch (err) {
    throw new Error('날씨 응답을 해석하지 못했습니다.', { cause: err })
  }

  return normalizeWeatherResponse(data)
}
