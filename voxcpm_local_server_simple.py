#!/usr/bin/env python3
"""
로컬 VoxCPM TTS 서버 (간소화 버전)
기존 Supertone API와 호환되는 인터페이스 제공
"""

from flask import Flask, request, jsonify, send_file
from flask_cors import CORS
import subprocess
import os
from pathlib import Path

app = Flask(__name__)
CORS(app)

VOXCPM_SCRIPT = Path(__file__).parent / "voxcpm_test" / "test_voxcpm.py"
AUDIO_OUTPUT_DIR = Path(__file__).parent / "audio_output"
AUDIO_OUTPUT_DIR.mkdir(exist_ok=True)

@app.route('/api/tts/voices', methods=['GET'])
def get_voices():
    """사용 가능한 음성 목록 반환"""
    voices = [
        {
            "voice_id": "voxcpm_korean_male",
            "name": "한국어 남성 (VoxCPM)",
            "language": "ko",
            "gender": "male",
            "age": "adult"
        }
    ]
    return jsonify({"all": voices, "korean": voices})

@app.route('/api/tts/convert', methods=['POST'])
def convert_text():
    """텍스트를 음성으로 변환"""
    try:
        data = request.get_json()
        text = data.get('text', '')

        if not text:
            return jsonify({"error": "text 파라미터가 필요합니다"}), 400

        print(f"TTS 변환 요청: {text[:50]}...")

        # 고유한 파일명 생성
        output_file = AUDIO_OUTPUT_DIR / f"tts_{hash(text)}.wav"

        # VoxCPM 스크립트 실행 (가상환경 사용)
        venv_python = VOXCPM_SCRIPT.parent / ".venv" / "Scripts" / "python.exe"
        cmd = [str(venv_python), str(VOXCPM_SCRIPT)]

        # 환경변수로 텍스트와 출력 파일 전달
        env = os.environ.copy()
        env['VOXCPM_TEXT'] = text
        env['VOXCPM_OUTPUT'] = str(output_file)

        result = subprocess.run(cmd, capture_output=True, text=True,
                              cwd=VOXCPM_SCRIPT.parent, env=env)

        if result.returncode != 0:
            print(f"VoxCPM 실행 실패: {result.stderr}")
            return jsonify({"error": f"VoxCPM 실행 실패: {result.stderr}"}), 500

        if not output_file.exists():
            return jsonify({"error": "오디오 파일이 생성되지 않았습니다"}), 500

        print(f"✓ 오디오 생성 완료: {output_file}")

        # 파일 전송
        return send_file(
            str(output_file),
            mimetype='audio/wav',
            as_attachment=True,
            download_name='tts_output.wav'
        )

    except Exception as e:
        print(f"TTS 변환 오류: {e}")
        return jsonify({"error": str(e)}), 500

@app.route('/api/tts/convert-storybook', methods=['POST'])
def convert_storybook():
    """동화책 페이지들을 음성으로 변환"""
    try:
        data = request.get_json()
        pages = data.get('pages', [])

        if not pages:
            return jsonify({"error": "pages 배열이 필요합니다"}), 400

        print(f"동화책 변환 요청: {len(pages)} 페이지")

        results = []

        for i, page in enumerate(pages):
            page_num = page.get('number', i + 1)
            title = page.get('title', '')
            content = page.get('content', '')
            text = f"{title}. {content}".strip()

            if not text:
                results.append({
                    "page": page_num,
                    "success": False,
                    "error": "텍스트가 비어있음"
                })
                continue

            print(f"페이지 {page_num} 변환 중: {text[:30]}...")

            output_file = AUDIO_OUTPUT_DIR / f"storybook_page_{page_num}.wav"
            venv_python = VOXCPM_SCRIPT.parent / ".venv" / "Scripts" / "python.exe"
            cmd = [str(venv_python), str(VOXCPM_SCRIPT)]

            env = os.environ.copy()
            env['VOXCPM_TEXT'] = text
            env['VOXCPM_OUTPUT'] = str(output_file)

            result = subprocess.run(cmd, capture_output=True, text=True,
                                  cwd=VOXCPM_SCRIPT.parent, env=env)

            if result.returncode != 0 or not output_file.exists():
                results.append({
                    "page": page_num,
                    "success": False,
                    "error": f"변환 실패: {result.stderr}"
                })
                continue

            results.append({
                "page": page_num,
                "success": True,
                "audioUrl": f"/audio/storybook_page_{page_num}.wav",
                "filename": f"storybook_page_{page_num}.wav"
            })

        success_count = sum(1 for r in results if r.get('success'))
        print(f"✓ 변환 완료: {success_count}/{len(pages)} 페이지 성공")

        return jsonify({
            "results": results,
            "success": success_count == len(pages)
        })

    except Exception as e:
        print(f"동화책 변환 오류: {e}")
        return jsonify({"error": str(e)}), 500

@app.route('/audio/<filename>', methods=['GET'])
def get_audio(filename):
    """오디오 파일 서빙"""
    file_path = AUDIO_OUTPUT_DIR / filename
    if file_path.exists():
        return send_file(str(file_path), mimetype='audio/wav')
    else:
        return jsonify({"error": "파일을 찾을 수 없습니다"}), 404

@app.route('/health', methods=['GET'])
def health_check():
    """헬스 체크"""
    return jsonify({
        "status": "ok",
        "message": "VoxCPM Local TTS Server is running"
    })

if __name__ == '__main__':
    print("=" * 80)
    print("로컬 VoxCPM TTS 서버 시작")
    print("=" * 80)
    print(f"VoxCPM 스크립트 경로: {VOXCPM_SCRIPT}")
    print(f"오디오 출력 디렉토리: {AUDIO_OUTPUT_DIR}")

    app.run(host='0.0.0.0', port=3001, debug=False, threaded=True)