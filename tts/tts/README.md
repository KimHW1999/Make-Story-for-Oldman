# 수퍼톤 TTS 변환기

수퍼톤 API를 사용하여 텍스트를 음성으로 변환하는 프로젝트입니다.

## 기능

- 텍스트를 자연스러운 음성으로 변환
- 다양한 음성, 언어, 스타일 선택 가능
- 시나리오 파일 일괄 변환
- 웹 인터페이스 제공

## 파일 구조

```
tts/
├── server.js              # Express 서버
├── tts_converter.py       # Python 변환 스크립트
├── package.json           # Node.js 의존성
├── api.txt               # API 키
├── 시나리오.txt           # 변환할 시나리오
├── public/
│   └── index.html        # 웹 인터페이스
└── output/               # 생성된 음성 파일 저장 디렉토리
```

## 설치 및 실행

### Node.js 웹 서버

1. 의존성 설치:
```bash
cd tts
npm install
```

2. 서버 실행:
```bash
npm start
```

3. 브라우저에서 접속:
```
http://localhost:3000
```

### Python 스크립트

1. 필요한 패키지 설치:
```bash
pip install requests
```

2. 스크립트 실행:
```bash
python tts_converter.py
```

## 사용 방법

### 웹 인터페이스 사용

1. 브라우저에서 `http://localhost:3000` 접속
2. **텍스트 입력** 탭:
   - 음성 선택
   - 텍스트 입력
   - 언어 및 스타일 선택
   - "음성으로 변환" 버튼 클릭
3. **시나리오 파일** 탭:
   - 음성 선택
   - "시나리오 변환" 버튼 클릭
   - 서버의 `시나리오.txt` 파일이 자동으로 변환됨

### Python 스크립트 사용

```python
from tts_converter import text_to_speech, convert_scenario_file, get_available_voices

# 음성 목록 조회
voices = get_available_voices()

# 텍스트를 음성으로 변환
text_to_speech(
    text="안녕하세요",
    voice_id="your_voice_id",
    language="ko",
    style="neutral",
    output_file="output.wav"
)

# 시나리오 파일 변환
convert_scenario_file(
    input_file="시나리오.txt",
    voice_id="your_voice_id",
    output_dir="output"
)
```

## API 엔드포인트

### GET /api/voices
음성 목록 조회

**쿼리 파라미터:**
- `page_size` (optional): 페이지당 항목 수 (기본값: 20)
- `next_page_token` (optional): 다음 페이지 토큰

**응답:**
```json
{
  "voices": [
    {
      "voice_id": "...",
      "name": "...",
      "gender": "female",
      "age": "young-adult",
      "language": "ko",
      "styles": ["neutral", "happy"]
    }
  ]
}
```

### POST /api/text-to-speech
텍스트를 음성으로 변환

**요청 본문:**
```json
{
  "text": "변환할 텍스트",
  "voice_id": "음성 ID",
  "language": "ko",
  "style": "neutral",
  "model": "sona_speech_1"
}
```

**응답:**
- Content-Type: `audio/wav`
- 음성 파일 스트림

### POST /api/convert-scenario
시나리오 파일 변환

**요청 본문:**
```json
{
  "voice_id": "음성 ID",
  "language": "ko",
  "style": "neutral",
  "model": "sona_speech_1"
}
```

**응답:**
- Content-Type: `audio/wav`
- 음성 파일 스트림

## 지원 언어

- `ko`: 한국어
- `en`: 영어
- `ja`: 일본어

## 지원 스타일

- `neutral`: 중립적
- `happy`: 행복한
- `sad`: 슬픈
- `angry`: 화난

## 환경 변수

환경 변수로 설정할 수 있는 항목:

- `PORT`: 서버 포트 (기본값: 3000)

## 주의사항

- API 키는 `api.txt` 파일에 저장되어 있습니다
- 생성된 음성 파일은 WAV 형식입니다
- 대용량 텍스트 변환 시 시간이 소요될 수 있습니다

## 문제 해결

### 포트 충돌
```bash
# 다른 포트로 실행
PORT=3001 npm start
```

### CORS 에러
- 서버에서 CORS가 활성화되어 있어야 합니다 (이미 설정됨)

### API 키 오류
- `api.txt` 파일에 올바른 API 키가 있는지 확인

## 라이선스

MIT
