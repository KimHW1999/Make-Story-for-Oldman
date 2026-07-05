# JavaScript 파일 구조 및 역할

Save with Fairytale 프로젝트의 모든 JavaScript 파일 설명입니다.

---

## 📋 설정 & 구성 파일

### `config.js`
**역할**: 프로젝트 전체의 설정 상수 정의
- API 기본 URL 설정 (백엔드, TTS 서버)
- 이미지 생성 설정 (DALL-E 크기, 품질, 스타일)
- 타이밍 설정 (딜레이, 초기화 시간)
- TTS 설정 (속도, 음성, 기본값)
- UI 메시지 및 텍스트
- 에러 메시지 정의

### `app-config.js`
**역할**: 앱 실행 시 환경별 설정
- TTS API 기본 URL 설정 (`/api/tts`)
- window 객체에 CONFIG 병합

---

## 🎨 레이아웃 & UI 기본 기능

### `main.js`
**역할**: 전체 레이아웃 및 상호작용 관리
- jQuery 기반의 반응형 레이아웃
- 반응형 브레이크포인트 설정
- 패럴렉스 스크롤링 효과
- 네비게이션 패널 토글
- 모바일 메뉴 처리

### `util.js`
**역할**: 일반적인 유틸리티 함수 모음
- 네비게이션 목록 생성 (`navList`)
- 링크 들여쓰기 처리
- 공통 함수 및 헬퍼 메서드

### `browser.min.js`
**역할**: 브라우저 호환성 감지
- 최신 브라우저와 구형 브라우저 간 호환성 처리
- 기능 지원 여부 확인

---

## 📱 jQuery 라이브러리

### `jquery.min.js`
**역할**: jQuery 라이브러리 (축소 버전)
- DOM 조작, 이벤트 처리

### `jquery.scrollex.min.js`
**역할**: 스크롤 트리거 플러그인
- 스크롤 위치 기반 이벤트 감지

### `jquery.scrolly.min.js`
**역할**: 부드러운 스크롤 플러그인
- 앵커 클릭 시 부드럽게 스크롤

### `breakpoints.min.js`
**역할**: 반응형 브레이크포인트 처리
- 화면 크기 감지 및 레이아웃 변경

---

## 👶 아이 정보 관리

### `child-select.js`
**역할**: 드롭다운에서 등록된 아이 선택
- 데이터베이스에서 아이 목록 불러오기
- 드롭다운 옵션 생성
- 아이 선택 시 폼 자동 채우기 (이름, 나이, 학대 유형 등)

### `child-lookup.js`
**역할**: 아이 ID로 개별 정보 검색
- ID 입력 시 데이터베이스 조회
- 검색된 정보로 폼 자동 채우기
- 성공/오류 메시지 표시

---

## 📖 동화 생성 & 표시

### `storybook-optimized.js` ⭐ (메인)
**역할**: 최적화된 동화 생성 엔진
- 폼에서 사용자 입력 수집
- 백엔드 API를 통해 동화 생성 요청
- 각 장면의 삽화 생성 (DALL-E 3)
- 진행률 표시 (프로그레스 바)
- 생성된 동화를 `localStorage`에 저장
- 성공 시 `generic.html`로 리다이렉트

### `storybook.js` (구 버전)
**역할**: 기본 동화 생성 폼 핸들러
- 폼 제출 처리
- 백엔드 API 호출
- 이전 버전 (storybook-optimized.js로 대체됨)

### `display-storybook.js`
**역할**: 생성된 동화 표시 (generic.html)
- `localStorage`에서 동화 데이터 로드
- 각 페이지를 HTML 요소로 변환하여 표시
- 제목, 부제목, 페이지 콘텐츠 렌더링
- 페이지 네비게이션과 연동

---

## 🗂️ 동화 페이지 네비게이션

### `storybook-navigation.js`
**역할**: 동화 페이지 이동 관리
- 페이지 인덱스 추적
- 키보드 네비게이션 (화살표 키)
- 마우스 클릭 네비게이션
- 페이지 표시기 생성 (페이지 번호)
- 현재 페이지 강조

### `story-tabs.js`
**역할**: 입력 폼 탭 전환
- "정보 입력" / "내 이야기 하기" 탭 전환
- 탭 버튼 상태 관리
- 패널 슬라이드 애니메이션
- 접근성 속성(aria) 관리

---

## 🎧 음성 읽기 (TTS)

### `tts-reader.js`
**역할**: 웹 API 기반 음성 합성 (Web Speech API)
- 브라우저 기본 음성 합성 사용
- 한국어 음성 자동 선택
- 재생, 일시정지, 정지 제어
- 속도, 음높이, 볼륨 조절
- 페이지별 자동 다음 페이지 이동 (선택)

### `supertone-tts.js`
**역할**: Supertone API 기반 고급 음성 합성
- Supertone 클라우드 API 연결
- 한국어 음성 목록 불러오기
- 각 페이지 음성 생성 및 저장
- 음성 파일 캐싱
- 재생/일시정지/정지 제어
- 자동 다음 페이지 이동 옵션

---

## 📊 파일 종속성 다이어그램

```
index.html
├── config.js (설정)
├── app-config.js (앱 설정)
├── main.js (레이아웃)
├── storybook-optimized.js (동화 생성) ⭐
├── child-select.js (아이 선택)
├── child-lookup.js (아이 검색)
├── story-tabs.js (탭 전환)
└── [jQuery & 유틸] 

generic.html
├── config.js
├── display-storybook.js (동화 표시)
├── storybook-navigation.js (페이지 네비게이션)
├── tts-reader.js (음성 읽기)
├── supertone-tts.js (고급 TTS)
└── [jQuery & 유틸]

elements.html (정보 페이지)
└── [기본 유틸 & 스타일]
```

---

## 🔄 동작 흐름

### 1️⃣ 동화 생성 프로세스
```
index.html (폼 입력)
    ↓
storybook-optimized.js (폼 처리)
    ↓
백엔드 /api/generate-story (동화 생성)
    ↓
백엔드 /api/generate-images (삽화 생성)
    ↓
localStorage에 저장
    ↓
generic.html로 리다이렉트
```

### 2️⃣ 동화 읽기 프로세스
```
generic.html 로드
    ↓
display-storybook.js (동화 표시)
    ↓
storybook-navigation.js (페이지 네비게이션)
    ↓
tts-reader.js 또는 supertone-tts.js (음성 읽기)
    ↓
사용자 상호작용 (다음/이전, 재생/정지)
```

---

## 💡 주요 개념

- **localStorage**: 생성된 동화는 브라우저 저장소에 임시 저장
- **API 프록시**: 백엔드 서버가 OpenAI, DALL-E, Supertone API 호출
- **TTS 옵션**: Web Speech API (기본), Supertone API (고급)
- **반응형 디자인**: breakpoints.js로 다양한 화면 크기 대응

---

## 📝 요약 테이블

| 파일명 | 크기 | 용도 | 주요 기능 |
|--------|------|------|---------|
| config.js | 설정 | 상수 정의 | API URL, 타이밍, 메시지 |
| app-config.js | 설정 | 환경 설정 | TTS URL 초기화 |
| main.js | 레이아웃 | UI 기본 | 반응형, 스크롤, 네비 |
| util.js | 유틸 | 헬퍼 | DOM 조작 함수 |
| storybook-optimized.js | ⭐ 핵심 | 동화 생성 | 폼 처리, API 호출 |
| display-storybook.js | 표시 | 동화 렌더링 | 페이지 표시 |
| storybook-navigation.js | 네비 | 페이지 이동 | 키보드/마우스 네비 |
| child-select.js | 데이터 | 아이 선택 | 드롭다운 채우기 |
| child-lookup.js | 데이터 | 아이 검색 | ID 검색 |
| story-tabs.js | UI | 탭 전환 | 패널 슬라이드 |
| tts-reader.js | TTS | 음성 읽기 | Web Speech API |
| supertone-tts.js | TTS | 고급 음성 | Supertone API |
| jQuery* | 라이브러리 | 기본 기능 | DOM, 이벤트, 스크롤 |
