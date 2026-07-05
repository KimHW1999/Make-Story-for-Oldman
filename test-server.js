/**
 * 테스트용 Mock API 서버
 * - 실제 OpenAI API 호출 없이
 * - 요청이 올바르게 가는지만 확인
 */

const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use(express.static('.'));

console.log('🧪 TEST SERVER 시작됨!');
console.log(`📡 포트: ${PORT}`);
console.log('⚠️  이것은 테스트용 Mock 서버입니다.\n');

/* ============================
   Mock API Endpoints
   ============================ */

// 동화 생성 (Mock)
app.post('/api/generate-story', async (req, res) => {
  const { formData } = req.body || {};
  
  console.log('\n✅ [요청 수신] /api/generate-story');
  console.log('📋 아이 정보:', JSON.stringify(formData, null, 2));

  // Mock 응답: 5페이지 동화
  const mockStory = {
    pages: [
      {
        page: 1,
        title: "새로운 친구를 만났어요",
        text: "숲 속에 살고 있는 작은 토끼가 있었어요. 이 토끼는 밝고 용감한 친구들을 꿈꾸고 있었어요. 오늘은 토끼가 숲 속 시냇가에서 새로운 친구를 만나기로 했어요.",
        image_prompt: "A warm watercolor illustration for children's book, featuring a cute little rabbit by a forest stream, smiling and ready to make new friends"
      },
      {
        page: 2,
        title: "힘든 시간을 보냈어요",
        text: "예전에 토끼는 숲 속에서 외로운 날들을 보냈어요. 하지만 그 시간들이 토끼를 더 강하게 만들었답니다. 이제 토끼는 다른 친구들을 도울 수 있게 되었어요.",
        image_prompt: "A warm watercolor illustration showing a little rabbit sitting under a tree, remembering past memories, but with hopeful eyes looking forward"
      },
      {
        page: 3,
        title: "함께라서 행복해요",
        text: "토끼는 다른 동물 친구들을 만났어요. 여우 친구, 다람쥐 친구, 새 친구들과 함께 시간을 보냈어요. 이제 토끼는 혼자가 아니었어요.",
        image_prompt: "A warm watercolor illustration of a happy little rabbit surrounded by forest animal friends (fox, squirrel, birds), playing and laughing together"
      },
      {
        page: 4,
        title: "나는 소중한 사람이에요",
        text: "친구들은 토끼에게 말해주었어요. '넌 정말 특별해. 넌 우리에게 정말 중요한 친구야.' 토끼는 비로소 자신을 사랑하는 법을 배웠어요.",
        image_prompt: "A warm watercolor illustration of the rabbit and friends hugging together, with sparkles and light around them, showing unconditional acceptance"
      },
      {
        page: 5,
        title: "새로운 시작이에요",
        text: "이제 토끼는 더 이상 두렵지 않아요. 많은 친구들과 함께 숲 속을 뛰어다니면서 행복을 나누고 있어요. 토끼의 마음은 햇빛처럼 밝아졌어요.",
        image_prompt: "A warm watercolor illustration of the rabbit running joyfully through the forest with friends, sunshine coming through the trees, full of hope and happiness"
      }
    ],
    childName: formData?.childName || '아이'
  };

  console.log(`📤 응답 전송: ${mockStory.pages.length}개 페이지`);
  res.json(mockStory);
});

// 이미지 생성 (Mock)
app.post('/api/generate-image', async (req, res) => {
  const { prompt } = req.body || {};
  
  console.log('\n✅ [요청 수신] /api/generate-image');
  console.log('📝 프롬프트:', prompt?.substring(0, 80) + '...');

  // Mock 이미지 URL (placeholder 이미지)
  const mockImageUrl = 'https://via.placeholder.com/1024x1024?text=Generated+Image';
  
  console.log(`📤 응답 전송: ${mockImageUrl}`);
  
  res.json({
    imageUrl: mockImageUrl
  });
});

// TTS 음성 목록 (Mock)
app.get('/api/tts/voices', async (req, res) => {
  console.log('\n✅ [요청 수신] /api/tts/voices');

  const mockVoices = [
    { voice_id: 'voice_1', name: 'Sora', language: 'ko' },
    { voice_id: 'voice_2', name: 'Young Woman', language: 'ko' },
    { voice_id: 'voice_3', name: 'Young Man', language: 'ko' }
  ];

  console.log(`📤 응답 전송: ${mockVoices.length}개 음성`);

  res.json({ korean: mockVoices, all: mockVoices });
});

// TTS 변환 (Mock)
app.post('/api/tts/convert', async (req, res) => {
  const { text, voice_id } = req.body || {};
  
  console.log('\n✅ [요청 수신] /api/tts/convert');
  console.log('🎤 음성 ID:', voice_id);
  console.log('📝 텍스트:', text?.substring(0, 50) + '...');

  const mockAudioUrl = '/audio/mock-audio.wav';

  console.log(`📤 응답 전송: ${mockAudioUrl}`);

  res.json({
    audioUrl: mockAudioUrl,
    audioLength: 3000,
    filename: 'mock-audio.wav'
  });
});

// 아이 목록 (Mock)
app.get('/api/children', async (req, res) => {
  console.log('\n✅ [요청 수신] /api/children');

  const mockChildren = [
    { child_id: 1, name: '이아름', age: 8, abuse_type: '신체학대', note: '회복 중' },
    { child_id: 2, name: '김명준', age: 10, abuse_type: '정서학대', note: '안정화 단계' }
  ];

  console.log(`📤 응답 전송: ${mockChildren.length}개 아이`);

  res.json({ items: mockChildren });
});

/* ============================
   서버 시작
   ============================ */

app.listen(PORT, () => {
  console.log('\n' + '='.repeat(50));
  console.log(`🚀 Mock 테스트 서버가 실행 중입니다!`);
  console.log(`📡 주소: http://localhost:${PORT}`);
  console.log('='.repeat(50));
  console.log('\n💡 사용법:');
  console.log('1. index.html 접속');
  console.log('2. 아이 정보 입력 후 "동화 생성" 클릭');
  console.log('3. 아래 로그에서 요청이 오는지 확인');
  console.log('4. 각 API 요청이 올바르게 받아지는지 봄\n');
});
