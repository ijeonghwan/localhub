/**
 * @file 공용 JSDoc 타입 정의 모음.
 * 실행 코드는 없으며, services·utils·composables 간 타입 재사용을 위해 존재한다.
 */

/**
 * 지원하는 공공데이터 소스 키.
 * dataLoader 내부의 소스 → 파일명 매핑과 정확히 일치한다.
 * @typedef {'touristAttractions'|'culturalFacilities'|'leisureSports'|'accommodations'|'shopping'|'travelCourses'|'festivals'} PublicDataSourceKey
 */

/**
 * TourAPI 원본 JSON 파일의 최상위 구조.
 * @typedef {Object} RawPublicData
 * @property {string} region 수집 지역명
 * @property {string} contentType 콘텐츠 유형 한국어명
 * @property {number} contentTypeId 콘텐츠 유형 ID
 * @property {number} total 전체 항목 수
 * @property {RawPlace[]} items 원본 POI 항목 배열
 */

/**
 * TourAPI 원본 항목(items[]) 중 이번 단계에서 사용하는 필드만 문서화한다.
 * 원본에는 더 많은 필드가 있으나, 여기서는 확정된 공통 필드만 기술한다.
 * @typedef {Object} RawPlace
 * @property {string} [contentid] 콘텐츠 고유 ID
 * @property {string} [title] 장소명
 * @property {string} [addr1] 주소 (도로명 또는 지번)
 * @property {string} [contenttypeid] 콘텐츠 유형 ID
 * @property {string} [lDongSignguCd] 법정동 시군구 코드 (자치구 라벨 변환 전 원본 코드)
 * @property {string} [firstimage] 대표 이미지 URL (빈 문자열이면 이미지 없음)
 * @property {string} [mapx] 경도 문자열 (WGS84)
 * @property {string} [mapy] 위도 문자열 (WGS84)
 */

/**
 * 앱 표준 정규화 장소 데이터. (잠정 스키마)
 * 자치구명 변환은 코드 매핑 파일 부재로 이번 단계에서 구현하지 않으며,
 * districtCode 에 원본 코드만 그대로 보존한다.
 * @typedef {Object} NormalizedPlace
 * @property {string} id 원본 contentid
 * @property {string} title 장소명
 * @property {string|null} address 원본 addr1 (빈 문자열이면 null)
 * @property {string|null} contentTypeId 원본 contenttypeid (없으면 null)
 * @property {string|null} districtCode 원본 lDongSignguCd 코드 (없거나 빈 문자열이면 null)
 * @property {string|null} image 대표 이미지 URL (빈 문자열이면 null)
 * @property {number|null} lng 경도 (유한수로 변환 실패 시 null)
 * @property {number|null} lat 위도 (유한수로 변환 실패 시 null)
 */

/**
 * 차트 집계에 사용할 수 있는 정규화 필드명. (controlled 목록)
 * 자치구·콘텐츠 유형 코드의 라벨 변환은 코드 매핑 부재로 아직 없다.
 * @typedef {'contentTypeId'|'districtCode'} SupportedGroupField
 */

/**
 * 필드별 집계 결과 한 건.
 * @typedef {Object} GroupedCount
 * @property {string} key 집계 그룹 키 (원본 코드, 라벨 변환 전)
 * @property {number} count 해당 그룹의 레코드 수
 */

/**
 * 차트 데이터셋 하나. (렌더링 라이브러리 독립적)
 * @typedef {Object} ChartDataset
 * @property {string} label 데이터셋 이름 (한국어)
 * @property {number[]} data labels 와 동일한 순서의 값 배열
 */

/**
 * 렌더링 라이브러리에 독립적인 최소 차트 데이터 계약.
 * 색상·축·범례·툴팁·플러그인 등 렌더링 설정은 포함하지 않는다.
 * @typedef {Object} ChartData
 * @property {string[]} labels 카테고리 라벨 배열
 * @property {ChartDataset[]} datasets 데이터셋 배열
 */

/**
 * 정규화 데이터의 간단한 요약 통계.
 * @typedef {Object} ChartSummary
 * @property {number} total 전체 레코드 수
 * @property {number} withImage 이미지가 있는 레코드 수
 * @property {number} withoutImage 이미지가 없는 레코드 수
 * @property {number} withCoordinates 위경도 좌표가 모두 유효한 레코드 수
 */

/**
 * 채팅 메시지 역할.
 * system 은 서버(Netlify Function)에서만 주입하며, 브라우저는 user/assistant 만 전송한다.
 * @typedef {'user'|'assistant'} ChatRole
 */

/**
 * LocalHub UI 및 챗봇 응답 언어.
 * @typedef {'ko'|'en'|'ja'} Locale
 */

/**
 * 채팅 메시지 한 건.
 * @typedef {Object} ChatMessage
 * @property {ChatRole} role 메시지 역할
 * @property {string} content 메시지 내용
 */

/**
 * 브라우저 → 서버 챗봇 요청 본문.
 * @typedef {Object} ChatRequest
 * @property {string} message 사용자 메시지
 * @property {ChatMessage[]} [history] 이전 대화 기록 (선택)
 * @property {Locale} [locale] 응답 언어 (선택, 기본값 ko)
 */

/**
 * 서버 → 브라우저 챗봇 성공 응답.
 * @typedef {Object} ChatResponse
 * @property {string} reply 챗봇 응답 문자열
 */

/**
 * 서버 → 브라우저 챗봇 오류 응답.
 * @typedef {Object} ChatErrorResponse
 * @property {string} error 선택 언어에 맞춘 안전한 오류 메시지
 */

/**
 * 축제 레코드의 날짜 검증 상태.
 * - verified: 시작·종료일이 모두 존재하고 유효
 * - unverified: 두 날짜 필드가 모두 빈 값
 * - invalid: 한쪽만 존재 / 형식 오류 / 불가능한 날짜 / 시작일이 종료일보다 늦음
 * @typedef {'verified'|'unverified'|'invalid'} FestivalDateStatus
 */

/**
 * 기준 날짜 대비 축제 진행 상태.
 * @typedef {'upcoming'|'ongoing'|'ended'|'unverified'|'invalid'} FestivalStatus
 */

/**
 * 정규화된 축제 데이터. (잠정 스키마)
 * startDate·endDate 는 dateStatus 가 verified 일 때만 정규 YYYYMMDD 문자열이며, 그 외에는 null 이다.
 * @typedef {Object} NormalizedFestival
 * @property {string} id 원본 contentid
 * @property {string} title 축제명
 * @property {string|null} address 원본 addr1 (빈 문자열이면 null)
 * @property {string|null} detailAddress 원본 addr2 상세주소 (빈 문자열이면 null)
 * @property {string|null} districtCode 원본 lDongSignguCd 코드 (없거나 빈 문자열이면 null)
 * @property {string|null} image 대표 이미지 URL (빈 문자열이면 null)
 * @property {string|null} telephone 원본 tel (빈 문자열이면 null)
 * @property {number|null} lng 경도 (유한수로 변환 실패 시 null)
 * @property {number|null} lat 위도 (유한수로 변환 실패 시 null)
 * @property {string|null} startDate 정규 YYYYMMDD 시작일 (verified 일 때만, 그 외 null)
 * @property {string|null} endDate 정규 YYYYMMDD 종료일 (verified 일 때만, 그 외 null)
 * @property {FestivalDateStatus} dateStatus 날짜 검증 상태
 */

/**
 * 축제 캘린더 요약 통계.
 * @typedef {Object} FestivalCalendarSummary
 * @property {number} total 전체 레코드 수
 * @property {number} verified 유효 날짜 레코드 수
 * @property {number} unverified 날짜 미검증 레코드 수
 * @property {number} invalid 날짜 오류 레코드 수
 * @property {number} visibleInMonth 선택한 월에 표시되는(겹치는) 유효 축제 수
 */

/**
 * 현재 날씨 한 건. (Open-Meteo current 구획 정규화 결과)
 * @typedef {Object} NormalizedWeatherCurrent
 * @property {string|null} time ISO 8601 관측 시각 (Asia/Seoul)
 * @property {number|null} temperatureC 기온(섭씨)
 * @property {number|null} apparentTemperatureC 체감 기온(섭씨)
 * @property {number|null} humidityPercent 상대 습도(%)
 * @property {number|null} windSpeedKph 풍속(km/h)
 * @property {number|null} weatherCode WMO 날씨 코드
 */

/**
 * 시간별 예보 한 건.
 * @typedef {Object} NormalizedWeatherHour
 * @property {string} time ISO 8601 시각 (Asia/Seoul)
 * @property {number|null} temperatureC 기온(섭씨)
 * @property {number|null} precipitationProbabilityPercent 강수확률(%)
 * @property {number|null} weatherCode WMO 날씨 코드
 */

/**
 * 일별(주간) 예보 한 건.
 * @typedef {Object} NormalizedWeatherDay
 * @property {string} date YYYY-MM-DD (Asia/Seoul)
 * @property {number|null} weatherCode WMO 날씨 코드
 * @property {number|null} minTemperatureC 최저 기온(섭씨)
 * @property {number|null} maxTemperatureC 최고 기온(섭씨)
 * @property {number|null} precipitationProbabilityPercent 강수확률(%)
 */

/**
 * 좌표 기준 정규화된 날씨 예보. (Open-Meteo 정규화 결과)
 * @typedef {Object} NormalizedWeather
 * @property {NormalizedWeatherCurrent} current 현재 날씨
 * @property {NormalizedWeatherHour[]} hourly 시간별 예보 (다음 최대 24시간)
 * @property {NormalizedWeatherDay[]} daily 일별 예보 (최대 7일)
 */

/**
 * 날씨 패널에서 사용자가 선택하는 표시 구간.
 * @typedef {'current'|'hourly'|'daily'} WeatherView
 */

// JSDoc 전용 파일이므로 런타임 export 는 없다. import('@/types/types.js') 형태로 타입만 참조한다.
export {}
