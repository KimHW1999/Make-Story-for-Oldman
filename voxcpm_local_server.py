#!/usr/bin/env python3
"""
로컬 VoxCPM TTS 서버
Express.js와 유사한 API를 제공하여 기존 프런트엔드와 호환
"""

from flask import Flask, request, jsonify, send_file
from flask_cors import CORS
import io
import tempfile
import os
from pathlib import Path
import soundfile as sf
from voxcpm import VoxCPM
import traceback

app = Flask(__name__)
CORS(app)

# 전역 모델 변수
model = None

def load_model():
    """VoxCPM 모델 로드"""
    global model
    if model is None:
        print("VoxCPM 모델 로딩 중...")
        try:
            model = VoxCPM.from_pretrained(
                "openbmb/VoxCPM2",
                load_denoiser=False,
            )
            print("✓ VoxCPM 모델 로드 완료")
        except Exception as e:
            print(f"✗ 모델 로드 실패: {e}")
            raise
    return model

@app.route('/api/tts/voices', methods=['GET'])
def get_voices():
    """사용 가능한 음성 목록 반환 (호환성용)"""
    try:
        voices = [
            {
                "voice_id": "voxcpm_korean_male",
                "name": "한국어 남성 (VoxCPM)",
                "language": "ko",
                "gender": "male",
                "age": "adult"
            },
            {
                "voice_id": "voxcpm_korean_female",
                "name": "한국어 여성 (VoxCPM)",
                "language": "ko",
                "gender": "female",
                "age": "adult"
            }
        ]
        return jsonify({"all": voices, "korean": voices})
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.route('/api/tts/convert', methods=['POST'])
def convert_text():
    """텍스트를 음성으로 변환"""
    try:
        data = request.get_json()
        text = data.get('text', '')
        voice_id = data.get('voice_id', 'voxcpm_korean_male')

        if not text:
            return jsonify({"error": "text 파라미터가 필요합니다"}), 400

        print(f"TTS 변환 요청: {text[:50]}...")

        # 모델 로드
        tts_model = load_model()

        # 음성 생성
        wav = tts_model.generate(
            text=text,
            cfg_value=2.0,
            inference_timesteps=10,
        )

        # 임시 파일로 저장
        with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as temp_file:
            temp_path = temp_file.name
            sf.write(temp_path, wav, tts_model.tts_model.sample_rate)

        # 파일 정보
        file_size = os.path.getsize(temp_path)
        sample_rate = tts_model.tts_model.sample_rate
        duration = len(wav) / sample_rate

        print(f"✓ 오디오 생성 완료: {file_size} bytes, {duration:.2f}초")
        # 파일 전송 후 삭제
        response = send_file(
            temp_path,
            mimetype='audio/wav',
            as_attachment=True,
            download_name='tts_output.wav'
        )

        # 응답 후 파일 삭제
        @response.call_on_close
        def cleanup():
            try:
                os.unlink(temp_path)
            except:
                pass

        return response

    except Exception as e:
        print(f"TTS 변환 오류: {e}")
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500

@app.route('/api/tts/convert-storybook', methods=['POST'])
def convert_storybook():
    """동화책 페이지들을 음성으로 변환"""
    try:
        data = request.get_json()
        pages = data.get('pages', [])
        voice_id = data.get('voice_id', 'voxcpm_korean_male')

        if not pages:
            return jsonify({"error": "pages 배열이 필요합니다"}), 400

        print(f"동화책 변환 요청: {len(pages)} 페이지")

        # 모델 로드
        tts_model = load_model()

        results = []
        audio_files = []

        for i, page in enumerate(pages):
            try:
                page_num = page.get('number', i + 1)
                title = page.get('title', '')
                content = page.get('content', '')

                # 제목과 내용 결합
                text = f"{title}. {content}".strip()

                if not text:
                    results.append({
                        "page": page_num,
                        "success": False,
                        "error": "텍스트가 비어있음"
                    })
                    continue

                print(f"페이지 {page_num} 변환 중: {text[:30]}...")

                # 음성 생성
                wav = tts_model.generate(
                    text=text,
                    cfg_value=2.0,
                    inference_timesteps=10,
                )

                # 임시 파일로 저장
                with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as temp_file:
                    temp_path = temp_file.name
                    sf.write(temp_path, wav, tts_model.tts_model.sample_rate)

                audio_files.append(temp_path)
                file_size = os.path.getsize(temp_path)
                duration = len(wav) / tts_model.tts_model.sample_rate

                results.append({
                    "page": page_num,
                    "success": True,
                    "audioUrl": f"/audio/temp_page_{page_num}.wav",
                    "filename": f"temp_page_{page_num}.wav",
                    "duration": round(duration, 2)
                })

            except Exception as e:
                results.append({
                    "page": page_num,
                    "success": False,
                    "error": str(e)
                })

        success_count = sum(1 for r in results if r.get('success'))
        print(f"✓ 변환 완료: {success_count}/{len(pages)} 페이지 성공")

        return jsonify({
            "results": results,
            "success": success_count == len(pages),
            "total_pages": len(pages),
            "successful_pages": success_count
        })

    except Exception as e:
        print(f"동화책 변환 오류: {e}")
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500

@app.route('/health', methods=['GET'])
def health_check():
    """헬스 체크"""
    return jsonify({
        "status": "ok",
        "message": "VoxCPM Local TTS Server is running",
        "model_loaded": model is not None
    })

if __name__ == '__main__':
    print("=" * 80)
    print("로컬 VoxCPM TTS 서버 시작")
    print("=" * 80)

    # 모델 미리 로드
    try:
        load_model()
    except Exception as e:
        print(f"모델 로드 실패: {e}")
        print("서버는 시작되지만 TTS 요청이 실패할 수 있습니다.")

    app.run(host='0.0.0.0', port=3001, debug=False, threaded=True)