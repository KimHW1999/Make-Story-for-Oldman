// Display storybook on generic.html
document.addEventListener('DOMContentLoaded', function () {
  setupSavedStorybookReplay();
  loadAndDisplayStorybook();
});

function loadAndDisplayStorybook() {
  const storybookData = localStorage.getItem('currentStorybook');

  if (!storybookData) {
    document.getElementById('storybookTitle').style.display = 'none';
    document.getElementById('storybookSubtitle').style.display = 'none';
    document.getElementById('noStoryMessage').style.display = 'block';
    return;
  }

  try {
    renderStorybook(JSON.parse(storybookData));
  } catch (error) {
    console.error('Error loading storybook:', error);
    document.getElementById('storybookTitle').textContent = '오류 발생';
    document.getElementById('storybookSubtitle').textContent = '동화책을 불러오는 중 오류가 발생했습니다.';
    document.getElementById('storybookContent').innerHTML = `
      <p style="text-align: center; padding: 2em 0;">
        동화책을 불러올 수 없습니다. 다시 시도해주세요.
      </p>
    `;
  }
}

function renderStorybook(storybook) {
  document.getElementById('storybookTitle').style.display = '';
  document.getElementById('storybookSubtitle').style.display = '';
  document.getElementById('noStoryMessage').style.display = 'none';

  document.getElementById('storybookTitle').textContent = storybook.title || '동화책';
  document.getElementById('storybookSubtitle').textContent = `${storybook.childName || '아이'}를 위한 회복 동화`;

  const contentContainer = document.getElementById('storybookContent');
  contentContainer.innerHTML = '';

  const oldIndicator = document.getElementById('page-indicator');
  if (oldIndicator) oldIndicator.remove();

  storybook.pages.forEach((page, index) => {
    const pageElement = createPageElement(page, index);
    contentContainer.appendChild(pageElement);

    if (index < storybook.pages.length - 1) {
      const separator = document.createElement('hr');
      separator.style.margin = '3em 0';
      separator.style.border = '0';
      separator.style.borderTop = '2px solid rgba(255,255,255,0.1)';
      contentContainer.appendChild(separator);
    }
  });

  document.getElementById('storybookNavigation').style.display = 'block';
  document.getElementById('tts-controls').style.display = 'block';

  document.dispatchEvent(new CustomEvent('storybook-loaded', { detail: { storybook } }));
  console.log('Storybook loaded event dispatched');
}

function setupSavedStorybookReplay() {
  const toggles = [
    document.getElementById('storybookReplayToggle'),
    document.getElementById('noStoryReplayToggle'),
  ].filter(Boolean);

  toggles.forEach((button) => {
    button.addEventListener('click', async () => {
      const panel = document.getElementById('savedStorybooksPanel');
      if (!panel) return;
      const willShow = panel.style.display === 'none' || !panel.style.display;
      panel.style.display = willShow ? 'block' : 'none';
      if (willShow) await loadSavedStorybooks();
    });
  });
}

async function loadSavedStorybooks() {
  const listEl = document.getElementById('savedStorybooksList');
  if (!listEl) return;
  listEl.textContent = '저장된 동화책을 불러오는 중입니다...';

  try {
    const response = await fetch(`${CONFIG.API.BASE_URL}/storybooks`);
    if (!response.ok) throw new Error('목록을 불러오지 못했습니다.');

    const data = await response.json();
    const items = Array.isArray(data.items) ? data.items : [];
    if (!items.length) {
      listEl.textContent = '저장된 동화책이 없습니다.';
      return;
    }

    listEl.innerHTML = '';
    items.forEach((item) => {
      const row = document.createElement('div');
      row.style.display = 'flex';
      row.style.justifyContent = 'space-between';
      row.style.gap = '1em';
      row.style.alignItems = 'center';
      row.style.borderTop = '1px solid rgba(0,0,0,0.12)';
      row.style.padding = '0.9em 0';

      const info = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = item.title || item.id;
      const meta = document.createElement('div');
      meta.style.fontSize = '0.9em';
      meta.style.opacity = '0.75';
      meta.textContent = [
        item.pageCount ? `${item.pageCount}페이지` : '',
        item.savedAt ? new Date(item.savedAt).toLocaleString() : '',
      ].filter(Boolean).join(' · ');
      info.appendChild(title);
      info.appendChild(meta);

      const openButton = document.createElement('button');
      openButton.type = 'button';
      openButton.className = 'button small';
      openButton.textContent = '열기';
      openButton.addEventListener('click', () => openSavedStorybook(item.id));

      row.appendChild(info);
      row.appendChild(openButton);
      listEl.appendChild(row);
    });
  } catch (error) {
    console.error('Saved storybook list failed:', error);
    listEl.textContent = '저장된 동화책 목록을 불러오지 못했습니다.';
  }
}

async function openSavedStorybook(id) {
  try {
    const response = await fetch(`${CONFIG.API.BASE_URL}/storybooks/${encodeURIComponent(id)}`);
    if (!response.ok) throw new Error('동화책을 불러오지 못했습니다.');

    const storybook = await response.json();
    localStorage.setItem('currentStorybook', JSON.stringify(storybook));
    renderStorybook(storybook);

    const panel = document.getElementById('savedStorybooksPanel');
    if (panel) panel.style.display = 'none';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (error) {
    console.error('Open saved storybook failed:', error);
    alert(error.message);
  }
}

function createPageElement(page, index) {
  const pageDiv = document.createElement('div');
  pageDiv.className = 'storybook-page';
  pageDiv.style.marginBottom = '2em';

  const pageBadge = document.createElement('span');
  pageBadge.className = 'date';
  pageBadge.textContent = `페이지 ${page.number || index + 1}`;
  pageBadge.style.display = 'inline-block';
  pageBadge.style.marginBottom = '1em';

  let pageTitle = null;
  if (index === 0) {
    pageTitle = document.createElement('h2');
    pageTitle.textContent = page.title || '';
    pageTitle.style.marginBottom = '1.5em';
  }

  const imageContainer = document.createElement('div');
  imageContainer.className = 'image main';
  imageContainer.style.marginBottom = '2em';
  imageContainer.style.maxWidth = '800px';
  imageContainer.style.margin = '0 auto 2em auto';
  imageContainer.style.textAlign = 'center';

  if (page.imageUrl) {
    const pageImage = document.createElement('img');
    pageImage.src = page.imageUrl;
    pageImage.alt = page.title || `페이지 ${page.number || index + 1}`;
    pageImage.style.borderRadius = '8px';
    pageImage.onerror = function () {
      this.src = 'images/pic01.jpg';
    };
    imageContainer.appendChild(pageImage);
  } else {
    imageContainer.style.display = 'none';
  }

  const pageContent = document.createElement('div');
  pageContent.className = 'storybook-text';

  const content = page.content || page.text || '';
  const paragraphs = content.split('\n\n').filter((p) => p.trim().length > 0);
  paragraphs.forEach((paragraphText) => {
    const paragraph = document.createElement('p');
    paragraph.textContent = paragraphText.trim();
    paragraph.style.fontSize = '1.1em';
    paragraph.style.lineHeight = '1.8';
    paragraph.style.marginBottom = '1em';
    pageContent.appendChild(paragraph);
  });

  pageDiv.appendChild(pageBadge);
  if (pageTitle) pageDiv.appendChild(pageTitle);
  if (page.imageUrl) pageDiv.appendChild(imageContainer);
  pageDiv.appendChild(pageContent);

  return pageDiv;
}

function printStorybook() {
  const navigation = document.getElementById('storybookNavigation');
  const originalDisplay = navigation.style.display;
  navigation.style.display = 'none';
  window.print();
  navigation.style.display = originalDisplay;
}

const printStyles = document.createElement('style');
printStyles.textContent = `
  @media print {
    #nav, #footer, #copyright, #storybookNavigation, #savedStorybooksPanel {
      display: none !important;
    }

    .storybook-page {
      page-break-inside: avoid;
      page-break-after: always;
    }

    .image.main img {
      max-width: 100%;
      height: auto;
    }

    body {
      font-size: 12pt;
      line-height: 1.6;
    }

    h1, h2 {
      color: #000;
    }

    p {
      color: #333;
    }
  }
`;
document.head.appendChild(printStyles);
