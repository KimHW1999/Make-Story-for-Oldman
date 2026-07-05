console.log('Supertone TTS script loaded');

class SupertoneTTS {
    constructor() {
        this.apiUrl = 'http://localhost:3001/api/tts';
        try {
            const u = new URL(this.apiUrl, typeof window !== 'undefined' ? window.location.origin : undefined);
            this.ttsOrigin = `${u.protocol}//${u.host}`;
        } catch (e) {
            this.ttsOrigin = '';
        }
        this.voices = [];
        this.selectedVoice = null;
        this.audioElements = {};
        this.currentPageIndex = 0;
        this.currentChunkIndex = 0;
        this.isPlaying = false;
        this.autoNext = true;
    }

    async loadVoices() {
        try {
            const response = await fetch(`${this.apiUrl}/voices`);
            if (!response.ok) throw new Error('TTS voice list request failed');

            const data = await response.json();
            this.voices = data.korean || [];

            if (this.voices.length > 0) {
                const soraVoice = this.voices.find((v) => v.name && v.name.toLowerCase().includes('sora'));
                this.selectedVoice = (soraVoice || this.voices[0]).voice_id;
            }

            return this.voices;
        } catch (error) {
            console.error('Failed to load TTS voices:', error);
            return [];
        }
    }

    async convertText(text, voiceId = null) {
        try {
            const response = await fetch(`${this.apiUrl}/convert`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    text,
                    voice_id: voiceId || this.selectedVoice,
                    language: 'ko',
                    style: 'neutral',
                }),
            });

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                throw new Error(errorData.error || errorData.message || 'TTS conversion failed');
            }

            const data = await response.json();
            return data.chunkUrls && data.chunkUrls.length
                ? data.chunkUrls.map((url) => `${this.ttsOrigin}${url}`)
                : (data.audioUrl ? [`${this.ttsOrigin}${data.audioUrl}`] : []);
        } catch (error) {
            console.error('Failed to convert text to TTS:', error);
            return [];
        }
    }

    async convertStorybook(pages) {
        try {
            const response = await fetch(`${this.apiUrl}/convert-storybook`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    pages,
                    voice_id: this.selectedVoice,
                    language: 'ko',
                    style: 'neutral',
                }),
            });

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                throw new Error(errorData.error || errorData.message || 'Storybook TTS conversion failed');
            }

            const data = await response.json();
            const results = Array.isArray(data.results) ? data.results : [];
            this.audioElements = {};

            results.forEach((result) => {
                if (!result.success) return;
                const chunkUrls = Array.isArray(result.chunkUrls) && result.chunkUrls.length
                    ? result.chunkUrls
                    : (result.audioUrl ? [result.audioUrl] : []);
                const queue = chunkUrls.map((url, index) => {
                    const audio = new Audio(`${this.ttsOrigin}${url}`);
                    audio.addEventListener('ended', () => this.onChunkEnded(result.page, index));
                    return audio;
                });
                if (queue.length > 0) this.audioElements[result.page] = queue;
            });

            return results;
        } catch (error) {
            console.error('Failed to convert storybook to TTS:', error);
            return null;
        }
    }

    playPage(pageNumber) {
        this.stopAll();

        const queue = this.audioElements[pageNumber];
        if (!queue || queue.length === 0) {
            console.error(`No audio queue found for page ${pageNumber}`);
            return;
        }

        this.currentPageIndex = pageNumber - 1;
        this.currentChunkIndex = 0;
        this.isPlaying = true;
        queue[0].play();

        if (window.storybookNavigator) {
            window.storybookNavigator.goToPage(this.currentPageIndex);
        }
    }

    async playAll() {
        this.autoNext = true;

        const storybookData = localStorage.getItem('currentStorybook');
        if (!storybookData) {
            alert('동화책 데이터가 없습니다.');
            return;
        }

        const storybook = JSON.parse(storybookData);
        if (Object.keys(this.audioElements).length === 0) {
            alert('동화책을 음성으로 변환하고 있습니다. 잠시만 기다려 주세요.');
            const results = await this.convertStorybook(storybook.pages);
            if (!results || !results.some((result) => result.success)) {
                alert('TTS 변환에 실패했습니다.');
                return;
            }
        }

        this.playPage(1);
    }

    pause() {
        Object.values(this.audioElements).forEach((queue) => {
            queue.forEach((audio) => audio.pause());
        });
        this.isPlaying = false;
    }

    resume() {
        const pageNumber = this.currentPageIndex + 1;
        const queue = this.audioElements[pageNumber];
        const audio = queue && queue[this.currentChunkIndex];
        if (!audio) return;
        audio.play();
        this.isPlaying = true;
    }

    stopAll() {
        Object.values(this.audioElements).forEach((queue) => {
            queue.forEach((audio) => {
                audio.pause();
                audio.currentTime = 0;
            });
        });
        this.currentChunkIndex = 0;
        this.isPlaying = false;
    }

    onChunkEnded(pageNumber, chunkIndex) {
        const queue = this.audioElements[pageNumber] || [];
        const nextChunkIndex = chunkIndex + 1;
        if (queue[nextChunkIndex]) {
            this.currentChunkIndex = nextChunkIndex;
            queue[nextChunkIndex].play();
            return;
        }
        this.onAudioEnded(pageNumber);
    }

    onAudioEnded(pageNumber) {
        this.currentChunkIndex = 0;
        if (!this.autoNext) {
            this.isPlaying = false;
            return;
        }

        const nextPage = pageNumber + 1;
        const nextQueue = this.audioElements[nextPage];
        if (nextQueue && nextQueue.length > 0) {
            setTimeout(() => this.playPage(nextPage), CONFIG.TIMING.TTS_AUTO_NEXT_DELAY);
        } else {
            this.isPlaying = false;
        }
    }

    setVoice(voiceId) {
        this.selectedVoice = voiceId;
        this.audioElements = {};
    }
}

let supertoneTTS = null;

document.addEventListener('DOMContentLoaded', async function () {
    supertoneTTS = new SupertoneTTS();
    await supertoneTTS.loadVoices();
    setupSupertoneTTSControls();

    document.addEventListener('storybook-loaded', function (e) {
        const storybook = e.detail.storybook;
        supertoneTTS.pages = storybook.pages;
    });
});

function setupSupertoneTTSControls() {
    const playAllBtn = document.getElementById('tts-play-all');
    if (playAllBtn) {
        playAllBtn.addEventListener('click', () => {
            supertoneTTS.playAll();
        });
    }

    const playPauseBtn = document.getElementById('tts-play-pause');
    if (playPauseBtn) {
        playPauseBtn.addEventListener('click', () => {
            if (supertoneTTS.isPlaying) {
                supertoneTTS.pause();
            } else {
                supertoneTTS.resume();
            }
        });
    }

    const stopBtn = document.getElementById('tts-stop');
    if (stopBtn) {
        stopBtn.addEventListener('click', () => {
            supertoneTTS.stopAll();
        });
    }

    const prevBtn = document.getElementById('tts-prev');
    if (prevBtn) {
        prevBtn.addEventListener('click', () => {
            const prevPage = Math.max(1, supertoneTTS.currentPageIndex);
            supertoneTTS.playPage(prevPage);
        });
    }

    const nextBtn = document.getElementById('tts-next');
    if (nextBtn) {
        nextBtn.addEventListener('click', () => {
            const pageNumbers = Object.keys(supertoneTTS.audioElements)
                .map((value) => Number(value))
                .filter((value) => Number.isFinite(value))
                .sort((a, b) => a - b);
            const lastPage = pageNumbers.length ? pageNumbers[pageNumbers.length - 1] : 1;
            const nextPage = Math.min(lastPage, supertoneTTS.currentPageIndex + 2);
            supertoneTTS.playPage(nextPage);
        });
    }

    const voiceSelect = document.getElementById('tts-voice');
    if (voiceSelect && supertoneTTS.voices.length > 0) {
        voiceSelect.innerHTML = '';
        supertoneTTS.voices.forEach((voice) => {
            const option = document.createElement('option');
            option.value = voice.voice_id;
            option.textContent = voice.name || voice.voice_id;
            if (voice.voice_id === supertoneTTS.selectedVoice) {
                option.selected = true;
            }
            voiceSelect.appendChild(option);
        });

        voiceSelect.addEventListener('change', (e) => {
            supertoneTTS.setVoice(e.target.value);
        });
    }
}
