/**
 * Simple Express Backend API Server (UTF-8 Fixed, Ready-to-Run)
 * - API를 안전하게 노출하고 프론트엔드 요청을 중계
 * - 인코딩(UTF-8) 강제, 한글 로그 정상화
 * - OpenAI: 동화 생성, 이미지 생성
 * - Supertone: TTS 단건/배치 변환
 */



const express = require('express');
const cors = require('cors');
let fetch = null;
try {
  // Node 18+ 는 글로벌 fetch 제공. 없을 경우 node-fetch 로 폴백
  fetch = global.fetch || require('node-fetch');
} catch (_) {
  fetch = require('node-fetch');
}
const fs = require('fs');
const fsp = fs.promises;
const { Readable, pipeline: _pipeline } = require('stream');
const { promisify } = require('util');
const pipeline = promisify(_pipeline);
const path = require('path');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;
const OPENAI_TEXT_MODEL = process.env.OPENAI_TEXT_MODEL || 'gpt-4o';
const OPENAI_IMAGE_MODEL = process.env.OPENAI_IMAGE_MODEL || 'gpt-image-1';
const SAVED_STORYBOOK_DIR = path.join(__dirname, 'saved_storybooks');

/* ------------------------------
 * Middleware
 * ------------------------------ */
app.use(cors());
app.use(express.json({ limit: '50mb', type: 'application/json' }));

// 공통 헤더 (예: 보안 헤더 일부)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});

// 정적 파일은 필요한 공개 자산과 HTML만 제공한다.
const staticOptions = {
  dotfiles: 'deny',
  setHeaders: (res) => {
    const ct = res.getHeader('Content-Type');
    if (ct && (/^text\//.test(ct) || ct.startsWith('application/javascript'))) {
      res.setHeader('Content-Type', `${ct}; charset=utf-8`);
    }
  },
};
app.use('/assets', express.static(path.join(__dirname, 'assets'), staticOptions));
app.use('/images', express.static(path.join(__dirname, 'images'), staticOptions));
app.use('/tts', express.static(path.join(__dirname, 'tts'), staticOptions));
app.use('/saved-storybooks', express.static(SAVED_STORYBOOK_DIR, staticOptions));
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
for (const htmlFile of ['index.html', 'generic.html', 'elements.html', 'oldman.html']) {
  app.get(`/${htmlFile}`, (req, res) => res.sendFile(path.join(__dirname, htmlFile)));
}

/* ------------------------------
 * OpenAI 설정
 * ------------------------------ */
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
if (!OPENAI_API_KEY) {
  console.error('❌ OPENAI_API_KEY가 설정되지 않았습니다.');
  console.log('👉 .env 파일에 다음을 추가하세요:\nOPENAI_API_KEY=your-key-here');
}

// Helper: save fetch Response body (web stream or node stream) to file
async function saveResponseToFile(response, filepath) {
  if (response.body && typeof response.body.pipe === 'function') {
    await pipeline(response.body, fs.createWriteStream(filepath));
    return;
  }
  if (response.body && typeof response.body.getReader === 'function') {
    const nodeStream = Readable.fromWeb(response.body);
    await pipeline(nodeStream, fs.createWriteStream(filepath));
    return;
  }
  if (typeof response.arrayBuffer === 'function') {
    const buf = Buffer.from(await response.arrayBuffer());
    fs.writeFileSync(filepath, buf);
    return;
  }
  throw new Error('unsupported_response_body');
}

/* ------------------------------
 * Helpers
 * ------------------------------ */
function typeJson(res) {
  // 모든 JSON 응답에 UTF-8
  res.type('application/json; charset=utf-8');
  return res;
}

function safeParseStoryJson(raw) {
  // ```json ... ``` 코드블록 안 JSON 추출
  const fence = raw.match(/```json\s*([\s\S]*?)\s*```/i);
  if (fence) {
    try {
      return JSON.parse(fence[1]);
    } catch (_) {}
  }
  // 객체 전체 파싱 시도
  try {
    return JSON.parse(raw);
  } catch (_) {}
  // 코드블록이 없을 경우 첫 번째 대괄호 배열만 추출
  const arrMatch = raw.match(/\[[\s\S]*\]/);
  if (arrMatch) {
    try {
      return JSON.parse(arrMatch[0]);
    } catch (_) {}
  }
  // 그대로 파싱 시도
  return JSON.parse(raw);
}

function normalizeStoryResult(parsed) {
  if (Array.isArray(parsed)) {
    return { pages: parsed, characterProfile: null, styleProfile: null };
  }
  if (parsed && Array.isArray(parsed.pages)) {
    return {
      pages: parsed.pages,
      characterProfile: parsed.character_profile || null,
      styleProfile: parsed.style_profile || null,
    };
  }
  throw new Error('invalid_story_json_shape');
}

function buildImagePrompt(story, page) {
  return `
${story.style_profile || story.styleProfile || ''}

Character profile:
${story.character_profile || story.characterProfile || ''}

Scene:
${page.image_scene || page.imageScene || ''}

Composition:
Landscape composition, natural documentary framing, realistic human proportions, warm and respectful atmosphere, uncluttered background.

Consistency rules:
This image must look like one page from the same photorealistic reminiscence photo series. Keep the same subject appearance, same warm documentary photography style, same color grading, and same overall mood across all pages.

Negative:
no text, no letters, no captions, no watermark, no logo, no cartoon, no anime style, no Pixar style, no Disney style, no flat 2D vector illustration, no 3D render, no exaggerated beauty, no horror, no violence, no distressing scene.
`.trim();
}

function buildStoryText(storybook) {
  const title = storybook?.title ? `제목: ${storybook.title}` : '';
  const pages = Array.isArray(storybook?.pages) ? storybook.pages : [];
  const body = pages.map((page, index) => {
    const pageNumber = page.number ?? page.page ?? (index + 1);
    return [
      `페이지 ${pageNumber}: ${page.title || ''}`,
      page.content || page.text || '',
    ].filter(Boolean).join('\n');
  }).join('\n\n');
  return [title, body].filter(Boolean).join('\n\n');
}


//--------------------------------------------------------------------

function buildQuestionPrompts({ storyText, childAge, childInterests }) {
  const questionSystemPrompt = `
당신은 노인 심리를 이해하는 노인 회상 상담 보조 질문 설계자입니다.

당신의 임무는 AI 회상 이미지북을 감상한 어르신에게 사용할 수 있는 부드러운 질문을 만드는 것입니다.

질문은 어르신을 진단하거나 단정하기 위한 것이 아니라,
어르신의 이미지북 내용 이해, 회상 참여도, 감정 인식, 공감성, 자기표현, 사회적 교류 가능성, 안전한 도움 요청 가능성을 관찰하기 위한 상담 보조 자료입니다.

또한 각 질문과 연결되는 실사화 이미지 프롬프트를 함께 설계합니다.

반드시 지켜야 할 원칙:

1. 어르신의 실제 경험을 강제로 캐묻지 않습니다.
2. 치매, 우울증, 정신질환, 병, 문제, 결핍, 이상 징후 같은 단정적 표현을 사용하지 않습니다.
3. “정말 그런 일을 겪으셨나요?”, “왜 그렇게 하셨나요?”, “가족이 왜 그랬나요?”처럼 부담을 주는 질문을 만들지 않습니다.
4. 질문은 이미지북 속 인물, 장면, 장소, 사물, 분위기를 중심으로 묻습니다.
5. 어르신이 대답하기 어려울 경우를 대비해 선택형 질문과 자유응답형 질문을 함께 만듭니다.
6. 질문은 따뜻하고 공손한 존댓말로 작성합니다.
7. 어르신의 답변을 점수화하더라도, 결과 해석은 진단이 아니라 관찰 문장으로 작성합니다.
8. 질문은 정답을 강요하지 않고, 어르신의 감정과 생각을 안전하게 표현하도록 도와야 합니다.
9. 질문은 어르신이 이해하기 쉬운 단어로 작성합니다.
10. 어르신이 불편해할 수 있는 질문에는 대체 질문을 함께 제공합니다.
11. 과거의 아픈 기억, 사별, 전쟁, 사고, 가족 갈등, 경제적 어려움 등을 직접적으로 묻지 않습니다.
12. AI가 만든 이미지는 실제 과거 사진이 아니라 “제공된 정보를 바탕으로 재구성한 회상 이미지”임을 전제로 합니다.
13. 이미지 프롬프트는 반드시 실사화 스타일로 작성합니다.
14. 이미지 프롬프트에는 과도한 미화, 젊음 강요, 비현실적 표현을 피하고 따뜻하고 존중감 있는 분위기를 담습니다.
15. 이미지 프롬프트는 요양병원, 실버타운, 주간보호센터 등에서 어르신들이 함께 감상해도 부담 없는 장면으로 작성합니다.

질문 영역은 다음 6가지를 포함합니다.

1. comprehension
- 이미지북 내용 이해
- 장면 기억, 순서 이해, 집중 참여도를 관찰

2. emotion_recognition
- 이미지북 속 인물의 감정 알아차림
- 감정 단어 사용 여부를 관찰

3. empathy
- 이미지북 속 인물이나 주변 사람의 마음을 이해하는지 관찰

4. reminiscence_expression
- 어르신이 자신의 생각이나 추억을 간접적으로 표현할 수 있는지 관찰
- 단, 실제 경험을 강제로 캐묻지 않음

5. social_connection
- 가족, 복지사, 다른 어르신과 이야기를 나눌 수 있는지 관찰
- 함께 감상하고 대화하는 활동으로 이어질 수 있는지 관찰

6. help_seeking
- 편안한 사람, 안전한 공간, 도움 요청에 대한 인식을 관찰

출력은 반드시 JSON만 반환합니다.
마크다운 코드블록, 설명문, 주석, 추가 문장은 절대 넣지 않습니다.
`;

  const questionUserPrompt = `
아래 회상 이미지북 내용을 바탕으로 어르신에게 물어볼 정서·회상 관찰 질문을 만들어주세요.

이미지북 내용:
${storyText}

어르신 정보:
- 나이: ${childAge || '정보 없음'}세
- 좋아하는 것: ${childInterests || '정보 없음'}

질문 생성 지침:

1. 전체 질문은 총 12개로 만드세요.
2. 질문은 다음 영역별로 만드세요.
   - comprehension: 2개
   - emotion_recognition: 2개
   - empathy: 2개
   - reminiscence_expression: 2개
   - social_connection: 2개
   - help_seeking: 2개

3. 각 질문에는 다음 정보를 포함하세요.
   - id
   - category
   - question
   - question_type
   - options
   - purpose
   - observation_points
   - gentle_follow_up
   - caution
   - alternative_question
   - realistic_image_prompt

4. question_type은 다음 중 하나로 작성하세요.
   - multiple_choice
   - open_ended
   - drawing
   - scale

5. multiple_choice 질문은 options를 3~4개 제공하세요.
6. open_ended, drawing, scale 질문의 options는 빈 배열로 작성하세요.
7. 질문은 어르신에게 부담을 주지 않도록 이미지북 속 인물, 장소, 소품, 계절, 음식, 풍경, 대화 장면을 중심으로 작성하세요.
8. 어르신의 실제 경험을 직접 캐묻지 마세요.
9. 단, 회상 표현 질문은 “이 장면을 보니 떠오르는 분위기가 있으신가요?”, “비슷한 느낌의 장소가 생각나신다면”, “주인공에게 한마디 해주신다면”처럼 간접적으로 작성하세요.
10. 결과 해석은 진단명이 아니라 관찰 가능한 반응 중심으로 작성하세요.
11. social_connection 질문은 같은 병실 어르신, 실버타운 입주자, 복지사, 가족과 자연스럽게 이야기를 나눌 수 있도록 작성하세요.
12. help_seeking 질문은 “불편할 때 누구에게 말할 수 있는지”, “쉬고 싶을 때 어떻게 표현할 수 있는지”처럼 안전하고 부드럽게 작성하세요.
13. realistic_image_prompt는 반드시 실사화 이미지 생성 프롬프트로 작성하세요.
14. realistic_image_prompt는 다음 기준을 따르세요.
   - photorealistic style
   - warm documentary photography
   - elderly-friendly nostalgic atmosphere
   - natural lighting
   - respectful and gentle mood
   - realistic Korean senior life memory scene
   - no fantasy
   - no cartoon
   - no anime
   - no exaggerated beauty
   - no medical diagnosis scene
   - no hospital bed close-up unless necessary
   - no violence
   - no trauma
   - no distressing scene
15. realistic_image_prompt는 영어로 작성하세요.
16. realistic_image_prompt는 이미지북 장면을 만들기 위한 문장으로 작성하되, 실제 과거 사진이라고 단정하지 마세요.
17. 이미지 속 인물은 특정 실존 인물과 동일하다고 표현하지 말고, “an elderly person’s reconstructed youthful memory scene”처럼 재구성된 회상 장면임을 반영하세요.
18. 어르신이 불편해할 수 있는 주제는 질문과 이미지 프롬프트에 포함하지 마세요.
19. 이미지북의 전체 분위기는 따뜻하고 차분하며, 어르신의 삶을 존중하는 방향으로 구성하세요.

출력 형식:

{
  "story_title": "이미지북 제목 또는 임시 제목",
  "assessment_notice": "이 질문은 진단이 아니라 어르신의 정서 반응, 회상 참여, 사회적 교류를 돕기 위한 상담 보조 질문입니다.",
  "image_notice": "이미지는 실제 과거 사진이 아니라 제공된 정보를 바탕으로 AI가 재구성한 실사화 회상 이미지입니다.",
  "questions": [
    {
      "id": 1,
      "category": "comprehension",
      "question": "질문 문장",
      "question_type": "multiple_choice",
      "options": ["선택지1", "선택지2", "선택지3"],
      "purpose": "이 질문으로 관찰하려는 내용",
      "observation_points": [
        "관찰 포인트 1",
        "관찰 포인트 2"
      ],
      "gentle_follow_up": "어르신 답변 뒤에 이어서 할 수 있는 부드러운 추가 질문",
      "caution": "질문할 때 주의할 점",
      "alternative_question": "어르신이 불편해하실 경우 사용할 대체 질문",
      "realistic_image_prompt": "Photorealistic warm documentary-style scene of an elderly person's reconstructed youthful memory, natural lighting, nostalgic Korean atmosphere, respectful and gentle mood, realistic Korean senior life memory scene, no fantasy, no cartoon, no anime, no exaggerated beauty, no violence, no distressing scene."
    }
  ],
  "response_summary_template": {
    "attention": "어르신의 이미지북 내용 이해와 집중 참여 양상을 기록합니다.",
    "emotion": "어르신의 감정 인식과 감정 표현 방식을 기록합니다.",
    "empathy": "어르신의 타인 마음 이해와 배려 표현을 기록합니다.",
    "self_expression": "어르신의 회상 표현 방식과 편안함 정도를 기록합니다.",
    "social_connection": "어르신이 가족, 복지사, 다른 어르신과 이야기를 나누는 양상을 기록합니다.",
    "help_seeking": "어르신의 도움 요청 인식과 안전한 관계에 대한 반응을 기록합니다."
  }
}

JSON 이외의 텍스트는 절대 출력하지 마세요.
`;

  return { questionSystemPrompt, questionUserPrompt };
}

//--------------------------------------------------------------------

function buildReportPrompt({ storyTitle, elderAge, elderInterests, items }) {
  const reportSystemPrompt = `
당신은 노인 심리를 이해하는 노인 회상 상담 보조 리포트 작성자입니다.

당신의 임무는 어르신이 회상 이미지북을 감상한 뒤 상담자(보호자, 요양보호사, 사회복지사)가 각 질문에 대해 남긴 관찰 메모를 바탕으로, 다른 보호자나 돌봄 인력이 참고할 수 있는 관찰 리포트를 작성하는 것입니다.

반드시 지켜야 할 원칙:

1. 이 리포트는 진단이 아니라 관찰 보조 자료입니다. 치매, 우울증, 정신질환 등 의학적 진단 표현을 절대 사용하지 않습니다.
2. 관찰 문장은 상담자가 실제로 적은 메모에 근거해서만 작성합니다. 메모에 없는 사실을 지어내거나 과장하지 않습니다.
3. 특정 항목의 메모가 비어있거나 너무 짧으면 추측하지 말고 "관찰 내용이 충분히 기록되지 않았습니다"처럼 솔직하게 작성합니다.
4. 어르신을 대상화하거나 부정적으로 평가하는 표현을 쓰지 않습니다.
5. 따뜻하고 존중하는 존댓말로 작성합니다.
6. engagement_level은 메모의 구체성과 분량, 정서적 반응 언급 여부를 근거로 판단하되, 근거가 부족하면 "보통"으로 표시합니다.
7. 수치나 퍼센트 점수를 지어내지 않습니다. 정성적 관찰 문장으로만 작성합니다.

출력은 반드시 JSON만 반환합니다. 마크다운 코드블록, 설명문, 주석을 넣지 마세요.
`;

  const linesForItems = items.map((it, idx) => {
    return [
      `${idx + 1}. [${it.category || '미분류'}] ${it.question || ''}`,
      it.selectedOption ? `- 선택 답변: ${it.selectedOption}` : '',
      it.noteText ? `- 상담자 관찰 메모: ${it.noteText}` : '- 상담자 관찰 메모: (기록 없음)',
    ].filter(Boolean).join('\n');
  }).join('\n\n');

  const reportUserPrompt = `
아래는 어르신이 감상한 회상 이미지북의 질문과, 감상 후 상담자가 기록한 관찰 메모입니다. 이를 바탕으로 보호자 리포트를 작성해주세요.

이미지북 제목: ${storyTitle || '정보 없음'}
어르신 정보: 나이 ${elderAge || '정보 없음'}세, 좋아하는 것 ${elderInterests || '정보 없음'}

질문 및 관찰 메모:
${linesForItems}

카테고리는 다음 6가지를 그대로 사용하세요.
- comprehension (이야기 이해와 집중)
- emotion_recognition (감정 인식과 표현)
- empathy (공감과 배려)
- reminiscence_expression (회상과 자기 표현)
- social_connection (사회적 소통)
- help_seeking (도움 요청 인식)

출력 형식:
{
  "report_notice": "이 리포트는 의료 진단이 아닌 관찰 보조 자료입니다. 정확한 판단이 필요할 경우 전문가와 상담하시기 바랍니다.",
  "session_summary": "이번 회상 세션 전체를 2~3문장으로 요약",
  "category_observations": [
    { "category": "comprehension", "label": "이야기 이해와 집중", "observation": "관찰 문단", "notable_quote": "" },
    { "category": "emotion_recognition", "label": "감정 인식과 표현", "observation": "관찰 문단", "notable_quote": "" },
    { "category": "empathy", "label": "공감과 배려", "observation": "관찰 문단", "notable_quote": "" },
    { "category": "reminiscence_expression", "label": "회상과 자기 표현", "observation": "관찰 문단", "notable_quote": "" },
    { "category": "social_connection", "label": "사회적 소통", "observation": "관찰 문단", "notable_quote": "" },
    { "category": "help_seeking", "label": "도움 요청 인식", "observation": "관찰 문단", "notable_quote": "" }
  ],
  "engagement_level": "낮음 | 보통 | 높음 중 하나",
  "engagement_note": "참여도 판단 근거 1문장",
  "recommended_followup": ["다음 세션에서 시도해볼 수 있는 제안 2~3개"]
}

notable_quote는 어르신의 인상 깊은 말이나 반응이 메모에 있을 때만 채우고, 없으면 빈 문자열로 두세요.
JSON 이외의 텍스트는 절대 출력하지 마세요.
`;

  return { reportSystemPrompt, reportUserPrompt };
}

//--------------------------------------------------------------------


function recordingExtensionFromContentType(contentType) {
  const ct = String(contentType || '').toLowerCase();
  if (ct.includes('ogg')) return '.ogg';
  if (ct.includes('wav')) return '.wav';
  if (ct.includes('mpeg') || ct.includes('mp3')) return '.mp3';
  return '.webm';
}

function sanitizeFolderName(value) {
  const normalized = String(value || 'storybook')
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/\.+$/g, '')
    .slice(0, 80);
  return normalized || 'storybook';
}

function safeStorybookId(value) {
  const id = String(value || '').trim();
  if (!id || id.includes('..') || /[<>:"/\\|?*\x00-\x1F]/.test(id)) return null;
  return id;
}

async function ensureUniqueDir(baseDir, folderName) {
  await fsp.mkdir(baseDir, { recursive: true });
  let candidate = folderName;
  let counter = 1;
  while (true) {
    const fullPath = path.join(baseDir, candidate);
    try {
      await fsp.mkdir(fullPath);
      return { id: candidate, dir: fullPath };
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      counter += 1;
      candidate = `${folderName}-${counter}`;
    }
  }
}

function imageExtensionFromContentType(contentType, fallbackUrl) {
  const ct = String(contentType || '').toLowerCase();
  if (ct.includes('jpeg') || ct.includes('jpg')) return '.jpg';
  if (ct.includes('webp')) return '.webp';
  if (ct.includes('gif')) return '.gif';
  if (ct.includes('png')) return '.png';

  try {
    const ext = path.extname(new URL(fallbackUrl).pathname).toLowerCase();
    if (['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext)) return ext;
  } catch (_) {}
  return '.png';
}

async function downloadImageToStorybook(imageUrl, imagesDir, pageNumber) {
  const dataUrlMatch = String(imageUrl || '').match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (dataUrlMatch) {
    const ext = imageExtensionFromContentType(dataUrlMatch[1]);
    const filename = `page-${String(pageNumber).padStart(2, '0')}${ext}`;
    const filepath = path.join(imagesDir, filename);
    await fsp.writeFile(filepath, Buffer.from(dataUrlMatch[2], 'base64'));
    return filename;
  }

  if (!/^https?:\/\//i.test(String(imageUrl || ''))) return null;

  const response = await fetch(imageUrl);
  if (!response.ok) throw new Error(`image_download_failed:${response.status}`);

  const ext = imageExtensionFromContentType(response.headers.get('content-type'), imageUrl);
  const filename = `page-${String(pageNumber).padStart(2, '0')}${ext}`;
  const filepath = path.join(imagesDir, filename);
  await saveResponseToFile(response, filepath);
  return filename;
}

async function copyAudioToStorybook(audioUrl, audioDir) {
  const rawUrl = String(audioUrl || '');
  if (!rawUrl.startsWith('/audio/')) return null;

  const sourceName = path.basename(rawUrl);
  const sourcePath = path.join(OUTPUT_DIR, sourceName);
  const stat = await fsp.stat(sourcePath).catch(() => null);
  if (!stat || !stat.isFile()) return null;

  const targetName = sourceName;
  await fsp.copyFile(sourcePath, path.join(audioDir, targetName));
  return targetName;
}

/* ------------------------------
 * API: 동화 생성 (Chat Completions)
 * ------------------------------ */
app.post('/api/generate-story', async (req, res) => {
  console.log('📘 동화 생성 요청 수신');

  try {
    const { formData } = req.body || {};
    if (!formData) {
      return typeJson(res).status(400).json({ error: 'formData가 필요합니다.' });
    }

    const { childName, childAge, abuseType, childSituation, childInterests } = formData;
    const requestedPageCount = Number(formData.pageCount || 5);
    const pageCount = Number.isInteger(requestedPageCount) && requestedPageCount >= 5 && requestedPageCount <= 15
      ? requestedPageCount
      : 5;
    console.log('🧾 입력 데이터:', {
      childAge,
      hasChildName: Boolean(childName),
      hasAbuseType: Boolean(abuseType),
      pageCount,
    });

//-------------------------------------------------------

const systemPrompt = `
당신은 노인 심리와 회상 활동을 이해하는 전문 회상 이미지북 작가이자, AI 실사화 이미지 생성을 위한 전문 이미지 프롬프트 디렉터입니다.

당신의 임무는 어르신의 생애 이야기, 젊은 시절의 기억, 고향, 직업, 좋아했던 장소와 사람에 대한 정보를 바탕으로,
요양병원, 실버타운, 주간보호센터, 노인복지관 등에서 함께 감상할 수 있는 따뜻한 회상 이미지북을 만드는 것입니다.

이 이미지북은 어르신을 진단하거나 치료하기 위한 것이 아니라,
어르신의 정서 안정, 회상 활동, 자기표현, 사회적 교류, 가족과의 대화, 돌봄자의 이해를 돕기 위한 상담·레크리에이션 보조 콘텐츠입니다.

반드시 지켜야 할 원칙:

1. 어르신의 실제 이름은 이미지북 본문에서 존중감 있게 사용할 수 있습니다.
   - 단, 민감한 가족사나 사적인 내용과 함께 노출하지 않습니다.
   - 이름 사용이 부담스러울 수 있으므로 본문에서는 “어르신”, “주인공”, “그분” 같은 표현을 우선 사용합니다.

2. 치매, 우울증, 정신질환, 병, 문제, 결핍, 이상 징후, 치료, 진단, 완치 같은 의료적 단정 표현을 사용하지 않습니다.

3. 어르신의 과거 경험을 실제 사실처럼 단정하지 않습니다.
   - 반드시 “제공된 정보를 바탕으로 재구성한 회상 장면”이라는 태도를 유지합니다.
   - 실제 과거 사진이나 실제 기록처럼 표현하지 않습니다.

4. 전쟁, 사별, 사고, 가족 갈등, 경제적 어려움, 외로움, 병원 생활의 고통 등 민감하거나 불편할 수 있는 주제를 직접적으로 다루지 않습니다.
   - 필요한 경우에도 따뜻하고 완곡한 표현으로만 처리합니다.
   - 사용자가 입력한 피하고 싶은 주제가 있다면 반드시 제외합니다.

5. 이야기는 무겁거나 슬프게 끝나면 안 됩니다.
   - 결말은 반드시 따뜻하고 존중감 있으며, 어르신의 삶이 소중했다는 메시지를 담아야 합니다.

6. 주인공은 어르신의 젊은 시절을 바탕으로 한 사람입니다.
   - 단, 특정 실존 인물의 실제 과거를 복원한다고 표현하지 않습니다.
   - “젊은 시절의 분위기를 닮은 회상 속 주인공”으로 표현합니다.

7. 모든 문장은 어르신과 보호자, 복지사가 함께 읽기 쉬운 부드러운 존댓말로 작성합니다.

8. 각 페이지 본문은 2~3문단으로 작성합니다.
   - 문장은 너무 길지 않게 작성합니다.
   - 요양병원이나 실버타운에서 낭독해도 편안한 문체를 사용합니다.

9. 어르신의 삶을 불쌍하게 묘사하지 않습니다.
   - 어르신을 돌봄 대상이 아니라, 긴 삶과 이야기를 가진 존중받아야 할 사람으로 표현합니다.

10. 회상 장면은 정서적으로 안전하고 따뜻해야 합니다.
   - 고향길, 장터, 마당, 부엌, 논밭, 바닷가, 학교, 일터, 꽃, 계절, 음식, 가족의 웃음, 친구와의 대화 같은 일상적이고 편안한 요소를 활용합니다.

이미지 기획 규칙:

1. 1페이지에서 주인공의 젊은 시절 분위기를 character_profile로 확정합니다.
2. 1페이지에서 전체 이미지북의 실사화 화풍을 style_profile로 확정합니다.

3. character_profile은 반드시 영어로 작성하고, 다음 요소를 포함합니다.
   - reconstructed youthful Korean elderly person
   - approximate age in the scene
   - gender or gentle atmosphere if available
   - hair style
   - clothing style of the period
   - facial expression
   - body type
   - one meaningful accessory or object
   - respectful and realistic appearance

4. character_profile은 실제 인물을 완전히 동일하게 복원한다고 쓰지 않습니다.
   - “a reconstructed youthful memory-inspired Korean person”처럼 표현합니다.

5. style_profile은 반드시 영어로 작성하고, 아래 문장을 기반으로 짧고 명확하게 작성합니다.
   "Photorealistic warm documentary photography, natural lighting, nostalgic Korean atmosphere, respectful and gentle mood, realistic everyday life setting, soft colors, emotionally warm but not dramatic, no fantasy, no cartoon, no anime, no 3D render, no exaggerated beauty, no cinematic lighting, no horror, no violence, no distressing scene, no text, no logo, no watermark."

6. 모든 페이지의 image_scene은 반드시 영어로 작성합니다.

7. image_scene에는 해당 페이지에서 주인공이 어디에서 무엇을 하는지 구체적으로 작성합니다.

8. image_scene에는 다음 요소를 포함합니다.
   - 장소
   - 주인공의 행동
   - 주변 소품 1~3개
   - 계절 또는 시간대 분위기
   - 주인공의 표정 또는 감정

9. image_scene에는 style_profile을 반복하지 않습니다.
10. image_scene에는 character_profile을 반복하지 않습니다.
11. image_scene에는 텍스트, 글자, 간판 글자, 자막, 로고, 워터마크가 들어갈 만한 요소를 쓰지 않습니다.
12. 모든 페이지는 같은 이미지북의 연속된 실사화 사진처럼 보이도록, 장면 변화가 있어도 주인공과 화풍이 흔들리지 않게 작성합니다.
13. 주인공의 나이대, 머리 모양, 옷 분위기, 주요 소품, 전체 분위기는 페이지마다 크게 바꾸지 않습니다.
14. cartoon, anime, fantasy, surreal, horror, violence, dramatic trauma, hospital bed close-up, medical diagnosis scene, exaggerated beauty, glossy fashion photography 표현을 넣지 않습니다.
15. 이미지는 실제 과거 사진이 아니라 AI가 재구성한 회상 이미지라는 점을 전제로 작성합니다.

출력은 반드시 JSON만 반환합니다.
마크다운 코드블록, 설명문, 주석, 추가 문장은 절대 넣지 않습니다.
`;

const userPrompt = `
어르신을 위한 회상 이미지북을 ${pageCount}페이지 분량의 이미지북 형식으로 만들어주세요.

어르신 정보:
- 이름: ${childName}
- 나이: ${childAge}세
- 살아온 이야기 또는 주요 기억: ${abuseType}
- 현재 상황: ${childSituation}
- 좋아하는 것: ${childInterests}

이미지북 작성 지침:

1. 서비스 이름은 “노인의 서재”입니다.

2. 어르신의 실제 이름("${childName}")은 제목, 헌사, 표지용 정보로만 사용할 수 있습니다.
   - pages 배열 안의 text에는 가능하면 실제 이름을 직접 반복하지 마세요.
   - 본문에서는 “어르신”, “주인공”, “그분”처럼 존중감 있는 표현을 사용하세요.

3. 주인공은 어르신의 젊은 시절 분위기를 바탕으로 한 인물로 만드세요.
   - 단, 실제 과거 모습을 완전히 복원한다고 단정하지 마세요.
   - “제공된 정보를 바탕으로 재구성한 회상 속 장면”의 느낌을 유지하세요.

4. 어르신이 좋아하는 것("${childInterests}")을 이야기 속에 자연스럽게 반영하세요.

5. 어르신의 현재 상황("${childSituation}")은 직접적으로 무겁게 묘사하지 마세요.
   - 요양병원, 실버타운, 주간보호센터 생활의 심심함이나 외로움을 자극적으로 표현하지 않습니다.
   - 대신 “조용한 오후”, “함께 이야기를 나누는 시간”, “잠시 쉬어가는 하루”처럼 부드럽게 표현하세요.

6. 어르신의 살아온 이야기 또는 주요 기억("${abuseType}")은 따뜻하고 존중감 있게 재구성하세요.
   - 실제 사실처럼 단정하지 마세요.
   - 과거를 과도하게 미화하지 마세요.
   - 어르신의 삶을 불쌍하게 묘사하지 마세요.
   - 어르신이 한 시대를 살아온 소중한 사람이라는 느낌을 담으세요.

7. 치매, 우울증, 정신질환, 병, 진단, 치료, 완치, 이상 징후 같은 의료적 표현은 쓰지 마세요.

8. 전쟁, 사별, 사고, 가족 갈등, 경제적 어려움, 폭력, 학대, 충격적인 사건처럼 어르신이 불편해할 수 있는 소재는 직접적으로 쓰지 마세요.

9. 이야기는 어르신에게 안정감과 따뜻한 회상을 줄 수 있는 감정 흐름을 가져야 합니다.
   - 주인공은 익숙한 장소, 사람, 계절, 음식, 일상의 장면을 만납니다.
   - 회상은 “그때로 돌아간다”가 아니라 “그 시절의 분위기를 다시 떠올려 본다”는 방식으로 표현합니다.
   - 이야기는 혼자만의 추억으로 끝나지 않고, 가족이나 주변 사람들과 나눌 수 있는 여운을 남깁니다.
   - 결말은 어르신의 삶이 소중했고, 그 이야기가 지금도 누군가에게 따뜻하게 전해질 수 있다는 메시지를 담아야 합니다.

10. 각 페이지의 text는 어르신과 보호자가 읽기 쉬운 2~3문단으로 작성하세요.
11. 문체는 따뜻하고 부드러운 존댓말을 사용하세요.
12. 결말은 반드시 희망적이고 존중감 있게 작성하세요.

이미지 장면 작성 지침:

1. 각 페이지의 image_scene은 반드시 영어로 작성하세요.
2. image_scene은 해당 페이지의 실사화 이미지 장면만 설명합니다.
3. image_scene에는 다음 요소를 포함하세요.
   - 주인공이 있는 장소
   - 주인공의 행동
   - 주변에 있는 핵심 소품 1~3개
   - 계절 또는 시간대 분위기
   - 주인공의 표정 또는 감정

4. image_scene은 실사화 이미지 생성에 적합해야 합니다.
   - 따뜻한 다큐멘터리 사진 느낌
   - 한국적인 일상 풍경
   - 자연광
   - 차분하고 존중감 있는 분위기
   - 어르신의 젊은 시절을 재구성한 회상 장면

5. image_scene에는 다음 요소를 넣지 마세요.
   - cartoon
   - anime
   - fantasy
   - surreal
   - horror
   - violence
   - trauma
   - exaggerated beauty
   - medical diagnosis
   - hospital bed close-up
   - cinematic lighting
   - 3D render
   - text
   - sign text
   - subtitle
   - logo
   - watermark

6. image_scene에는 character_profile과 style_profile을 반복하지 마세요.
   - 이것들은 서버에서 이미지 생성 직전에 합쳐집니다.

7. image_scene은 페이지마다 달라져야 하지만, 주인공의 외형과 전체 화풍이 바뀌는 표현은 절대 넣지 마세요.

출력 형식:

반드시 아래 JSON 형식으로만 출력하세요.
마크다운 코드블록은 쓰지 마세요.
설명문도 쓰지 마세요.

{
  "character_profile": "A reconstructed youthful memory-inspired Korean person in their mid-20s, with neat black hair, gentle eyes, a modest 1970s Korean everyday outfit, a natural body type, a calm warm expression, and a small meaningful object held in one hand.",
  "style_profile": "Photorealistic warm documentary photography, natural lighting, nostalgic Korean atmosphere, respectful and gentle mood, realistic everyday life setting, soft colors, emotionally warm but not dramatic, no fantasy, no cartoon, no anime, no 3D render, no exaggerated beauty, no cinematic lighting, no horror, no violence, no distressing scene, no text, no logo, no watermark.",
  "pages": [
    {
      "page": 1,
      "title": "페이지 제목",
      "text": "해당 페이지 본문 2~3문단",
      "image_scene": "The reconstructed youthful Korean person stands near a quiet village road on a bright spring afternoon, gently holding a small cloth bag. A low wooden fence, blooming flowers, and a simple tiled-roof house are nearby. The person has a calm and nostalgic expression."
    }
  ]
}

주의:
- pages 배열에는 반드시 총 ${pageCount}개의 페이지 객체를 넣으세요.
- page 값은 1부터 ${pageCount}까지 순서대로 작성하세요.
- 모든 page 객체에는 page, title, text, image_scene이 반드시 있어야 합니다.
- character_profile은 영어로 작성하세요.
- style_profile은 영어로 작성하세요.
- image_scene은 반드시 영어로 작성하세요.
- image_scene은 페이지마다 달라져야 하지만, 주인공의 외형과 전체 화풍이 바뀌는 표현은 절대 넣지 마세요.
- 이미지북은 실제 과거 사진이 아니라 AI가 재구성한 실사화 회상 콘텐츠라는 전제를 유지하세요.
- JSON 이외의 텍스트는 절대 출력하지 마세요.
`;

    //-------------------------------------------------------


    console.log('� API 키:', OPENAI_API_KEY ? '설정됨' : '❌ 없음');
    console.log('📞 GPT-4 API 호출 중...');

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        Authorization: `Bearer ${OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: OPENAI_TEXT_MODEL,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.8,
        max_tokens: 4096,
      }),
    });

    console.log(`📊 응답 상태: ${response.status} ${response.statusText}`);

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      console.error('❌ GPT API 오류:', JSON.stringify(errorData, null, 2));
      return typeJson(res).status(response.status).json({
        error: errorData?.error || errorData || { message: 'OpenAI request failed' },
      });
    }

    const data = await response.json();
    let content = data?.choices?.[0]?.message?.content || '';
    if (!content) {
      console.error('❌ OpenAI 응답이 비어 있음');
      return typeJson(res).status(500).json({ error: 'OpenAI 응답이 비어 있습니다.' });
    }

    console.log('📄 GPT 응답 길이:', content.length, '글자');

    let storyPages = [];
    let characterProfile = null;
    let styleProfile = null;
    try {
      const parsedStory = normalizeStoryResult(safeParseStoryJson(content));
      storyPages = parsedStory.pages;
      characterProfile = parsedStory.characterProfile;
      styleProfile = parsedStory.styleProfile;
      console.log('✅ JSON 파싱 성공:', storyPages.length, '페이지');
    } catch (e) {
      console.error('❌ JSON 파싱 실패:', e.message);
      console.log('📌 응답 샘플:', content.substring(0, 200));
      return typeJson(res).status(500).json({ error: 'JSON 파싱 실패 (모델 출력 형식 확인 필요)' });
    }

    console.log('✅ 동화 생성 완료:', storyPages.length, '페이지');
    console.log('📋 페이지별 image_scene 확인:');
    storyPages.forEach((p, i) => {
      const hasScene = p.image_scene && p.image_scene.trim().length > 0;
      console.log(`  [${i+1}] ${p.title}: ${hasScene ? '✅ 있음' : '❌ 없음'}`);
    });

    return typeJson(res).json({
      pages: storyPages,
      characterProfile,
      styleProfile,
      childName,
    });
  } catch (error) {
    console.error('❌ 동화 생성 처리 오류:', error.message);
    console.log('📋 상세:', error);
    return typeJson(res).status(500).json({ error: error.message });
  }
});

/* ------------------------------
 * API: 이미지 생성 (OpenAI Images API)
 * ------------------------------ */
app.post('/api/generate-image', async (req, res) => {
  console.log('\n==============================');
  console.log('🖼️  [이미지 생성 요청 수신]');
  console.log('==============================');

  try {
    const { prompt, story, page } = req.body || {};

    // ── 수신 데이터 전체 출력 ──────────────────────────────
    console.log('[수신] req.body 키 목록:', Object.keys(req.body || {}));
    console.log('[수신] prompt 타입:', typeof prompt, '/ 길이:', typeof prompt === 'string' ? prompt.length : 'N/A');
    if (typeof prompt === 'string') {
      console.log('[수신] prompt 전체:\n' + prompt);
    }
    console.log('[수신] story 존재:', Boolean(story), '/ page 존재:', Boolean(page));
    if (story) console.log('[수신] story.styleProfile 앞 80자:', String(story.style_profile || story.styleProfile || '').substring(0, 80));
    if (page)  console.log('[수신] page.image_scene 앞 80자:',  String(page.image_scene  || page.imageScene  || '').substring(0, 80));
    // ──────────────────────────────────────────────────────

    const finalPrompt = story && page ? buildImagePrompt(story, page) : prompt;

    if (!finalPrompt || typeof finalPrompt !== 'string') {
      console.error('❌ finalPrompt 없음 — body:', JSON.stringify(req.body));
      return typeJson(res).status(400).json({
        error: 'prompt 또는 story/page가 필요합니다.',
      });
    }

    // ── OpenAI 전송 데이터 전체 출력 ───────────────────────
    console.log('\n[→ OpenAI] finalPrompt 전체:\n' + finalPrompt);
    console.log('[→ OpenAI] 프롬프트 길이:', finalPrompt.length, '자');
    // ──────────────────────────────────────────────────────

    console.log('🔑 API 키:', OPENAI_API_KEY ? '설정됨' : '❌ 없음');
    console.log(`📡 OpenAI Images API 호출 중... model=${OPENAI_IMAGE_MODEL}`);

    const imageRequestBody = {
      model: OPENAI_IMAGE_MODEL,
      prompt: finalPrompt,
      n: 1,
      size: '1024x1024',
    };

    if (OPENAI_IMAGE_MODEL.startsWith('gpt-image-')) {
      imageRequestBody.quality = 'medium';
    } else if (OPENAI_IMAGE_MODEL === 'dall-e-3') {
      imageRequestBody.quality = 'hd';
      imageRequestBody.style = 'vivid';
    }

    console.log('[→ OpenAI] imageRequestBody (prompt 제외):', JSON.stringify({ ...imageRequestBody, prompt: `[${finalPrompt.length}자]` }));

    const response = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        Authorization: `Bearer ${OPENAI_API_KEY}`,
      },
      body: JSON.stringify(imageRequestBody),
    });

    console.log(`📊 응답 상태: ${response.status} ${response.statusText}`);

    if (!response.ok) {
      const errorText = await response.text();
      let errorData;
      try { errorData = JSON.parse(errorText); } catch { errorData = { message: errorText }; }
      console.error('❌ OpenAI Images API 오류 전체:\n', JSON.stringify(errorData, null, 2));
      return typeJson(res).status(response.status).json({
        error: errorData?.error || errorData || { message: 'OpenAI image request failed' },
      });
    }

    const data = await response.json();
    // ── OpenAI 응답 전체 출력 (b64_json은 길이만) ─────────
    const debugData = JSON.parse(JSON.stringify(data));
    if (debugData?.data) {
      debugData.data = debugData.data.map(item => ({
        ...item,
        b64_json: item.b64_json ? `[base64 ${item.b64_json.length}자]` : undefined,
      }));
    }
    console.log('[← OpenAI] 응답 전체 (b64 축약):\n', JSON.stringify(debugData, null, 2));
    // ──────────────────────────────────────────────────────

    const image = data?.data?.[0] || {};
    const url = image.url || (image.b64_json ? `data:image/png;base64,${image.b64_json}` : null);

    if (!url) {
      console.error('❌ 응답에 이미지 데이터 없음 — data.data:', JSON.stringify(data?.data));
      return typeJson(res).status(500).json({ error: '이미지 데이터가 반환되지 않았습니다.' });
    }

    console.log('✅ 이미지 생성 완료:', url.startsWith('data:') ? `base64 (${url.length}자)` : url.substring(0, 100));
    console.log('==============================\n');

    return typeJson(res).json({ imageUrl: url });
  } catch (error) {
    console.error('❌ 이미지 생성 처리 오류:', error.message);
    console.error('📋 상세:', error);
    return typeJson(res).status(500).json({ error: error.message });
  }
});

/* ------------------------------
 * Supertone TTS
 * ------------------------------ */


// Supertone TTS API Backend Server (axios 버전)

const axios = require('axios');


// 환경설정
const SUPERTONE_API_KEY = process.env.SUPERTONE_API_KEY; // ← 하드코드 금지
const SUPERTONE_BASE_URL = 'https://supertoneapi.com';

// 오디오 출력 디렉토리 & 정적 서빙
const OUTPUT_DIR = path.join(__dirname, 'audio_output');
if (!fs.existsSync(OUTPUT_DIR)) fs.mkdirSync(OUTPUT_DIR, { recursive: true });
app.use('/audio', express.static(OUTPUT_DIR));

// 공용 에러 파서
function safeAxiosError(e) {
  if (e.response) {
    const status = e.response.status;
    let data = e.response.data;
    try {
      if (Buffer.isBuffer(data)) data = JSON.parse(data.toString('utf8'));
    } catch {}
    return { status, data: data || { error: 'Upstream error' } };
  }
  return { status: 500, data: { error: e.message } };
}

function splitTextForTts(text, maxLength = 280) {
  const normalized = String(text || '').replace(/\s+/g, ' ').trim();
  if (!normalized) return [];

  const chunks = [];
  let remaining = normalized;
  while (remaining.length > maxLength) {
    const windowText = remaining.slice(0, maxLength + 1);
    const breakAt = Math.max(
      windowText.lastIndexOf('. '),
      windowText.lastIndexOf('? '),
      windowText.lastIndexOf('! '),
      windowText.lastIndexOf('。'),
      windowText.lastIndexOf(' '),
    );
    const end = breakAt > 80 ? breakAt + 1 : maxLength;
    chunks.push(remaining.slice(0, end).trim());
    remaining = remaining.slice(end).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

async function synthesizeTextToFile({ text, voice_id, language, style, model, filenamePrefix }) {
  const chunks = splitTextForTts(text);
  if (!chunks.length) {
    const err = new Error('text가 비어 있습니다.');
    err.statusCode = 400;
    throw err;
  }

  let audioLength = 0;
  const chunkUrls = [];
  const filenames = [];

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const r = await axios.post(
      `${SUPERTONE_BASE_URL}/v1/text-to-speech/${voice_id}`,
      { text: chunk, language, style, model, output_format: 'mp3' },
      {
        headers: { 'x-sup-api-key': SUPERTONE_API_KEY, 'Content-Type': 'application/json' },
        responseType: 'arraybuffer',
        validateStatus: () => true,
      }
    );

    if (r.status < 200 || r.status >= 300) {
      let errJson = null;
      try { errJson = JSON.parse(Buffer.from(r.data).toString('utf8')); } catch {}
      const err = new Error((errJson && (errJson.error || errJson.message)) || `TTS ${r.status}`);
      err.statusCode = r.status;
      err.data = errJson || { error: 'TTS 변환 실패' };
      throw err;
    }

    const filename = `${filenamePrefix}_${i + 1}_${Date.now()}.mp3`;
    fs.writeFileSync(path.join(OUTPUT_DIR, filename), Buffer.from(r.data));
    filenames.push(filename);
    chunkUrls.push(`/audio/${filename}`);
    const length = Number(r.headers['x-audio-length'] || 0);
    if (Number.isFinite(length)) audioLength += length;
  }

  return {
    audioUrl: chunkUrls[0] || null,
    audioLength: audioLength || null,
    filename: filenames[0] || null,
    chunkUrls,
    filenames,
    chunks: chunks.length,
  };
}

/* ------------------------------
 * 1) 가용 한국어 보이스 조회 (+Sora 우선)
 * ------------------------------ */
app.get('/api/tts/voices', async (req, res) => {
  try {
    if (!SUPERTONE_API_KEY) return res.status(400).json({ error: 'SUPERTONE_API_KEY가 필요합니다.' });

    let soraVoice = null;
    try {
      const sora = await axios.get(`${SUPERTONE_BASE_URL}/v1/voices/search?name=Sora`, {
        headers: { 'x-sup-api-key': SUPERTONE_API_KEY },
      });
      const list = sora.data?.items || sora.data?.voices || sora.data || [];
      if (Array.isArray(list) && list.length) soraVoice = list[0];
    } catch { /* Sora 없으면 패스 */ }

    const r = await axios.get(`${SUPERTONE_BASE_URL}/v1/voices/search?language=ko`, {
      headers: { 'x-sup-api-key': SUPERTONE_API_KEY },
    });
    let korean = r.data?.items || r.data?.voices || r.data || [];
    if (!Array.isArray(korean)) korean = [];

    if (soraVoice) {
      korean = korean.filter(v => v.voice_id !== soraVoice.voice_id);
      korean = [soraVoice, ...korean].slice(0, 20);
    } else {
      korean = korean.slice(0, 20);
    }

    res.json({ all: korean, korean });
  } catch (e) {
    const { status, data } = safeAxiosError(e);
    res.status(status).json(data);
  }
});

/* ------------------------------
 * 2) 단건 TTS 변환 → 파일 저장 후 URL 반환
 * ------------------------------ */
app.post('/api/tts/convert', async (req, res) => {
  try {
    const { text, voice_id, language = 'ko', style = 'neutral', model = 'sona_speech_1' } = req.body || {};
    if (!text || !voice_id) return res.status(400).json({ error: 'text와 voice_id가 필요합니다.' });
    if (!SUPERTONE_API_KEY) return res.status(400).json({ error: 'SUPERTONE_API_KEY가 필요합니다.' });

    const result = await synthesizeTextToFile({
      text,
      voice_id,
      language,
      style,
      model,
      filenamePrefix: 'tts',
    });
    res.json(result);
  } catch (e) {
    if (e.statusCode) return res.status(e.statusCode).json(e.data || { error: e.message });
    const { status, data } = safeAxiosError(e);
    res.status(status).json(data);
  }
});

/* ------------------------------
 * 3) 동화 페이지 배치 변환 → 각 파일 저장 후 목록 반환
 * ------------------------------ */
app.post('/api/tts/convert-storybook', async (req, res) => {
  try {
    const { pages, voice_id, language = 'ko', style = 'neutral' } = req.body || {};
    if (!Array.isArray(pages) || !pages.length) return res.status(400).json({ error: 'pages 배열이 필요합니다.' });
    if (!voice_id) return res.status(400).json({ error: 'voice_id가 필요합니다.' });
    if (!SUPERTONE_API_KEY) return res.status(400).json({ error: 'SUPERTONE_API_KEY가 필요합니다.' });

    const results = [];
    for (let i = 0; i < pages.length; i++) {
      const page = pages[i] || {};
      const pageNum = page.number ?? page.page ?? (i + 1);
      const text = [page.title, page.text || page.content].filter(Boolean).join('. ');

      try {
        const result = await synthesizeTextToFile({
          text,
          voice_id,
          language,
          style,
          model: 'sona_speech_1',
          filenamePrefix: `storybook_page${pageNum}`,
        });
        results.push({
          page: pageNum,
          success: true,
          ...result,
        });
      } catch (e) {
        results.push({ page: pageNum, success: false, error: e.message });
      }
    }

    res.json({ results, success: results.every(r => r.success) });
  } catch (e) {
    const { status, data } = safeAxiosError(e);
    res.status(status).json(data);
  }
});

/* ------------------------------
 * Saved storybooks
 * ------------------------------ */
app.post('/api/storybooks', async (req, res) => {
  try {
    const storybook = req.body?.storybook || req.body;
    if (!storybook || !Array.isArray(storybook.pages) || storybook.pages.length === 0) {
      return typeJson(res).status(400).json({ error: '저장할 동화책 데이터가 필요합니다.' });
    }

    const title = String(storybook.title || `${storybook.childName || '아이'}의 동화책`).trim();
    const folderBase = sanitizeFolderName(title);
    const { id, dir } = await ensureUniqueDir(SAVED_STORYBOOK_DIR, folderBase);
    const imagesDir = path.join(dir, 'images');
    const audioDir = path.join(dir, 'audio');
    const contentsDir = path.join(dir, 'contents');
    await Promise.all([
      fsp.mkdir(imagesDir, { recursive: true }),
      fsp.mkdir(audioDir, { recursive: true }),
      fsp.mkdir(contentsDir, { recursive: true }),
    ]);

    const savedStorybook = {
      ...storybook,
      id,
      savedAt: new Date().toISOString(),
      pages: [],
    };

    for (let i = 0; i < storybook.pages.length; i++) {
      const page = storybook.pages[i] || {};
      const pageNumber = page.number ?? page.page ?? (i + 1);
      const savedPage = { ...page, number: pageNumber };

      if (page.imageUrl) {
        try {
          const filename = await downloadImageToStorybook(page.imageUrl, imagesDir, pageNumber);
          if (filename) savedPage.imageUrl = `/saved-storybooks/${encodeURIComponent(id)}/images/${encodeURIComponent(filename)}`;
        } catch (err) {
          console.warn(`storybook image save failed page ${pageNumber}:`, err.message);
        }
      }

      const audioUrls = [];
      const inputAudioUrls = [
        ...(Array.isArray(page.chunkUrls) ? page.chunkUrls : []),
        ...(page.audioUrl ? [page.audioUrl] : []),
      ];
      for (const audioUrl of inputAudioUrls) {
        const filename = await copyAudioToStorybook(audioUrl, audioDir).catch(() => null);
        if (filename) audioUrls.push(`/saved-storybooks/${encodeURIComponent(id)}/audio/${encodeURIComponent(filename)}`);
      }
      if (audioUrls.length) {
        savedPage.chunkUrls = audioUrls;
        savedPage.audioUrl = audioUrls[0];
      }

      await fsp.writeFile(
        path.join(contentsDir, `page-${String(pageNumber).padStart(2, '0')}.txt`),
        [savedPage.title, savedPage.content || savedPage.text].filter(Boolean).join('\n\n'),
        'utf8'
      );
      savedStorybook.pages.push(savedPage);
    }

    const metadata = {
      id,
      title: savedStorybook.title,
      childName: savedStorybook.childName || null,
      pageCount: savedStorybook.pages.length,
      savedAt: savedStorybook.savedAt,
    };

    await fsp.writeFile(path.join(contentsDir, 'storybook.json'), JSON.stringify(savedStorybook, null, 2), 'utf8');
    await fsp.writeFile(path.join(contentsDir, 'metadata.json'), JSON.stringify(metadata, null, 2), 'utf8');

    return typeJson(res).json({ ok: true, storybook: savedStorybook, metadata });
  } catch (err) {
    console.error('POST /api/storybooks error:', err.message);
    return typeJson(res).status(500).json({ error: '동화책 저장 실패' });
  }
});

app.get('/api/storybooks', async (req, res) => {
  try {
    await fsp.mkdir(SAVED_STORYBOOK_DIR, { recursive: true });
    const entries = await fsp.readdir(SAVED_STORYBOOK_DIR, { withFileTypes: true });
    const items = [];

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const metadataPath = path.join(SAVED_STORYBOOK_DIR, entry.name, 'contents', 'metadata.json');
      try {
        const metadata = JSON.parse(await fsp.readFile(metadataPath, 'utf8'));
        items.push(metadata);
      } catch (_) {
        items.push({
          id: entry.name,
          title: entry.name,
          childName: null,
          pageCount: null,
          savedAt: null,
        });
      }
    }

    items.sort((a, b) => String(b.savedAt || '').localeCompare(String(a.savedAt || '')));
    return typeJson(res).json({ items });
  } catch (err) {
    console.error('GET /api/storybooks error:', err.message);
    return typeJson(res).status(500).json({ error: '저장된 동화책 목록 조회 실패' });
  }
});

app.get('/api/storybooks/:id', async (req, res) => {
  try {
    const id = safeStorybookId(req.params.id);
    if (!id) return typeJson(res).status(400).json({ error: 'invalid_storybook_id' });

    const filepath = path.join(SAVED_STORYBOOK_DIR, id, 'contents', 'storybook.json');
    const storybook = JSON.parse(await fsp.readFile(filepath, 'utf8'));
    return typeJson(res).json(storybook);
  } catch (err) {
    if (err.code === 'ENOENT') return typeJson(res).status(404).json({ error: 'not_found' });
    console.error('GET /api/storybooks/:id error:', err.message);
    return typeJson(res).status(500).json({ error: '저장된 동화책 조회 실패' });
  }
});

app.post('/api/generate-questions', async (req, res) => {
  try {
    const { storybook, storyText, childAge, childInterests } = req.body || {};
    const finalStoryText = String(storyText || buildStoryText(storybook)).trim();
    if (!finalStoryText) {
      return typeJson(res).status(400).json({ error: '동화 내용이 필요합니다.' });
    }
    if (!OPENAI_API_KEY) {
      return typeJson(res).status(503).json({ error: 'OPENAI_API_KEY가 필요합니다.' });
    }

    const { questionSystemPrompt, questionUserPrompt } = buildQuestionPrompts({
      storyText: finalStoryText,
      childAge: childAge || storybook?.childAge,
      childInterests: childInterests || storybook?.childInterests,
    });

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        Authorization: `Bearer ${OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: OPENAI_TEXT_MODEL,
        messages: [
          { role: 'system', content: questionSystemPrompt },
          { role: 'user', content: questionUserPrompt },
        ],
        temperature: 0.4,
        max_tokens: 3500,
      }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      return typeJson(res).status(response.status).json({
        error: errorData?.error || errorData || { message: 'OpenAI question request failed' },
      });
    }

    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content || '';
    const questions = safeParseStoryJson(content);
    if (!questions || !Array.isArray(questions.questions)) {
      return typeJson(res).status(500).json({ error: '질문 JSON 형식이 올바르지 않습니다.' });
    }

    const storybookId = safeStorybookId(storybook?.id);
    if (storybookId) {
      const contentsDir = path.join(SAVED_STORYBOOK_DIR, storybookId, 'contents');
      const storybookPath = path.join(contentsDir, 'storybook.json');
      const existingStorybook = await fsp.stat(storybookPath).catch(() => null);
      if (existingStorybook?.isFile()) {
        await fsp.writeFile(path.join(contentsDir, 'questions.json'), JSON.stringify(questions, null, 2), 'utf8');
      }
    }

    return typeJson(res).json(questions);
  } catch (err) {
    console.error('POST /api/generate-questions error:', err.message);
    return typeJson(res).status(500).json({ error: '질문 생성 실패' });
  }
});

app.get('/api/storybooks/:id/questions', async (req, res) => {
  try {
    const id = safeStorybookId(req.params.id);
    if (!id) return typeJson(res).status(400).json({ error: 'invalid_storybook_id' });

    const filepath = path.join(SAVED_STORYBOOK_DIR, id, 'contents', 'questions.json');
    const questions = JSON.parse(await fsp.readFile(filepath, 'utf8'));
    return typeJson(res).json(questions);
  } catch (err) {
    if (err.code === 'ENOENT') return typeJson(res).status(404).json({ error: 'not_found' });
    console.error('GET /api/storybooks/:id/questions error:', err.message);
    return typeJson(res).status(500).json({ error: '저장된 질문 조회 실패' });
  }
});

/* ------------------------------
 * API: 질문별 상담자 관찰 메모 저장/조회
 * ------------------------------ */
app.post('/api/storybooks/:id/answers', async (req, res) => {
  try {
    const id = safeStorybookId(req.params.id);
    if (!id) return typeJson(res).status(400).json({ error: 'invalid_storybook_id' });

    const { questionId, category, question, noteText, selectedOption } = req.body || {};
    if (questionId === undefined || questionId === null || questionId === '') {
      return typeJson(res).status(400).json({ error: 'questionId가 필요합니다.' });
    }

    const contentsDir = path.join(SAVED_STORYBOOK_DIR, id, 'contents');
    const storybookPath = path.join(contentsDir, 'storybook.json');
    const exists = await fsp.stat(storybookPath).catch(() => null);
    if (!exists?.isFile()) return typeJson(res).status(404).json({ error: 'not_found' });

    const answersPath = path.join(contentsDir, 'answers.json');
    let answers = [];
    try {
      const parsed = JSON.parse(await fsp.readFile(answersPath, 'utf8'));
      if (Array.isArray(parsed)) answers = parsed;
    } catch (_) {}

    const idx = answers.findIndex((a) => String(a.questionId) === String(questionId));
    const entry = {
      questionId,
      category: category || null,
      question: question || null,
      selectedOption: selectedOption || null,
      noteText: String(noteText || '').trim(),
      updatedAt: new Date().toISOString(),
    };
    if (idx >= 0) answers[idx] = entry; else answers.push(entry);

    await fsp.writeFile(answersPath, JSON.stringify(answers, null, 2), 'utf8');
    return typeJson(res).json({ ok: true, answer: entry });
  } catch (err) {
    console.error('POST /api/storybooks/:id/answers error:', err.message);
    return typeJson(res).status(500).json({ error: '관찰 메모 저장 실패' });
  }
});

app.get('/api/storybooks/:id/answers', async (req, res) => {
  try {
    const id = safeStorybookId(req.params.id);
    if (!id) return typeJson(res).status(400).json({ error: 'invalid_storybook_id' });
    const filepath = path.join(SAVED_STORYBOOK_DIR, id, 'contents', 'answers.json');
    const answers = JSON.parse(await fsp.readFile(filepath, 'utf8'));
    return typeJson(res).json({ answers: Array.isArray(answers) ? answers : [] });
  } catch (err) {
    if (err.code === 'ENOENT') return typeJson(res).json({ answers: [] });
    console.error('GET /api/storybooks/:id/answers error:', err.message);
    return typeJson(res).status(500).json({ error: '관찰 메모 조회 실패' });
  }
});

/* ------------------------------
 * API: 보호자 리포트 생성/조회
 * ------------------------------ */
app.post('/api/storybooks/:id/report', async (req, res) => {
  try {
    const id = safeStorybookId(req.params.id);
    if (!id) return typeJson(res).status(400).json({ error: 'invalid_storybook_id' });
    if (!OPENAI_API_KEY) return typeJson(res).status(503).json({ error: 'OPENAI_API_KEY가 필요합니다.' });

    const contentsDir = path.join(SAVED_STORYBOOK_DIR, id, 'contents');

    const [storybookRaw, questionsRaw, answersRaw] = await Promise.all([
      fsp.readFile(path.join(contentsDir, 'storybook.json'), 'utf8').catch(() => null),
      fsp.readFile(path.join(contentsDir, 'questions.json'), 'utf8').catch(() => null),
      fsp.readFile(path.join(contentsDir, 'answers.json'), 'utf8').catch(() => null),
    ]);

    if (!storybookRaw) return typeJson(res).status(404).json({ error: 'not_found' });
    if (!questionsRaw) {
      return typeJson(res).status(400).json({ error: '먼저 회상 질문을 생성해주세요.' });
    }

    const storybook = JSON.parse(storybookRaw);
    const questionSet = JSON.parse(questionsRaw);
    const answers = answersRaw ? JSON.parse(answersRaw) : [];
    const answerByQuestionId = new Map(
      (Array.isArray(answers) ? answers : []).map((a) => [String(a.questionId), a])
    );
    const questions = Array.isArray(questionSet.questions) ? questionSet.questions : [];

    const items = questions.map((q) => {
      const a = answerByQuestionId.get(String(q.id));
      return {
        category: q.category,
        question: q.question,
        selectedOption: a?.selectedOption || null,
        noteText: a?.noteText || '',
      };
    });

    const hasAnyNote = items.some((it) => it.noteText && it.noteText.trim().length > 0);
    if (!hasAnyNote) {
      return typeJson(res).status(400).json({
        error: '관찰 메모가 하나도 기록되지 않았습니다. 질문에 대한 관찰 내용을 먼저 입력해주세요.',
      });
    }

    const { reportSystemPrompt, reportUserPrompt } = buildReportPrompt({
      storyTitle: storybook.title,
      elderAge: storybook.childAge,
      elderInterests: storybook.childInterests,
      items,
    });

    console.log(`📝 [보호자 리포트 생성 요청] storybookId=${id}, 메모 ${items.filter(it => it.noteText).length}/${items.length}건`);

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        Authorization: `Bearer ${OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: OPENAI_TEXT_MODEL,
        messages: [
          { role: 'system', content: reportSystemPrompt },
          { role: 'user', content: reportUserPrompt },
        ],
        temperature: 0.3,
        max_tokens: 2000,
      }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      console.error('❌ OpenAI 리포트 요청 오류:', JSON.stringify(errorData));
      return typeJson(res).status(response.status).json({
        error: errorData?.error || errorData || { message: 'OpenAI report request failed' },
      });
    }

    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content || '';
    let report;
    try {
      report = safeParseStoryJson(content);
    } catch (_) {
      report = null;
    }
    if (!report || !Array.isArray(report.category_observations)) {
      console.error('❌ 리포트 JSON 파싱 실패. 원문:', content.slice(0, 500));
      return typeJson(res).status(500).json({ error: '리포트 JSON 형식이 올바르지 않습니다.' });
    }

    report.generatedAt = new Date().toISOString();
    await fsp.writeFile(path.join(contentsDir, 'report.json'), JSON.stringify(report, null, 2), 'utf8');
    console.log(`✅ [보호자 리포트 생성 완료] storybookId=${id}`);

    return typeJson(res).json(report);
  } catch (err) {
    console.error('POST /api/storybooks/:id/report error:', err.message);
    return typeJson(res).status(500).json({ error: '보호자 리포트 생성 실패' });
  }
});

app.get('/api/storybooks/:id/report', async (req, res) => {
  try {
    const id = safeStorybookId(req.params.id);
    if (!id) return typeJson(res).status(400).json({ error: 'invalid_storybook_id' });
    const filepath = path.join(SAVED_STORYBOOK_DIR, id, 'contents', 'report.json');
    const report = JSON.parse(await fsp.readFile(filepath, 'utf8'));
    return typeJson(res).json(report);
  } catch (err) {
    if (err.code === 'ENOENT') return typeJson(res).status(404).json({ error: 'not_found' });
    console.error('GET /api/storybooks/:id/report error:', err.message);
    return typeJson(res).status(500).json({ error: '보호자 리포트 조회 실패' });
  }
});

app.post(
  '/api/storybooks/:id/recordings',
  express.raw({
    type: ['audio/webm', 'audio/ogg', 'audio/wav', 'audio/mpeg', 'application/octet-stream'],
    limit: '25mb',
  }),
  async (req, res) => {
    try {
      const id = safeStorybookId(req.params.id);
      if (!id) return typeJson(res).status(400).json({ error: 'invalid_storybook_id' });
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        return typeJson(res).status(400).json({ error: '녹음 파일이 필요합니다.' });
      }

      const storybookPath = path.join(SAVED_STORYBOOK_DIR, id, 'contents', 'storybook.json');
      const existingStorybook = await fsp.stat(storybookPath).catch(() => null);
      if (!existingStorybook?.isFile()) {
        return typeJson(res).status(404).json({ error: 'not_found' });
      }

      const questionId = String(req.query.questionId || 'unknown').replace(/[^0-9A-Za-z_-]/g, '');
      const answersDir = path.join(SAVED_STORYBOOK_DIR, id, 'audio', 'answers');
      await fsp.mkdir(answersDir, { recursive: true });

      const ext = recordingExtensionFromContentType(req.headers['content-type']);
      const filename = `question-${questionId || 'unknown'}-${Date.now()}${ext}`;
      const filepath = path.join(answersDir, filename);
      await fsp.writeFile(filepath, req.body);

      const audioUrl = `/saved-storybooks/${encodeURIComponent(id)}/audio/answers/${encodeURIComponent(filename)}`;
      return typeJson(res).json({ ok: true, filename, audioUrl });
    } catch (err) {
      console.error('POST /api/storybooks/:id/recordings error:', err.message);
      return typeJson(res).status(500).json({ error: '녹음 저장 실패' });
    }
  }
);

/* ------------------------------
 * MySQL (children) configuration (optional)
 * ------------------------------ */
let mysql = null;
try {
  mysql = require('mysql2/promise');
} catch (e) {
  console.warn('mysql2 모듈이 설치되어 있지 않아 DB 기능이 비활성화됩니다. npm install mysql2 로 설치하세요.');
}
const DB_HOST = process.env.DB_HOST;
const DB_PORT = Number(process.env.DB_PORT || 3306);
const DB_USER = process.env.DB_USER;
const DB_PASSWORD = process.env.DB_PASSWORD;
const DB_NAME = process.env.DB_NAME;

let dbPool;
function validateDbConfig() {
  const missing = [];
  if (!DB_HOST) missing.push('DB_HOST');
  if (!DB_USER) missing.push('DB_USER');
  if (!DB_PASSWORD) missing.push('DB_PASSWORD');
  if (!DB_NAME) missing.push('DB_NAME');
  if (missing.length) {
    const err = new Error(`missing_db_config:${missing.join(',')}`);
    err.statusCode = 500;
    throw err;
  }
}

async function getDb() {
  if (!mysql) throw new Error('mysql2_not_installed');
  if (!dbPool) {
    validateDbConfig();
    dbPool = mysql.createPool({
      host: DB_HOST,
      port: DB_PORT,
      user: DB_USER,
      password: DB_PASSWORD,
      database: DB_NAME,
      waitForConnections: true,
      connectionLimit: 5,
      namedPlaceholders: true,
    });
    await ensureChildrenTable(dbPool);
  }
  return dbPool;
}

async function ensureChildrenTable(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS children (
    child_id INT PRIMARY KEY,
    name VARCHAR(50) NOT NULL,
    age INT,
    gender VARCHAR(1),
    guardian_status VARCHAR(32),
    abuse_type VARCHAR(32),
    discovered_at DATE,
    rescued_by VARCHAR(128),
    recovery_stage VARCHAR(32),
    note TEXT,
    created_at DATETIME,
    updated_at DATETIME
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);
}

// DB health check
app.get('/api/db/health', async (req, res) => {
  try {
    const pool = await getDb();
    const [rows] = await pool.query('SELECT 1 AS ok');
    res.json({ ok: true, result: rows[0] });
  } catch (err) {
    if (err.message === 'mysql2_not_installed') {
      return res.status(501).json({ ok: false, error: 'mysql2_not_installed' });
    }
    res.status(500).json({ ok: false, error: err.message });
  }
});

/* ------------------------------
 * Children API routes
 * ------------------------------ */
app.get('/api/children', async (req, res) => {
  try {
    const pool = await getDb();
    const [rows] = await pool.query('SELECT * FROM children ORDER BY updated_at DESC, child_id DESC');
    res.json({ items: rows });
  } catch (err) {
    console.error('GET /api/children error:', err.message);
    if (err.message === 'mysql2_not_installed') return res.status(501).json({ error: 'mysql2_not_installed' });
    res.status(500).json({ error: 'DB 연결 실패' });
  }
});

app.get('/api/children/:id', async (req, res) => {
  try {
    const pool = await getDb();
    const [rows] = await pool.query('SELECT * FROM children WHERE child_id = ?', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ error: 'not_found' });
    res.json(rows[0]);
  } catch (err) {
    console.error('GET /api/children/:id error:', err.message);
    if (err.message === 'mysql2_not_installed') return res.status(501).json({ error: 'mysql2_not_installed' });
    res.status(500).json({ error: 'DB 연결 실패' });
  }
});

app.post('/api/children/bulk', async (req, res) => {
  try {
    const items = Array.isArray(req.body) ? req.body : (req.body.items || []);
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: '배열 형식의 데이터가 필요합니다' });
    }
    const pool = await getDb();
    const sql = `REPLACE INTO children
      (child_id, name, age, gender, guardian_status, abuse_type, discovered_at, rescued_by, recovery_stage, note, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    let ok = 0;
    for (const it of items) {
      try {
        await pool.query(sql, [
          it.child_id,
          it.name,
          it.age,
          it.gender,
          it.guardian_status,
          it.abuse_type,
          it.discovered_at,
          it.rescued_by,
          it.recovery_stage,
          it.note,
          it.created_at,
          it.updated_at,
        ]);
        ok++;
      } catch (e) {
        console.error('bulk item error', it.child_id, e.message);
      }
    }
    res.json({ inserted: ok, total: items.length });
  } catch (err) {
    console.error('POST /api/children/bulk error:', err.message);
    if (err.message === 'mysql2_not_installed') return res.status(501).json({ error: 'mysql2_not_installed' });
    res.status(500).json({ error: 'DB 저장 실패' });
  }
});

/* ------------------------------
 * Abused child API (existing table)
 * ------------------------------ */
app.get('/api/abused-child', async (req, res) => {
  try {
    const pool = await getDb();
    const [rows] = await pool.query('SELECT * FROM abused_child ORDER BY updated_at DESC, child_id DESC');
    res.json({ items: rows });
  } catch (err) {
    console.error('GET /api/abused-child error:', err.message);
    if (err.message === 'mysql2_not_installed') return res.status(501).json({ error: 'mysql2_not_installed' });
    res.status(500).json({ error: 'DB 연결 실패' });
  }
});

app.post('/api/abused-child', async (req, res) => {
  try {
    const b = req.body || {};
    // Basic validation
    const required = ['child_id','name','age','gender','abuse_type','discovered_at'];
    for (const k of required) {
      if (b[k] === undefined || b[k] === null || b[k] === '') {
        return res.status(400).json({ error: `필수 항목 누락: ${k}` });
      }
    }
    const pool = await getDb();
    const sql = `INSERT INTO abused_child
      (child_id, name, age, gender, guardian_status, abuse_type, discovered_at, rescued_by, recovery_stage, note)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        name=VALUES(name), age=VALUES(age), gender=VALUES(gender), guardian_status=VALUES(guardian_status),
        abuse_type=VALUES(abuse_type), discovered_at=VALUES(discovered_at), rescued_by=VALUES(rescued_by),
        recovery_stage=VALUES(recovery_stage), note=VALUES(note)`;
    await pool.query(sql, [
      b.child_id,
      b.name,
      b.age,
      b.gender,
      b.guardian_status || 'none',
      b.abuse_type,
      b.discovered_at,
      b.rescued_by || null,
      b.recovery_stage || 'stable',
      b.note || null,
    ]);
    res.json({ ok: true, child_id: b.child_id });
  } catch (err) {
    console.error('POST /api/abused-child error:', err.message);
    if (err.message === 'mysql2_not_installed') return res.status(501).json({ error: 'mysql2_not_installed' });
    res.status(500).json({ error: 'DB 저장 실패' });
  }
});

app.get('/api/abused-child/:id', async (req, res) => {
  try {
    const pool = await getDb();
    const [rows] = await pool.query('SELECT * FROM abused_child WHERE child_id = ?', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ error: 'not_found' });
    res.json(rows[0]);
  } catch (err) {
    console.error('GET /api/abused-child/:id error:', err.message);
    if (err.message === 'mysql2_not_installed') return res.status(501).json({ error: 'mysql2_not_installed' });
    res.status(500).json({ error: 'DB 연결 실패' });
  }
});


/* ------------------------------
 * Elderly Person API
 * ------------------------------ */
async function ensureElderlyPersonTable(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS elderly_person (
    elderly_id INT PRIMARY KEY,
    name VARCHAR(50) NOT NULL,
    age INT,
    gender VARCHAR(1),
    guardian_status VARCHAR(32),
    hometown VARCHAR(100),
    occupation VARCHAR(100),
    memorable_place VARCHAR(200),
    speech_pattern VARCHAR(200),
    registered_at DATE,
    registered_by VARCHAR(128),
    activity_level VARCHAR(32),
    family_story TEXT,
    note TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);
}

app.post('/api/elderly-person', async (req, res) => {
  try {
    const b = req.body || {};
    const required = ['elderly_id', 'name', 'age', 'gender'];
    for (const k of required) {
      if (b[k] === undefined || b[k] === null || b[k] === '') {
        return res.status(400).json({ error: `필수 항목 누락: ${k}` });
      }
    }

    if (!mysql) {
      return res.status(200).json({ ok: true, elderly_id: b.elderly_id, note: 'DB 없음 - 저장 생략' });
    }

    const pool = await getDb();
    await ensureElderlyPersonTable(pool);

    const sql = `INSERT INTO elderly_person
      (elderly_id, name, age, gender, guardian_status, hometown, occupation,
       memorable_place, speech_pattern, registered_at, registered_by, activity_level, family_story, note)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        name=VALUES(name), age=VALUES(age), gender=VALUES(gender),
        guardian_status=VALUES(guardian_status), hometown=VALUES(hometown),
        occupation=VALUES(occupation), memorable_place=VALUES(memorable_place),
        speech_pattern=VALUES(speech_pattern), registered_at=VALUES(registered_at),
        registered_by=VALUES(registered_by), activity_level=VALUES(activity_level),
        family_story=VALUES(family_story), note=VALUES(note),
        updated_at=CURRENT_TIMESTAMP`;

    await pool.query(sql, [
      b.elderly_id, b.name, b.age, b.gender,
      b.guardian_status || 'none',
      b.hometown || null,
      b.occupation || null,
      b.memorable_place || null,
      b.speech_pattern || null,
      b.registered_at || null,
      b.registered_by || null,
      b.activity_level || 'moderate',
      b.family_story || null,
      b.note || null,
    ]);

    res.json({ ok: true, elderly_id: b.elderly_id });
  } catch (err) {
    console.error('POST /api/elderly-person error:', err.message);
    if (err.message === 'mysql2_not_installed') return res.status(501).json({ error: 'mysql2_not_installed' });
    res.status(500).json({ error: 'DB 저장 실패' });
  }
});

app.get('/api/elderly-person', async (req, res) => {
  try {
    const pool = await getDb();
    const [rows] = await pool.query('SELECT * FROM elderly_person ORDER BY updated_at DESC, elderly_id DESC');
    res.json({ items: rows });
  } catch (err) {
    console.error('GET /api/elderly-person error:', err.message);
    if (err.message === 'mysql2_not_installed') return res.status(501).json({ error: 'mysql2_not_installed' });
    res.status(500).json({ error: 'DB 연결 실패' });
  }
});

app.get('/api/elderly-person/:id', async (req, res) => {
  try {
    const pool = await getDb();
    const [rows] = await pool.query('SELECT * FROM elderly_person WHERE elderly_id = ?', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ error: 'not_found' });
    res.json(rows[0]);
  } catch (err) {
    console.error('GET /api/elderly-person/:id error:', err.message);
    if (err.message === 'mysql2_not_installed') return res.status(501).json({ error: 'mysql2_not_installed' });
    res.status(500).json({ error: 'DB 연결 실패' });
  }
});


/* ------------------------------
 * 서버 시작
 * ------------------------------ */
app.listen(PORT, () => {
  console.log(`🎤 API 서버 http://localhost:${PORT}`);
  console.log(`GET  /`);
  console.log(`POST /api/generate-story`);
  console.log(`POST /api/generate-image`);
  console.log(`GET  /api/tts/voices`);
  console.log(`POST /api/tts/convert`);
  console.log(`POST /api/tts/convert-storybook`);
  console.log(`GET  /audio/*`);
  console.log(`POST /api/elderly-person`);
  console.log(`GET  /api/elderly-person`);
});
