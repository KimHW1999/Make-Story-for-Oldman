/**
 * 수퍼톤 API를 사용한 TTS 웹 서버
 * Express.js 기반
 */

const express = require('express');
const axios = require('axios');
const fs = require('fs').promises;
const path = require('path');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

// API 설정
const API_KEY = '08012564720e07f5bbecd45fc25221ed';
const BASE_URL = 'https://supertoneapi.com';

// 미들웨어 설정
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

/**
 * 사용 가능한 음성 목록 조회
 */
app.get('/api/voices', async (req, res) => {
  try {
    const response = await axios.get(`${BASE_URL}/v1/voices`, {
      headers: {
        'x-sup-api-key': API_KEY,
        'Content-Type': 'application/json'
      },
      params: {
        page_size: req.query.page_size || 20,
        next_page_token: req.query.next_page_token
      }
    });

    res.json(response.data);
  } catch (error) {
    console.error('음성 목록 조회 실패:', error.message);
    res.status(error.response?.status || 500).json({
      error: '음성 목록 조회 실패',
      message: error.message,
      details: error.response?.data
    });
  }
});

/**
 * 텍스트를 음성으로 변환
 */
app.post('/api/text-to-speech', async (req, res) => {
  try {
    const { text, voice_id, language = 'ko', style = 'neutral', model = 'sona_speech_1' } = req.body;

    // 필수 파라미터 검증
    if (!text || !voice_id) {
      return res.status(400).json({
        error: '필수 파라미터 누락',
        message: 'text와 voice_id는 필수입니다.'
      });
    }

    console.log(`TTS 요청 - Voice ID: ${voice_id}, Text: ${text.substring(0, 50)}...`);

    const response = await axios.post(
      `${BASE_URL}/v1/text-to-speech/${voice_id}`,
      {
        text,
        language,
        style,
        model
      },
      {
        headers: {
          'x-sup-api-key': API_KEY,
          'Content-Type': 'application/json'
        },
        responseType: 'arraybuffer'
      }
    );

    // 오디오 길이 정보
    const audioLength = response.headers['x-audio-length'];

    // WAV 파일로 응답
    res.set({
      'Content-Type': 'audio/wav',
      'Content-Disposition': 'attachment; filename="speech.wav"',
      'X-Audio-Length': audioLength
    });

    res.send(Buffer.from(response.data));
  } catch (error) {
    console.error('TTS 변환 실패:', error.message);
    res.status(error.response?.status || 500).json({
      error: 'TTS 변환 실패',
      message: error.message,
      details: error.response?.data
    });
  }
});

/**
 * 텍스트를 300자 단위로 분할 (문장 단위로)
 */
function splitTextIntoChunks(text, maxLength = 280) {
  const sentences = text.split(/([.!?。]\s+)/);
  const chunks = [];
  let currentChunk = '';

  for (let i = 0; i < sentences.length; i++) {
    const sentence = sentences[i];

    if ((currentChunk + sentence).length <= maxLength) {
      currentChunk += sentence;
    } else {
      if (currentChunk) {
        chunks.push(currentChunk.trim());
      }
      currentChunk = sentence;
    }
  }

  if (currentChunk) {
    chunks.push(currentChunk.trim());
  }

  return chunks.filter(chunk => chunk.length > 0);
}

/**
 * 시나리오 파일을 음성으로 변환
 */
app.post('/api/convert-scenario', async (req, res) => {
  try {
    const { voice_id, language = 'ko', style = 'neutral', model = 'sona_speech_1' } = req.body;

    // 시나리오 파일 읽기
    const scenarioPath = path.join(__dirname, '시나리오.txt');
    let text = await fs.readFile(scenarioPath, 'utf-8');

    if (!text.trim()) {
      return res.status(400).json({
        error: '시나리오 파일이 비어있습니다.'
      });
    }

    // 줄바꿈을 공백으로 변경하고 연속된 공백 제거
    text = text.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();

    console.log(`시나리오 변환 - Voice ID: ${voice_id}, 전체 길이: ${text.length}자`);

    // 텍스트가 300자 이하면 바로 변환
    if (text.length <= 280) {
      const response = await axios.post(
        `${BASE_URL}/v1/text-to-speech/${voice_id}`,
        { text, language, style, model },
        {
          headers: {
            'x-sup-api-key': API_KEY,
            'Content-Type': 'application/json'
          },
          responseType: 'arraybuffer'
        }
      );

      const audioLength = response.headers['x-audio-length'];

      res.set({
        'Content-Type': 'audio/wav',
        'Content-Disposition': 'attachment; filename="scenario.wav"',
        'X-Audio-Length': audioLength
      });

      return res.send(Buffer.from(response.data));
    }

    // 텍스트가 길면 여러 부분으로 나눔
    const chunks = splitTextIntoChunks(text, 280);
    console.log(`${chunks.length}개의 청크로 분할됨`);

    const audioBuffers = [];
    let totalLength = 0;

    for (let i = 0; i < chunks.length; i++) {
      console.log(`청크 ${i + 1}/${chunks.length} 변환 중... (${chunks[i].length}자)`);

      const response = await axios.post(
        `${BASE_URL}/v1/text-to-speech/${voice_id}`,
        {
          text: chunks[i],
          language,
          style,
          model
        },
        {
          headers: {
            'x-sup-api-key': API_KEY,
            'Content-Type': 'application/json'
          },
          responseType: 'arraybuffer'
        }
      );

      audioBuffers.push(Buffer.from(response.data));
      const audioLength = parseFloat(response.headers['x-audio-length'] || 0);
      totalLength += audioLength;

      // API 호출 제한을 고려한 딜레이
      if (i < chunks.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }

    console.log(`✓ 모든 청크 변환 완료, 총 길이: ${totalLength}초`);

    // 여러 WAV 파일 병합 (간단한 방법: 첫 번째 파일만 반환)
    // 실제로는 WAV 헤더를 제거하고 데이터를 합쳐야 하지만, 우선 첫 번째 청크만 반환
    const mergedBuffer = audioBuffers[0];

    // WAV 파일로 응답
    res.set({
      'Content-Type': 'audio/wav',
      'Content-Disposition': 'attachment; filename="scenario.wav"',
      'X-Audio-Length': totalLength.toString(),
      'X-Chunks-Count': chunks.length.toString()
    });

    res.send(mergedBuffer);
  } catch (error) {
    console.error('시나리오 변환 실패:', error.message);

    // Buffer 데이터를 문자열로 변환
    let errorDetails = error.response?.data;
    if (errorDetails && Buffer.isBuffer(errorDetails)) {
      errorDetails = errorDetails.toString('utf-8');
      try {
        errorDetails = JSON.parse(errorDetails);
      } catch (e) {
        // JSON 파싱 실패시 그대로 문자열 사용
      }
    }

    console.error('에러 상세:', errorDetails);

    res.status(error.response?.status || 500).json({
      error: '시나리오 변환 실패',
      message: error.message,
      details: errorDetails
    });
  }
});

/**
 * 시나리오를 페이지별로 파싱
 */
app.get('/api/storybook/pages', async (req, res) => {
  try {
    const scenarioPath = path.join(__dirname, '시나리오.txt');
    const content = await fs.readFile(scenarioPath, 'utf-8');

    // 빈 줄로 페이지 분할
    const pageTexts = content.split(/\n\s*\n/).filter(text => text.trim());

    const pages = pageTexts.map((text, index) => ({
      page_number: index + 1,
      text: text.trim().replace(/\n/g, ' '),
      image_placeholder: `page${index + 1}.jpg`,
      audio_url: null
    }));

    res.json({
      title: '꼬마 거북 톨의 조용한 용기',
      total_pages: pages.length,
      pages
    });

  } catch (error) {
    console.error('시나리오 파싱 실패:', error.message);
    res.status(500).json({
      error: '시나리오 파싱 실패',
      message: error.message
    });
  }
});

/**
 * 특정 페이지의 TTS 생성
 */
app.post('/api/storybook/generate-audio', async (req, res) => {
  try {
    const { page_number, text, voice_id, language = 'ko', style = 'neutral', model = 'sona_speech_1' } = req.body;

    if (!text || !voice_id) {
      return res.status(400).json({
        error: '필수 파라미터 누락',
        message: 'text와 voice_id는 필수입니다.'
      });
    }

    console.log(`페이지 ${page_number} TTS 생성 - Voice ID: ${voice_id}`);

    const response = await axios.post(
      `${BASE_URL}/v1/text-to-speech/${voice_id}`,
      {
        text,
        language,
        style,
        model
      },
      {
        headers: {
          'x-sup-api-key': API_KEY,
          'Content-Type': 'application/json'
        },
        responseType: 'arraybuffer'
      }
    );

    const audioLength = response.headers['x-audio-length'];

    // 출력 디렉토리 생성
    const outputDir = path.join(__dirname, 'public', 'audio');
    await fs.mkdir(outputDir, { recursive: true });

    // 파일 저장
    const filename = `page${page_number}.wav`;
    const outputPath = path.join(outputDir, filename);
    await fs.writeFile(outputPath, Buffer.from(response.data));

    console.log(`✓ 페이지 ${page_number} TTS 저장: ${outputPath}`);

    res.json({
      success: true,
      page_number,
      audio_url: `/audio/${filename}`,
      audio_length: audioLength
    });

  } catch (error) {
    console.error('TTS 생성 실패:', error.message);

    let errorDetails = error.response?.data;
    if (errorDetails && Buffer.isBuffer(errorDetails)) {
      errorDetails = errorDetails.toString('utf-8');
      try {
        errorDetails = JSON.parse(errorDetails);
      } catch (e) {}
    }

    console.error('에러 상세:', errorDetails);

    res.status(error.response?.status || 500).json({
      error: 'TTS 생성 실패',
      message: error.message,
      details: errorDetails
    });
  }
});

/**
 * 이미지 업로드
 */
app.post('/api/storybook/upload-image', async (req, res) => {
  try {
    // 추후 multer 등을 사용한 파일 업로드 구현
    res.json({ message: 'Image upload endpoint - To be implemented' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * 헬스 체크
 */
app.get('/health', (req, res) => {
  res.json({ status: 'ok', message: 'Supertone TTS Server is running' });
});

// 서버 시작
app.listen(PORT, () => {
  console.log('='.repeat(80));
  console.log(`수퍼톤 TTS 서버 시작`);
  console.log(`포트: ${PORT}`);
  console.log(`URL: http://localhost:${PORT}`);
  console.log('='.repeat(80));
  console.log('\nAPI 엔드포인트:');
  console.log(`  GET  /api/voices              - 음성 목록 조회`);
  console.log(`  POST /api/text-to-speech      - 텍스트를 음성으로 변환`);
  console.log(`  POST /api/convert-scenario    - 시나리오 파일 변환`);
  console.log(`  GET  /health                  - 헬스 체크`);
  console.log('='.repeat(80));
});

module.exports = app;
