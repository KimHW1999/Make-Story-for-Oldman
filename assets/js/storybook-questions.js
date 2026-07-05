let currentQuestionStorybook = null;
let activeRecorder = null;
let activeChunks = [];
let activeQuestionId = null;

document.addEventListener('storybook-loaded', function (event) {
  currentQuestionStorybook = event.detail.storybook;
  const panel = document.getElementById('storybookQuestionsPanel');
  const list = document.getElementById('storybookQuestionsList');
  if (panel) panel.style.display = 'none';
  if (list) list.innerHTML = '';
});

document.addEventListener('DOMContentLoaded', function () {
  const button = document.getElementById('questionStartButton');
  if (button) {
    button.addEventListener('click', loadOrGenerateQuestions);
  }
});

async function loadOrGenerateQuestions() {
  const storybook = currentQuestionStorybook || getCurrentStorybookFromStorage();
  if (!storybook) {
    alert('먼저 동화책을 불러와 주세요.');
    return;
  }

  const panel = document.getElementById('storybookQuestionsPanel');
  const list = document.getElementById('storybookQuestionsList');
  const notice = document.getElementById('questionNotice');
  if (!panel || !list) return;

  panel.style.display = 'block';
  list.textContent = '질문을 준비하는 중입니다...';
  if (notice) notice.textContent = '';

  try {
    let questionSet = null;
    if (storybook.id) {
      questionSet = await fetchSavedQuestions(storybook.id);
    }
    if (!questionSet) {
      questionSet = await generateQuestions(storybook);
    }
    renderQuestions(questionSet, storybook);
    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (error) {
    console.error('Question flow failed:', error);
    list.textContent = '질문을 불러오지 못했습니다.';
  }
}

function getCurrentStorybookFromStorage() {
  try {
    return JSON.parse(localStorage.getItem('currentStorybook') || 'null');
  } catch (_) {
    return null;
  }
}

async function fetchSavedQuestions(storybookId) {
  const response = await fetch(`${CONFIG.API.BASE_URL}/storybooks/${encodeURIComponent(storybookId)}/questions`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('저장된 질문을 불러오지 못했습니다.');
  return response.json();
}

async function generateQuestions(storybook) {
  const response = await fetch(`${CONFIG.API.BASE_URL}/generate-questions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ storybook }),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error?.message || data.error || '질문 생성에 실패했습니다.');
  }
  return response.json();
}

function renderQuestions(questionSet, storybook) {
  const list = document.getElementById('storybookQuestionsList');
  const notice = document.getElementById('questionNotice');
  const questions = Array.isArray(questionSet.questions) ? questionSet.questions : [];

  if (notice) {
    notice.textContent = questionSet.assessment_notice || '이 질문은 진단이 아니라 이야기 이해와 정서 반응을 돕기 위한 보조 질문입니다.';
  }
  list.innerHTML = '';

  const hasImages = questions.some(q => q.realistic_image_prompt);

  // 이미지 로딩 진행 표시 (이미지 있을 때만)
  let progressEl = null;
  if (hasImages) {
    progressEl = document.createElement('p');
    progressEl.id = 'questionImageProgress';
    progressEl.style.cssText = 'text-align:center; font-size:0.9em; color:#888; margin-bottom:1em;';
    progressEl.textContent = `회상 이미지 생성 중... (0 / ${questions.length})`;
    list.appendChild(progressEl);
  }

  const imgContainers = [];
  const cardRefs = [];

  questions.forEach((question, index) => {
    const card = document.createElement('section');
    card.style.borderTop = '1px solid rgba(0,0,0,0.12)';
    card.style.padding = '1.25em 0';

    // 실사화 이미지 플레이스홀더 (질문 제목 위)
    if (question.realistic_image_prompt) {
      const imgWrap = document.createElement('div');
      imgWrap.className = 'question-image-container';
      imgWrap.style.cssText = [
        'margin-bottom:0.85em',
        'min-height:90px',
        'background:rgba(0,0,0,0.04)',
        'border-radius:8px',
        'display:flex',
        'align-items:center',
        'justify-content:center',
        'font-size:0.85em',
        'color:#aaa',
        'overflow:hidden',
      ].join(';');
      imgWrap.textContent = '이미지 준비 중...';
      card.appendChild(imgWrap);
      imgContainers.push({ el: imgWrap, prompt: question.realistic_image_prompt, index });
    }

    const title = document.createElement('h4');
    title.textContent = `${index + 1}. ${question.question}`;
    title.style.marginBottom = '0.5em';
    card.appendChild(title);

    const meta = document.createElement('p');
    meta.style.marginBottom = '0.75em';
    meta.style.opacity = '0.75';
    meta.textContent = `${question.category || 'question'} · ${question.question_type || 'open_ended'}`;
    card.appendChild(meta);

    const optionInputs = [];
    if (Array.isArray(question.options) && question.options.length > 0) {
      const options = document.createElement('div');
      options.style.display = 'grid';
      options.style.gap = '0.35em';
      question.options.forEach((option) => {
        const label = document.createElement('label');
        label.style.display = 'flex';
        label.style.gap = '0.5em';
        label.style.alignItems = 'center';
        const input = document.createElement('input');
        input.type = 'radio';
        input.name = `question-${question.id || index + 1}`;
        input.value = option;
        input.addEventListener('change', () => persistCurrentAnswer());
        const span = document.createElement('span');
        span.textContent = option;
        label.appendChild(input);
        label.appendChild(span);
        options.appendChild(label);
        optionInputs.push(input);
      });
      card.appendChild(options);
    }

    const answer = document.createElement('textarea');
    answer.rows = 3;
    answer.placeholder = '어르신의 말, 표정, 행동, 상담자의 관찰을 간단히 적어두세요.';
    answer.style.marginTop = '0.75em';
    card.appendChild(answer);

    const noteStatus = document.createElement('span');
    noteStatus.style.cssText = 'font-size:0.85em; opacity:0.7; display:block; margin-top:0.25em;';
    card.appendChild(noteStatus);

    function persistCurrentAnswer() {
      const selected = optionInputs.find((input) => input.checked);
      saveAnswerNote({
        storybookId: storybook.id,
        question,
        index,
        noteText: answer.value,
        selectedOption: selected ? selected.value : null,
        statusEl: noteStatus,
      });
    }
    answer.addEventListener('blur', () => persistCurrentAnswer());

    cardRefs[index] = { answerEl: answer, optionInputs };

    const helper = document.createElement('p');
    helper.style.fontSize = '0.9em';
    helper.style.opacity = '0.8';
    helper.textContent = [
      question.gentle_follow_up ? `추가 질문: ${question.gentle_follow_up}` : '',
      question.caution ? `주의: ${question.caution}` : '',
    ].filter(Boolean).join(' / ');
    card.appendChild(helper);

    const controls = document.createElement('div');
    controls.style.display = 'flex';
    controls.style.flexWrap = 'wrap';
    controls.style.gap = '0.5em';
    controls.style.alignItems = 'center';

    const startButton = document.createElement('button');
    startButton.type = 'button';
    startButton.className = 'button small';
    startButton.textContent = '녹음 시작';

    const stopButton = document.createElement('button');
    stopButton.type = 'button';
    stopButton.className = 'button small';
    stopButton.textContent = '녹음 종료';
    stopButton.disabled = true;

    const status = document.createElement('span');
    status.textContent = '녹음 대기';
    status.style.fontSize = '0.9em';

    startButton.addEventListener('click', () => startQuestionRecording({
      storybook,
      question,
      startButton,
      stopButton,
      status,
    }));
    stopButton.addEventListener('click', stopQuestionRecording);

    controls.appendChild(startButton);
    controls.appendChild(stopButton);
    controls.appendChild(status);
    card.appendChild(controls);

    list.appendChild(card);
  });

  if (imgContainers.length > 0) {
    loadQuestionImages(imgContainers, progressEl);
  }

  renderCaregiverReportSection(list, storybook, questions);
  if (storybook.id) {
    loadSavedAnswers(storybook.id, questions, cardRefs);
    loadExistingReport(storybook.id);
  }
}

/* ------------------------------
 * 보호자 관찰 메모 저장 & 보호자 리포트
 * ------------------------------ */
function renderCaregiverReportSection(list, storybook, questions) {
  const wrap = document.createElement('section');
  wrap.id = 'caregiverReportSection';
  wrap.style.cssText = 'border-top: 1px solid rgba(0,0,0,0.12); padding: 1.5em 0; margin-top: 0.5em;';

  const title = document.createElement('h4');
  title.textContent = '보호자 리포트';
  wrap.appendChild(title);

  const desc = document.createElement('p');
  desc.style.cssText = 'font-size:0.9em; opacity:0.8; margin-bottom:0.75em;';
  desc.textContent = '위 질문들에 적어둔 관찰 메모를 바탕으로 보호자·돌봄 인력이 참고할 관찰 리포트를 만듭니다. (의료 진단이 아닌 관찰 보조 자료입니다.)';
  wrap.appendChild(desc);

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button primary small';
  button.textContent = '보호자 리포트 만들기';
  wrap.appendChild(button);

  const status = document.createElement('span');
  status.style.cssText = 'font-size:0.9em; margin-left:0.75em;';
  wrap.appendChild(status);

  const result = document.createElement('div');
  result.id = 'caregiverReportResult';
  result.style.marginTop = '1em';
  wrap.appendChild(result);

  button.addEventListener('click', () => generateCaregiverReport(storybook.id, result, status));

  list.appendChild(wrap);
}

async function saveAnswerNote({ storybookId, question, index, noteText, selectedOption, statusEl }) {
  if (!storybookId) {
    if (statusEl) statusEl.textContent = '저장된 동화책에서만 메모가 저장됩니다.';
    return;
  }
  try {
    const response = await fetch(`${CONFIG.API.BASE_URL}/storybooks/${encodeURIComponent(storybookId)}/answers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        questionId: question.id ?? index + 1,
        category: question.category,
        question: question.question,
        noteText,
        selectedOption,
      }),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    if (statusEl) {
      statusEl.textContent = '메모 저장됨';
      setTimeout(() => { if (statusEl) statusEl.textContent = ''; }, 2000);
    }
  } catch (error) {
    console.error('관찰 메모 저장 실패:', error);
    if (statusEl) statusEl.textContent = '저장 실패 (다시 시도해주세요)';
  }
}

async function loadSavedAnswers(storybookId, questions, cardRefs) {
  try {
    const response = await fetch(`${CONFIG.API.BASE_URL}/storybooks/${encodeURIComponent(storybookId)}/answers`);
    if (!response.ok) return;
    const data = await response.json();
    const answers = Array.isArray(data.answers) ? data.answers : [];
    if (!answers.length) return;
    const byId = new Map(answers.map((a) => [String(a.questionId), a]));
    questions.forEach((question, index) => {
      const saved = byId.get(String(question.id ?? index + 1));
      const refs = cardRefs[index];
      if (!saved || !refs) return;
      if (saved.noteText) refs.answerEl.value = saved.noteText;
      if (saved.selectedOption && Array.isArray(refs.optionInputs)) {
        const match = refs.optionInputs.find((input) => input.value === saved.selectedOption);
        if (match) match.checked = true;
      }
    });
  } catch (error) {
    console.error('저장된 관찰 메모 조회 실패:', error);
  }
}

async function generateCaregiverReport(storybookId, resultEl, statusEl) {
  if (!storybookId) {
    alert('보호자 리포트는 저장된 동화책에서만 만들 수 있습니다.');
    return;
  }
  statusEl.textContent = '보호자 리포트를 만드는 중입니다...';
  resultEl.innerHTML = '';
  try {
    const response = await fetch(`${CONFIG.API.BASE_URL}/storybooks/${encodeURIComponent(storybookId)}/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      statusEl.textContent = (data?.error?.message || data?.error || '리포트 생성에 실패했습니다.');
      return;
    }
    statusEl.textContent = '';
    renderCaregiverReport(data, resultEl);
  } catch (error) {
    console.error('보호자 리포트 생성 실패:', error);
    statusEl.textContent = '리포트 생성 중 오류가 발생했습니다.';
  }
}

async function loadExistingReport(storybookId) {
  const result = document.getElementById('caregiverReportResult');
  if (!result) return;
  try {
    const response = await fetch(`${CONFIG.API.BASE_URL}/storybooks/${encodeURIComponent(storybookId)}/report`);
    if (!response.ok) return;
    const report = await response.json();
    renderCaregiverReport(report, result);
  } catch (_) {
    // 아직 생성된 리포트가 없으면 조용히 무시
  }
}

function renderCaregiverReport(report, resultEl) {
  resultEl.innerHTML = '';

  const notice = document.createElement('p');
  notice.style.cssText = 'font-style:italic; opacity:0.75; margin-bottom:0.85em;';
  notice.textContent = report.report_notice || '이 리포트는 의료 진단이 아닌 관찰 보조 자료입니다.';
  resultEl.appendChild(notice);

  if (report.session_summary) {
    const summary = document.createElement('p');
    summary.style.marginBottom = '0.85em';
    summary.textContent = report.session_summary;
    resultEl.appendChild(summary);
  }

  if (report.engagement_level) {
    const engagement = document.createElement('p');
    engagement.style.cssText = 'font-weight:600; margin-bottom:0.85em;';
    engagement.textContent = `참여도: ${report.engagement_level}` + (report.engagement_note ? ` — ${report.engagement_note}` : '');
    resultEl.appendChild(engagement);
  }

  const grid = document.createElement('div');
  grid.style.cssText = 'display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:1em;';
  (report.category_observations || []).forEach((cat) => {
    const box = document.createElement('div');
    box.style.cssText = 'border:1px solid rgba(0,0,0,0.12); border-radius:8px; padding:0.85em;';
    const label = document.createElement('h5');
    label.style.marginBottom = '0.4em';
    label.textContent = cat.label || cat.category;
    box.appendChild(label);
    const obs = document.createElement('p');
    obs.style.fontSize = '0.9em';
    obs.textContent = cat.observation || '';
    box.appendChild(obs);
    if (cat.notable_quote) {
      const quote = document.createElement('p');
      quote.style.cssText = 'font-size:0.85em; font-style:italic; opacity:0.8; margin-top:0.4em;';
      quote.textContent = `"${cat.notable_quote}"`;
      box.appendChild(quote);
    }
    grid.appendChild(box);
  });
  resultEl.appendChild(grid);

  if (Array.isArray(report.recommended_followup) && report.recommended_followup.length) {
    const followupTitle = document.createElement('h5');
    followupTitle.style.marginTop = '1em';
    followupTitle.textContent = '다음에 시도해볼 수 있는 것';
    resultEl.appendChild(followupTitle);
    const ul = document.createElement('ul');
    report.recommended_followup.forEach((tip) => {
      const li = document.createElement('li');
      li.textContent = tip;
      ul.appendChild(li);
    });
    resultEl.appendChild(ul);
  }
}

async function loadQuestionImages(imgContainers, progressEl) {
  const total = imgContainers.length;
  let done = 0;

  console.log(`\n====== [질문 이미지 로드 시작] 총 ${total}개 ======`);

  for (const { el, prompt, index } of imgContainers) {
    console.log(`\n--- 질문 ${index + 1} 이미지 요청 ---`);
    console.log('[→ 서버] realistic_image_prompt 타입:', typeof prompt);
    console.log('[→ 서버] realistic_image_prompt 전체:\n', prompt);
    console.log('[→ 서버] 전송 body:', JSON.stringify({ prompt }));

    try {
      const response = await fetch(`${CONFIG.API.BASE_URL}/generate-image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ prompt }),
      });

      console.log(`[← 서버] 응답 status: ${response.status} ${response.statusText}`);

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        console.error(`[← 서버] 오류 응답:`, errData);
        throw new Error(`HTTP ${response.status}: ${errData?.error?.message || JSON.stringify(errData)}`);
      }

      const data = await response.json();
      console.log('[← 서버] 응답 키:', Object.keys(data));
      console.log('[← 서버] imageUrl 존재:', Boolean(data.imageUrl));
      if (data.imageUrl) {
        console.log('[← 서버] imageUrl 앞 80자:', data.imageUrl.substring(0, 80));
      }

      if (data.imageUrl) {
        const img = document.createElement('img');
        img.src = data.imageUrl;
        img.alt = `질문 ${index + 1} 회상 이미지`;
        img.style.cssText = 'width:100%; display:block; border-radius:8px;';
        el.textContent = '';
        el.style.minHeight = '';
        el.style.background = '';
        el.style.display = 'block';
        el.appendChild(img);
        console.log(`✅ 질문 ${index + 1} 이미지 렌더링 완료`);
      } else {
        el.style.display = 'none';
        console.warn(`⚠️ 질문 ${index + 1}: imageUrl 없음, 플레이스홀더 숨김`);
      }
    } catch (err) {
      console.error(`❌ 질문 ${index + 1} 이미지 생성 실패:`, err.message);
      el.style.display = 'none';
    }

    done++;
    if (progressEl) {
      if (done < total) {
        progressEl.textContent = `회상 이미지 생성 중... (${done} / ${total})`;
      } else {
        progressEl.textContent = `회상 이미지 생성 완료 (${done} / ${total})`;
        setTimeout(() => { if (progressEl.parentNode) progressEl.parentNode.removeChild(progressEl); }, 2000);
      }
    }

    if (done < total) {
      const delay = CONFIG.TIMING.DALLE_DELAY || 5000;
      console.log(`⏳ 다음 요청까지 ${delay / 1000}초 대기...`);
      await new Promise(r => setTimeout(r, delay));
    }
  }

  console.log(`\n====== [질문 이미지 로드 종료] ${done}/${total} 완료 ======\n`);
}

async function startQuestionRecording({ storybook, question, startButton, stopButton, status }) {
  if (!storybook.id) {
    alert('녹음을 저장하려면 저장된 동화책을 먼저 불러와야 합니다.');
    return;
  }
  if (activeRecorder && activeRecorder.state === 'recording') {
    alert('이미 녹음 중입니다. 먼저 녹음을 종료해 주세요.');
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    activeChunks = [];
    activeQuestionId = question.id || Date.now();
    activeRecorder = new MediaRecorder(stream);

    activeRecorder.addEventListener('dataavailable', (event) => {
      if (event.data && event.data.size > 0) activeChunks.push(event.data);
    });

    activeRecorder.addEventListener('stop', async () => {
      startButton.disabled = false;
      stopButton.disabled = true;
      status.textContent = '녹음 저장 중...';
      stream.getTracks().forEach((track) => track.stop());

      const blob = new Blob(activeChunks, { type: activeRecorder.mimeType || 'audio/webm' });
      const result = await uploadQuestionRecording(storybook.id, activeQuestionId, blob);
      status.textContent = result?.audioUrl ? '녹음 저장 완료' : '녹음 저장 실패';
      if (result?.audioUrl) {
        const audio = document.createElement('audio');
        audio.controls = true;
        audio.src = result.audioUrl;
        status.parentElement.appendChild(audio);
      }
    });

    activeRecorder.start();
    startButton.disabled = true;
    stopButton.disabled = false;
    status.textContent = '녹음 중...';
  } catch (error) {
    console.error('Recording start failed:', error);
    status.textContent = '마이크 사용을 시작하지 못했습니다.';
  }
}

function stopQuestionRecording() {
  if (activeRecorder && activeRecorder.state === 'recording') {
    activeRecorder.stop();
  }
}

async function uploadQuestionRecording(storybookId, questionId, blob) {
  try {
    const response = await fetch(
      `${CONFIG.API.BASE_URL}/storybooks/${encodeURIComponent(storybookId)}/recordings?questionId=${encodeURIComponent(questionId)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': blob.type || 'audio/webm' },
        body: blob,
      }
    );
    if (!response.ok) throw new Error('녹음 저장에 실패했습니다.');
    return response.json();
  } catch (error) {
    console.error('Recording upload failed:', error);
    return null;
  }
}
