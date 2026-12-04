# LocalHub

서울의 장소·축제·생활 정보를 한국어, 영어, 일본어로 탐색하고 지역 이야기를 나누는 로컬 커뮤니티 웹 서비스입니다.

- 운영 사이트: [https://ssafylocalhub.netlify.app](https://ssafylocalhub.netlify.app)
- 프런트엔드: Vue 3 + Vite
- 서버 기능: Netlify Functions + Netlify Blobs
- 관광 데이터: Visit Seoul 정적 스냅샷 및 상세 API

## 주요 기능

| 화면 | 기능 |
| --- | --- |
| 홈 | 추천 장소, 인기 검색어, 카테고리별 데이터 통계, 최근 커뮤니티 게시글 |
| 지역정보 | 장소 검색·카테고리 필터·페이지네이션, 좋아요·북마크, 상세 주소·좌표·날씨·지도 |
| 축제 | 월별 축제 캘린더, 검증된 일정 구분, 좋아요·북마크, 장소 상세 정보 |
| 커뮤니티 | 게시글 CRUD, 태그·검색·필터, 공유 좋아요·조회수, 브라우저별 북마크 |
| 챗봇 | 서울 및 LocalHub 이용 질문, 최근 대화 문맥, 한국어·영어·일본어 응답 |
| 다국어 | 주요 탐색 UI와 Visit Seoul 데이터를 `ko`·`en`·`ja`로 전환하고 언어별 로딩 결과 재사용 |

장소 상세 화면은 Visit Seoul 상세 데이터를 이용해 주소와 좌표를 보강합니다. 유효한 서울권 좌표가 있으면 Open-Meteo 예보와 NAVER 지도를 함께 표시하고, PC에서는 주소 기반 NAVER 지도 검색, 모바일에서는 공식 앱 길찾기 링크를 제공합니다.

커뮤니티의 버튼과 안내 문구는 선택한 언어로 번역하지만, 사용자가 작성한 제목·본문·태그는 의미가 바뀌지 않도록 원문 그대로 표시합니다.

현재 다국어 고정 UI의 적용 범위는 홈, 지역정보, 축제, 커뮤니티 목록, 챗봇입니다. 커뮤니티 작성·상세·수정 화면은 한국어 UI를 사용합니다.

## 기술 스택

| 구분 | 기술 |
| --- | --- |
| UI | Vue 3, Vue Router 5, CSS |
| 빌드 | Vite 8 |
| 서버리스 | Netlify Functions |
| 공유 저장소 | Netlify Blobs |
| 관광 데이터 | Visit Seoul API, 빌드 전 생성한 언어별 JSON 스냅샷 |
| 지도 | NAVER Maps JavaScript API v3, NAVER Map URL Scheme |
| 날씨 | Open-Meteo Forecast API |
| 챗봇 | OpenAI Chat Completions API |
| 품질 검사 | Node test runner, ESLint, Oxlint, Prettier |

## 데이터 흐름

```mermaid
flowchart LR
  B[Browser] --> S[Visit Seoul static snapshots]
  B --> D[Netlify visitseoul function]
  D --> V[Visit Seoul detail API]
  B --> W[Open-Meteo]
  B --> N[NAVER Maps SDK]
  B --> P[Netlify posts function]
  P --> NB[Netlify Blobs]
  B --> C[Netlify chat function]
  C --> O[OpenAI API]
```

- 장소 목록은 언어별 인덱스의 첫 청크부터 즉시 보여 주고, 나머지 청크가 도착할 때마다 순차적으로 갱신합니다.
- 장소와 축제 스냅샷 요청은 언어별로 공유되며, 언어를 바꿔도 이미 시작한 로딩은 백그라운드에서 완료됩니다.
- 상세 주소·좌표·연락처는 필요할 때만 Netlify 프록시를 통해 조회합니다.
- 날씨는 좌표가 있는 장소에서 브라우저가 Open-Meteo를 직접 호출합니다. 별도 날씨 API 키는 필요하지 않습니다.
- 챗봇과 Visit Seoul 시크릿 키는 브라우저에 전달하지 않고 Netlify Function에서만 사용합니다.

## 시작하기

### 요구 사항

- Node.js `^22.18.0` 또는 `>=24.12.0`
- npm
- 전체 기능을 로컬에서 확인하려면 Netlify CLI
- 지도 표시를 위한 NAVER Cloud Platform Maps 애플리케이션

### 설치

```bash
npm ci
```

환경변수 예시를 복사합니다.

```bash
# macOS / Linux
cp .env.example .env

# Windows PowerShell
Copy-Item .env.example .env
```

실제 키는 `.env`에만 입력하고 저장소에 커밋하지 마세요.

### 환경변수

| 변수 | 사용 위치 | 필수 여부 | 설명 |
| --- | --- | --- | --- |
| `VITE_NAVER_MAP_CLIENT_ID` | 브라우저 빌드 | 지도 사용 시 필수 | NAVER Maps JavaScript API의 Client ID. 브라우저 번들에 포함되는 공개 설정값입니다. |
| `OPENAI_API_KEY` | Netlify Function | 챗봇 사용 시 필수 | OpenAI 서버 API 키. 반드시 시크릿으로 관리합니다. |
| `OPENAI_MODEL` | Netlify Function | 선택 | 챗봇 모델 식별자. 미설정 시 서버 기본값 `gpt-5-mini`를 사용합니다. |
| `VISITSEOUL_API_KEY` | Netlify Function·데이터 생성 스크립트 | 상세 조회·데이터 갱신 시 필수 | Visit Seoul API 키. 반드시 시크릿으로 관리합니다. |

`VITE_` 접두어가 붙은 값은 클라이언트 번들에 노출됩니다. 서버 시크릿에는 절대 `VITE_` 접두어를 사용하지 마세요.

NAVER Maps 콘솔의 Web 서비스 URL에는 실제 접속 주소를 등록해야 합니다. 로컬 전체 기능 실행 시 기본 주소는 보통 `http://localhost:8888`, 배포 환경에서는 Netlify 운영 도메인과 사용하는 커스텀 도메인을 등록합니다.

### 로컬 실행

정적 UI만 빠르게 확인하려면 Vite 개발 서버를 사용합니다.

```bash
npm run dev
```

기본 주소는 `http://localhost:5173`입니다. 이 모드에서는 `/.netlify/functions/*`가 제공되지 않으므로 커뮤니티 공유 저장, 챗봇, Visit Seoul 상세 보강은 동작하지 않습니다.

Netlify Function과 Blobs를 포함한 전체 기능은 Netlify CLI로 실행합니다.

```bash
npx netlify-cli dev
```

기본 주소는 보통 `http://localhost:8888`입니다. 원격 Netlify 사이트 환경을 사용해야 한다면 먼저 `netlify login`과 `netlify link`를 완료하세요.

환경변수를 변경한 뒤에는 개발 서버를 다시 시작해야 합니다. 특히 `VITE_` 변수는 빌드 시 번들에 삽입되므로 운영 값을 변경하면 다시 빌드하고 배포해야 합니다.

프로덕션 빌드 결과만 확인하려면 다음 명령을 사용합니다.

```bash
npm run build
npm run preview
```

## npm 명령어

| 명령어 | 설명 |
| --- | --- |
| `npm run dev` | Vite 개발 서버 실행 |
| `npm run build` | `dist/` 프로덕션 번들 생성 |
| `npm run preview` | 생성된 프로덕션 번들 미리보기 |
| `npm run test:unit` | 유틸·컴포저블·Netlify Function·스냅샷 단위 테스트 실행 |
| `npm run lint` | Oxlint와 ESLint 검사 및 자동 수정 |
| `npm run format` | `src/`를 Prettier로 정리 |
| `npm run data:visitseoul` | Visit Seoul API에서 `ko`·`en`·`ja` 정적 스냅샷 재생성 |
| `npm run data:visitseoul:validate` | 스냅샷 구조·건수·중복·언어별 제목 검증 |

## Visit Seoul 데이터 갱신

운영 화면의 장소 목록과 축제 캘린더는 `public/data/visitseoul/`의 정적 JSON을 사용합니다. 데이터 갱신은 API 상태와 결과를 검토할 수 있도록 배포와 분리해 수동으로 수행합니다.

```bash
# .env에 VISITSEOUL_API_KEY 설정
npm run data:visitseoul
npm run data:visitseoul:validate
npm run test:unit
npm run build
```

생성 스크립트는 다음 원칙을 따릅니다.

- 한국어·영어·일본어 목록을 각각 수집하고 250개 단위 청크로 저장합니다.
- 축제는 캘린더용 목록과 일부 상세 필드를 함께 생성합니다.
- 임시 디렉터리에서 완성·검증한 뒤 최종 디렉터리를 교체해 불완전한 결과가 노출되지 않게 합니다.
- 목록 API 결과는 `node_modules/.cache/`에 일정 시간 보관해 재시도 비용을 줄입니다.
- API 키는 생성 파일과 로그에 기록하지 않습니다.

현재 생성 시각과 언어별 장소·축제 건수는 [`public/data/visitseoul/manifest.json`](public/data/visitseoul/manifest.json)에서 확인할 수 있습니다.

`public/data/seoul/`에는 한국관광공사 TourAPI 원본 자료와 스키마·출처 문서가 별도로 보관되어 있습니다. 현재 지역정보와 축제 화면의 주 데이터 소스는 `public/data/visitseoul/`입니다.

## 라우트

| 경로 | 화면 |
| --- | --- |
| `/` | 홈 |
| `/places` | 지역정보 |
| `/festivals` | 축제 캘린더 |
| `/community` | 커뮤니티 목록 |
| `/community/new` | 게시글 작성 |
| `/community/:id` | 게시글 상세 |
| `/community/:id/edit` | 게시글 수정 |
| `/chatbot` | 챗봇 전체 화면 |

모든 화면은 Vue Router history 모드를 사용합니다. Netlify의 SPA fallback은 [`netlify.toml`](netlify.toml)에 설정되어 있어 직접 URL 접근과 새로고침도 `index.html`로 연결됩니다.

## 디렉터리 구조

```text
localhub/
├─ netlify/functions/       # chat, posts, visitseoul 서버리스 함수
├─ public/data/
│  ├─ visitseoul/           # ko/en/ja 운영 스냅샷
│  └─ seoul/                # TourAPI 원본·출처·스키마 자료
├─ scripts/                 # Visit Seoul 스냅샷 생성·검증
├─ src/
│  ├─ components/           # 공통 UI, 지도, 날씨, 챗봇
│  ├─ composables/          # 화면 상태와 데이터 로딩 흐름
│  ├─ i18n/                 # ko/en/ja UI 번역 사전
│  ├─ services/             # 정적 파일·외부 API·Function 접근 계층
│  ├─ utils/                # 정규화, 필터, 날짜, 지도 URL 유틸
│  └─ views/                # 라우트 단위 화면
└─ tests/unit/              # Node 기반 단위·Function 테스트
```

## 상태 저장과 개인정보

- 선택 언어, 인기 검색어, 장소·축제의 좋아요/북마크 상태는 브라우저 `localStorage`에 저장됩니다.
- 커뮤니티 게시글, 공유 좋아요 수, 조회수는 Netlify Blobs에 저장됩니다. 커뮤니티 북마크와 사용자가 누른 좋아요 여부는 브라우저별 로컬 상태입니다.
- 게시글 수정·삭제 비밀번호는 원문이 아닌 SHA-256 해시로 저장되고 API 응답에서 제거됩니다. 계정 인증용 비밀번호가 아니므로 다른 서비스에서 사용하는 비밀번호를 재사용하지 마세요.
- 챗봇 대화는 현재 탭의 메모리에만 유지되며 `localStorage`에 저장하지 않습니다. OpenAI 요청에는 `store: false`를 지정합니다.
- 챗봇은 LocalHub 이용과 서울 정보 안내를 위한 기능이며, 실시간 날씨·교통·지도 데이터를 직접 조회하지 않습니다. 실시간 날씨와 지도는 좌표가 있는 장소 상세 화면에서 확인합니다.

## 테스트와 품질 확인

변경사항을 올리기 전 다음 순서로 전체 검증을 권장합니다.

```bash
npm run lint
npm run test:unit
npm run data:visitseoul:validate
npm run build
```

테스트는 다음 영역을 포함합니다.

- 공개 데이터·Visit Seoul 응답 정규화
- 장소 청크의 순차 갱신, 실패 재시도, 언어별 세션 캐시
- 축제 날짜·캘린더 계산과 정적 스냅샷
- NAVER 지도 URL·좌표 검증과 SDK 로더
- 커뮤니티 CRUD·좋아요 롤백·브라우저 반응 상태
- 챗봇 요청 검증·언어·오류 은닉·대화 제한
- 한국어·영어·일본어 번역 키 구조 일치

## Netlify 배포

[`netlify.toml`](netlify.toml)에 빌드 명령(`npm run build`), 게시 디렉터리(`dist`), SPA fallback이 정의되어 있습니다.

1. Netlify 사이트를 저장소와 연결하고 실제 운영 브랜치를 선택합니다.
2. Site configuration의 Environment variables에 필요한 값을 등록합니다.
3. `OPENAI_API_KEY`와 `VISITSEOUL_API_KEY`는 secret value로 설정합니다.
4. `VITE_NAVER_MAP_CLIENT_ID`는 빌드 시 필요한 공개 설정값이며, `OPENAI_MODEL`은 선택값입니다.
5. Deploy Preview나 Branch deploy에서도 전체 기능을 시험하려면 각 deploy context에 같은 환경변수를 별도로 설정합니다.

CLI로 수동 배포할 때는 다음과 같이 실행할 수 있습니다.

```bash
npm run lint
npm run test:unit
npm run build
netlify deploy --prod --dir=dist
```

## 외부 서비스와 출처

- 관광 정보: [Visit Seoul Open API](https://api.visitseoul.net/)
- 참고용 서울 원본 데이터: [한국관광공사 TourAPI 4.0](https://www.data.go.kr/data/15101578/openapi.do)
- TourAPI 원본 자료 라이선스: [공공누리 제3유형](https://www.kogl.or.kr/info/licenseTypeView.do?licenseType=3)
- 날씨: [Open-Meteo](https://open-meteo.com/)
- 지도·길찾기: [NAVER Maps](https://www.ncloud.com/product/applicationService/maps)
- 챗봇: [OpenAI API](https://platform.openai.com/docs/)

각 외부 서비스의 데이터 이용 조건, 호출 제한, 도메인 등록 정책을 확인한 뒤 운영하세요. 한국관광공사 원본 데이터의 세부 출처와 라이선스는 [`public/data/seoul/SOURCE.md`](public/data/seoul/SOURCE.md)에 기록되어 있습니다.

## 라이선스

이 저장소에는 애플리케이션 코드에 대한 별도 `LICENSE` 파일이 없습니다. 코드 재사용·배포는 프로젝트 소유자와 협의하고, 관광 데이터·지도·날씨·AI 서비스에는 각 제공자의 이용약관과 라이선스를 적용하세요.
