/**
 * @file Open-Meteo WMO 날씨 코드를 표시용 상태 키·이모지로 변환하는 순수 함수 모음.
 */

/**
 * WMO 날씨 코드 → 표시용 상태 키 매핑. (Open-Meteo weather_code 기준)
 * @type {Readonly<Record<number, string>>}
 */
const CONDITION_BY_CODE = Object.freeze({
  0: 'clear',
  1: 'partlyCloudy',
  2: 'partlyCloudy',
  3: 'cloudy',
  45: 'fog',
  48: 'fog',
  51: 'drizzle',
  53: 'drizzle',
  55: 'drizzle',
  56: 'drizzle',
  57: 'drizzle',
  61: 'rain',
  63: 'rain',
  65: 'rain',
  66: 'rain',
  67: 'rain',
  71: 'snow',
  73: 'snow',
  75: 'snow',
  77: 'snow',
  80: 'showers',
  81: 'showers',
  82: 'showers',
  85: 'snow',
  86: 'snow',
  95: 'thunderstorm',
  96: 'thunderstorm',
  99: 'thunderstorm',
})

const EMOJI_BY_CONDITION = Object.freeze({
  clear: '☀️',
  partlyCloudy: '⛅',
  cloudy: '☁️',
  fog: '🌫️',
  drizzle: '🌦️',
  rain: '🌧️',
  showers: '🌧️',
  snow: '🌨️',
  thunderstorm: '⛈️',
  unknown: '🌡️',
})

/**
 * WMO 날씨 코드를 표시용 상태 키로 변환한다. 매핑에 없는 코드는 'unknown'을 반환한다.
 * @param {unknown} code Open-Meteo weather_code
 * @returns {string} 상태 키 (i18n weather.conditions.<key>)
 */
export function getWeatherConditionKey(code) {
  return CONDITION_BY_CODE[code] ?? 'unknown'
}

/**
 * 상태 키에 대응하는 표시용 이모지를 반환한다.
 * @param {string} conditionKey getWeatherConditionKey 가 반환한 키
 * @returns {string} 이모지 문자
 */
export function getWeatherEmoji(conditionKey) {
  return EMOJI_BY_CONDITION[conditionKey] ?? EMOJI_BY_CONDITION.unknown
}
