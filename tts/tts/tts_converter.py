#!/usr/bin/env python3
"""
수퍼톤 API를 사용하여 텍스트를 음성으로 변환하는 스크립트
"""

import requests
import json
import os
from pathlib import Path

# API 설정
API_KEY = "08012564720e07f5bbecd45fc25221ed"
BASE_URL = "https://supertoneapi.com"

def get_available_voices():
    """
    사용 가능한 음성 목록을 조회합니다.

    Returns:
        list: 음성 정보 목록
    """
    url = f"{BASE_URL}/v1/voices"
    headers = {
        "x-sup-api-key": API_KEY,
        "Content-Type": "application/json"
    }

    try:
        response = requests.get(url, headers=headers)
        response.raise_for_status()

        data = response.json()
        voices = data.get('voices', [])

        print(f"\n사용 가능한 음성 목록 ({len(voices)}개):")
        print("-" * 80)
        for voice in voices[:10]:  # 처음 10개만 출력
            print(f"ID: {voice.get('voice_id')}")
            print(f"이름: {voice.get('name')}")
            print(f"성별: {voice.get('gender')}, 연령대: {voice.get('age')}")
            print(f"언어: {voice.get('language')}")
            print(f"스타일: {', '.join(voice.get('styles', []))}")
            print("-" * 80)

        return voices

    except requests.exceptions.RequestException as e:
        print(f"음성 목록 조회 실패: {e}")
        return []


def text_to_speech(text, voice_id, language="ko", style="neutral", model="sona_speech_1", output_file="output.wav"):
    """
    텍스트를 음성으로 변환합니다.

    Args:
        text (str): 변환할 텍스트
        voice_id (str): 사용할 음성 ID
        language (str): 언어 코드 (기본값: "ko")
        style (str): 음성 스타일 (기본값: "neutral")
        model (str): 사용할 모델 (기본값: "sona_speech_1")
        output_file (str): 출력 파일 경로 (기본값: "output.wav")

    Returns:
        bool: 성공 여부
    """
    url = f"{BASE_URL}/v1/text-to-speech/{voice_id}"
    headers = {
        "x-sup-api-key": API_KEY,
        "Content-Type": "application/json"
    }

    payload = {
        "text": text,
        "language": language,
        "style": style,
        "model": model
    }

    try:
        print(f"\n음성 합성 중...")
        print(f"텍스트: {text[:50]}..." if len(text) > 50 else f"텍스트: {text}")
        print(f"음성 ID: {voice_id}")
        print(f"언어: {language}, 스타일: {style}")

        response = requests.post(url, headers=headers, json=payload, stream=True)
        response.raise_for_status()

        # 오디오 길이 정보
        audio_length = response.headers.get('X-Audio-Length', 'Unknown')
        print(f"생성된 오디오 길이: {audio_length}초")

        # WAV 파일로 저장
        with open(output_file, 'wb') as f:
            for chunk in response.iter_content(chunk_size=8192):
                f.write(chunk)

        print(f"✓ 음성 파일 저장 완료: {output_file}")
        return True

    except requests.exceptions.RequestException as e:
        print(f"✗ 음성 변환 실패: {e}")
        if hasattr(e.response, 'text'):
            print(f"에러 상세: {e.response.text}")
        return False


def convert_scenario_file(input_file, voice_id, output_dir="output", language="ko", style="neutral"):
    """
    시나리오 파일을 읽어서 음성으로 변환합니다.

    Args:
        input_file (str): 입력 텍스트 파일 경로
        voice_id (str): 사용할 음성 ID
        output_dir (str): 출력 디렉토리 (기본값: "output")
        language (str): 언어 코드 (기본값: "ko")
        style (str): 음성 스타일 (기본값: "neutral")
    """
    try:
        # 출력 디렉토리 생성
        Path(output_dir).mkdir(parents=True, exist_ok=True)

        # 시나리오 파일 읽기
        with open(input_file, 'r', encoding='utf-8') as f:
            content = f.read().strip()

        if not content:
            print("시나리오 파일이 비어있습니다.")
            return

        # 전체 시나리오를 하나의 음성 파일로 변환
        input_filename = Path(input_file).stem
        output_file = os.path.join(output_dir, f"{input_filename}.wav")

        success = text_to_speech(
            text=content,
            voice_id=voice_id,
            language=language,
            style=style,
            output_file=output_file
        )

        if success:
            print(f"\n✓ 시나리오 변환 완료!")
            print(f"입력 파일: {input_file}")
            print(f"출력 파일: {output_file}")

    except FileNotFoundError:
        print(f"파일을 찾을 수 없습니다: {input_file}")
    except Exception as e:
        print(f"시나리오 변환 중 오류 발생: {e}")


def main():
    """
    메인 함수
    """
    print("=" * 80)
    print("수퍼톤 API TTS 변환기")
    print("=" * 80)

    # 1. 사용 가능한 음성 목록 조회
    voices = get_available_voices()

    if not voices:
        print("음성 목록을 가져올 수 없습니다. API 키를 확인해주세요.")
        return

    # 2. 기본 음성 ID 설정 (첫 번째 한국어 음성 사용)
    default_voice_id = None
    for voice in voices:
        if voice.get('language') == 'ko':
            default_voice_id = voice.get('voice_id')
            print(f"\n기본 음성 선택: {voice.get('name')} ({default_voice_id})")
            break

    if not default_voice_id and voices:
        default_voice_id = voices[0].get('voice_id')
        print(f"\n기본 음성 선택: {voices[0].get('name')} ({default_voice_id})")

    # 3. 시나리오 파일 변환
    scenario_file = "시나리오.txt"
    if os.path.exists(scenario_file):
        print(f"\n시나리오 파일 발견: {scenario_file}")
        convert_scenario_file(
            input_file=scenario_file,
            voice_id=default_voice_id,
            output_dir="output",
            language="ko",
            style="neutral"
        )
    else:
        print(f"\n시나리오 파일을 찾을 수 없습니다: {scenario_file}")

        # 테스트 예제
        print("\n테스트 예제 실행...")
        test_text = "안녕하세요, 수퍼톤 API를 사용한 음성 합성 테스트입니다."
        text_to_speech(
            text=test_text,
            voice_id=default_voice_id,
            output_file="test_output.wav"
        )


if __name__ == "__main__":
    main()
