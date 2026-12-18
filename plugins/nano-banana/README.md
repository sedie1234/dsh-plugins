# Nano Banana (nano-banana)

Google **Gemini 이미지 모델(Nano Banana)**로 이미지를 만들고 고치는 플러그인입니다. 발표 자료용 그림, 일러스트, 사진풍 이미지, 글자가 정확히 들어가야 하는 이미지(한글 포함), 기존 이미지 수정, 여러 참고 이미지 합성에 씁니다.

구조도(아키텍처, 흐름, 블록도)는 고칠 수 있는 draw.io로 그리는 것이 기본입니다(`diagram` 스킬). 이 플러그인은 "그림"이 필요할 때 씁니다.

## 사용

1. **Settings → Nano Banana (Gemini)**에서 Google API 키를 넣고 **Test**를 누릅니다. 키는 [Google AI Studio](https://aistudio.google.com/apikey)에서 받습니다.
   - 키를 JSON 파일로 관리한다면 AI에게 "`<파일 경로>`의 `google.api_key`로 Nano Banana 키를 가져와 줘"라고 하면 `nano_banana_key_import`가 그 칸만 읽어 저장합니다. 키 값은 대화나 AI에게 보이지 않습니다.
2. 대화에서 요청합니다.
   - "발표 표지용 16:9 이미지 만들어 줘. 반도체 칩 위로 빛이 흐르는 느낌, 제목 자리는 비워 두고"
   - "이 사진에서 배경만 흰색으로 바꿔 줘" (이미지를 첨부하거나 파일 경로를 줌)
   - "이 두 이미지를 합쳐서 제품이 회의실 테이블 위에 있는 장면으로"
3. 결과는 `~/.dsh/plugins/nano-banana/images/`에 저장되고, 대화 모델이 이미지를 볼 수 있으면 대화창에도 보입니다. `save_to`(예: `figures`)를 주면 작업 폴더로 복사합니다.
4. 마음에 들 때까지 "방금 이미지에서 색만 파란색으로"처럼 이어서 고칩니다. 앞 결과가 참고 이미지로 다시 들어갑니다.

## 도구

| 도구 | 하는 일 |
|---|---|
| `nano_banana_generate` | 이미지 생성·수정. `prompt`, `reference_images`(DSH 이미지 참조), `image_paths`(로컬 파일), `aspect_ratio`, `size`(1K·2K·4K·8K), `count`(1~4), `model`, `save_to` |
| `nano_banana_status` | 키 저장 여부, 기본 모델·크기, (`check: true`) 이 키로 쓸 수 있는 이미지 모델 |
| `nano_banana_key_import` | JSON 파일의 한 칸에서 키를 읽어 저장 (값은 보여 주지 않음) |

스킬 `nano-banana`가 언제 무엇을 쓰는지와 프롬프트 쓰는 법을 안내합니다.

## 모델

기본은 `gemini-nano-banana-2.1`이고 Settings에서 바꿀 수 있습니다. **Test**를 누르면 그 키로 실제 쓸 수 있는 이미지 모델 목록이 나옵니다.

| 모델 | 특징 |
|---|---|
| `gemini-nano-banana-2.1` (Nano Banana 2.1) | 기본값. 1K~4K, 참고 이미지 최대 14장 |
| `gemini-nano-banana-3` (Nano Banana 3) | 최고 품질, 최대 8K. **결제가 켜진 키 필요** |
| `gemini-3.1-flash-lite-image` (Nano Banana 2 Lite) | 가장 빠르고 저렴, 1K |
| `gemini-3.1-flash-image`, `gemini-2.5-flash-image` | 이전 세대 |

출처: Google Gemini cookbook `quickstarts/Get_Started_Nano_Banana.ipynb`, `googleapis/js-genai`의 `ImageConfig`(aspectRatio, imageSize).

## 비용과 한계

- 호출마다 내 Google 계정으로 비용이 청구됩니다. 크기가 클수록(2K→4K→8K), `count`가 많을수록 비쌉니다. 요금은 Google의 Gemini API 가격 페이지에서 확인하세요.
- 결과 이미지에는 Google의 보이지 않는 SynthID 워터마크가 들어갑니다.
- 안전 필터에 걸리면 이미지가 나오지 않고 이유를 알려 줍니다. 같은 프롬프트로 반복하지 말고 표현을 바꾸세요.
- 4K·8K는 생성에 몇 분 걸릴 수 있습니다(제한 시간 10분).
- 인터넷 연결이 필요합니다(`generativelanguage.googleapis.com`).

## 보안

- 키는 DSH 자격 증명 저장소에만 둡니다(없으면 이 PC의 비공개 파일, 저장소가 생기면 자동으로 옮김).
- 요청할 때 `x-goog-api-key` 헤더로만 보내고 주소(URL)에 넣지 않습니다. 오류 메시지와 도구 결과에서는 키 모양의 문자열을 모두 가립니다.
- 설정 화면의 키 입력칸은 저장만 하고 다시 보여 주지 않습니다.

확장 지점: AI 도구(이미지 결과를 대화에 첨부), 설정 화면(Settings 섹션), 자격 증명 저장소, 스킬(`nano-banana`), 플러그인 전용 웹 경로.
