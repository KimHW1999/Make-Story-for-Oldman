# 동화책 시스템 사용 가이드

## 개요

시나리오를 페이지별로 분할하여 각 페이지에 이미지와 TTS 음성을 결합한 인터랙티브 동화책 시스템입니다.

## 파일 구조

```
tts/
├── server.js                 # 백엔드 서버
├── 시나리오.txt               # 빈 줄로 구분된 시나리오
├── public/
│   ├── storybook.html        # 동화책 뷰어
│   ├── index.html            # TTS 관리 도구
│   ├── audio/                # 생성된 음성 파일
│   └── images/               # 동화 이미지 (팀원이 업로드)
```

## 사용 방법

### 1. 서버 실행

```bash
cd tts
npm install
npm start
```

서버가 실행되면: http://localhost:54112

### 2. 동화책 뷰어 접속

브라우저에서 **http://localhost:54112/storybook.html** 로 접속

### 3. TTS 음성 생성

1. 우측 하단 **"설정"** 버튼 클릭
2. 음성 선택 (한국어 지원 음성만 표시됨)
3. 스타일 선택 (선택한 음성이 지원하는 스타일만 표시)
4. 옵션 선택:
   - **"현재 페이지만 생성"**: 현재 보고 있는 페이지의 음성만 생성
   - **"모든 페이지 음성 생성"**: 전체 6페이지의 음성을 한번에 생성 (약 6초 소요)

### 4. 이미지 추가하기

팀원이 생성한 이미지를 `public/images/` 폴더에 다음과 같이 저장:

```
public/images/page1.jpg
public/images/page2.jpg
public/images/page3.jpg
public/images/page4.jpg
public/images/page5.jpg
public/images/page6.jpg
```

이미지를 추가한 후 서버 코드를 수정하여 이미지 경로를 설정하거나, 파일 업로드 기능을 구현할 수 있습니다.

### 5. 동화책 읽기

- **▶ 재생 버튼**: 현재 페이지의 음성 재생
- **■ 정지 버튼**: 음성 정지
- **◀ 이전 / 다음 ▶**: 페이지 넘기기
- **자동 재생**: 음성이 끝나면 자동으로 다음 페이지로 이동

## 시나리오 구조

`시나리오.txt` 파일은 **빈 줄**로 페이지를 구분합니다:

```
페이지 1 내용...
(여러 줄 가능)

페이지 2 내용...
(여러 줄 가능)

페이지 3 내용...
```

현재 시나리오는 총 **6페이지**로 구성되어 있습니다.

## API 엔드포인트

### 1. 페이지 목록 조회
```
GET /api/storybook/pages
```

응답:
```json
{
  "title": "꼬마 거북 톨의 조용한 용기",
  "total_pages": 6,
  "pages": [
    {
      "page_number": 1,
      "text": "페이지 내용...",
      "image_placeholder": "page1.jpg",
      "audio_url": null
    }
  ]
}
```

### 2. 페이지별 TTS 생성
```
POST /api/storybook/generate-audio
Content-Type: application/json

{
  "page_number": 1,
  "text": "페이지 내용",
  "voice_id": "음성ID",
  "language": "ko",
  "style": "neutral"
}
```

응답:
```json
{
  "success": true,
  "page_number": 1,
  "audio_url": "/audio/page1.wav",
  "audio_length": "5.2"
}
```

## 이미지 자동 로딩 (고급)

서버 코드를 수정하여 이미지를 자동으로 로딩하려면:

[server.js:271](server.js#L271) 수정:

```javascript
const pages = pageTexts.map((text, index) => {
  const pageNum = index + 1;
  const imagePath = path.join(__dirname, 'public', 'images', `page${pageNum}.jpg`);

  let image_url = null;
  if (fs.existsSync(imagePath)) {
    image_url = `/images/page${pageNum}.jpg`;
  }

  return {
    page_number: pageNum,
    text: text.trim().replace(/\n/g, ' '),
    image_url: image_url,
    audio_url: null
  };
});
```

## 특징

### ✅ 완성된 기능
- 시나리오 자동 페이지 분할 (빈 줄 기준)
- 페이지별 TTS 음성 생성
- 한국어 지원 음성만 필터링
- 음성별 지원 스타일 자동 업데이트
- 페이지 넘기기 (이전/다음)
- 음성 자동 재생 및 정지
- 음성 끝나면 자동으로 다음 페이지
- 진행바 표시
- 반응형 UI

### 🔧 추가 가능한 기능
- 이미지 파일 업로드 UI
- 페이지 편집 기능
- 동화책 저장/불러오기
- 배경 음악 추가
- 페이지 전환 애니메이션
- 모바일 최적화

## 팀 협업 워크플로우

1. **기획자**: `시나리오.txt` 작성 및 페이지 분할
2. **디자이너/AI 담당**: 각 페이지별 이미지 생성 → `public/images/` 에 저장
3. **개발자**:
   - 서버 실행
   - 음성 선택 및 TTS 생성
   - 이미지 연동
4. **테스트**: 동화책 뷰어에서 최종 확인

## 트러블슈팅

### 음성이 생성되지 않아요
- API 키가 올바른지 확인 ([api.txt](api.txt))
- 텍스트가 300자를 초과하지 않는지 확인
- 선택한 음성이 해당 스타일을 지원하는지 확인

### 이미지가 표시되지 않아요
- 파일명이 `page1.jpg`, `page2.jpg` 형식인지 확인
- `public/images/` 폴더에 파일이 있는지 확인
- 브라우저 개발자 도구에서 404 에러 확인

### 페이지가 잘못 나뉘었어요
- `시나리오.txt`에서 빈 줄을 확인
- 빈 줄이 페이지 구분자 역할을 합니다

## 라이선스

MIT
