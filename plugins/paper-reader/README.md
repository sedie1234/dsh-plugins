# 논문 읽기 (paper-reader)

논문을 **찾아오거나 직접 넣으면**, 에이전트가 나눠 읽고 공식 코드·관련 자료를 찾아서 **개요 → 기존 문제 → 핵심 아이디어 → 결과 → 결론·한계 → 관련 자료** 순서로 짧게 설명하는 플러그인입니다. 방법은 draw.io 그림으로, 논문 그림과 함께 보여 주고, 요약과 PDF를 오른쪽 패널에 나란히 엽니다.

이미 설치한 다른 플러그인을 그대로 씁니다.

| 플러그인 | 이 플러그인에서의 역할 |
|---|---|
| Diagram canvas (`diagram_set`, `diagram` 스킬) | 방법·구조 그림, 기존 방식과 제안 방식 비교, 학습·추론 흐름 |
| HTML·Markdown 문서 (`doc_open`, `doc_patch`) | `summary.md`를 Document 탭에 열고, 선택한 부분을 물어보거나 고치기 |
| PDF notes (`pdf_open`) | 원문 PDF를 옆에 열고, 글·영역을 선택해 질문 |
| Panel context | 위 패널에서 고른 것을 다음 질문에 자동으로 붙이기 |
| Append (`append_add`) | 공식 코드 저장소를 달아서 README와 모델 코드를 읽기 |
| Graph view (`graph_set`) | 관련 연구·인용 관계가 아주 많을 때만 |

## 사용

1. 대화에서 요청합니다.
   - 찾기: "Attention Is All You Need 논문 설명해 줘", "최근 speculative decoding 논문 찾아 줘"
   - 넣기: "arXiv 1706.03762 읽어 줘", DOI, PDF 주소, 내 PC의 PDF 경로(작업 폴더 기준 상대 경로도 됨). 대화창에 끌어 놓은 PDF는 에이전트에게 파일 경로가 보일 때 그 경로로 가져옵니다(아직 확인하지 않음). 안 되면 파일을 작업 폴더에 두고 경로를 알려 주세요.
   - `/paper <제목·번호>`로 스킬을 바로 불러도 됩니다.
2. 제목이나 주제만 주면 후보 목록(제목, 저자, 연도, 학회, 인용 수, 공개 PDF 여부)을 보여 주고 고르게 합니다. 정확한 제목이면 바로 가져옵니다.
3. 에이전트가 본문을 섹션별로 읽고, 그림·표와 공식 코드를 찾은 뒤 `papers/<id>/summary.md`를 씁니다.
4. 요약은 Document 탭, 원문은 PDF 탭, 구조 그림은 Diagram 탭에 열립니다. 문장이나 그림, 도형을 골라 "이건 무슨 뜻이야?"처럼 이어서 물으면 됩니다.

## 작업 폴더에 남는 것

```
papers/<id>/
├── paper.pdf        원문
├── paper.md         본문 (arXiv HTML 또는 PDF 텍스트를 Markdown으로)
├── pages.json       페이지별 PDF 텍스트
├── meta.json        제목·저자·연도·학회·초록·식별자·주소
├── figures.json     그림·표 목록 (캡션, 페이지, 이미지 파일)
├── figures/         그림 이미지
├── related.json     코드·프로젝트 페이지·데이터셋·참고·인용 논문
├── diagrams/*.drawio  에이전트가 그린 draw.io 그림
└── summary.md       한국어 요약
```

`<id>`는 `저자성연도-제목단어` 형태입니다(예: `vaswani2017-attention-all-you-need`). 제목에 영문이 없으면 파일 이름을 씁니다.

## AI 도구

- `paper_search`: Semantic Scholar, arXiv, OpenAlex를 함께 검색하고 같은 논문을 하나로 합칩니다. 한 곳이 막혀도 나머지 결과를 보여 줍니다.
- `paper_fetch`: arXiv 번호·주소, DOI, Semantic Scholar·OpenAlex id·주소, PDF 주소, 논문 소개 페이지, 내 PC의 PDF 경로를 받습니다.
  - 공개(open access) PDF만 받습니다. 로그인이나 결제가 필요한 PDF는 받지 않고, 파일을 직접 달라고 안내합니다.
  - 본문은 arXiv HTML이 있으면 그것을 씁니다(섹션, 수식 LaTeX, 그림·표 캡션, 참고문헌이 깔끔함). 없으면 PDF 텍스트를 페이지 표시와 함께 씁니다.
- `paper_read`: 섹션 이름, 페이지 범위, 검색어로 나눠 읽습니다. 긴 부분은 잘라서 주고 이어 읽을 위치를 알려 줍니다.
- `paper_figures`: 그림·표 목록과 캡션, 페이지, 저장된 이미지 경로
- `paper_related`: 코드 저장소를 공식일 가능성 순으로 정렬하고 근거를 붙입니다. 같이 찾는 것은 프로젝트 페이지, 데이터셋·모델, 많이 인용된 참고 논문과 이 논문을 인용한 논문이에요.
  - 근거: Hugging Face 논문 페이지의 저장소 연결, 초록·본문의 링크, 방법 이름과 같은 저장소 이름, 저자 이름, 저장소 설명·README의 arXiv 번호, GitHub 별 수
  - PyTorch, transformers처럼 도구로 인용된 범용 라이브러리는 뒤로 보냅니다.
  - 저장소를 자동으로 받지는 않습니다. 에이전트가 `append_add`로 달자고 제안합니다.
- `paper_list`: 작업 폴더의 논문 목록과 상태(본문, 요약, 관련 자료, 그림 수)
- `paper_key_import`: 선택 사항. Semantic Scholar API 키를 JSON 파일에서 가져와 DSH 자격 증명 저장소에 넣습니다. 키 값은 화면이나 AI에게 보이지 않습니다.

`paper` 스킬이 위 순서와 요약 형식, 그림 사용 규칙을 안내합니다.
- 숫자와 주장은 논문에서만 가져오고, 추측은 "(추론)"으로 표시합니다.
- 공식 코드가 없으면 지어내지 않고 "공식 코드 없음"이라고 씁니다.

## 출처와 제한

| 출처 | 쓰는 곳 | 제한 |
|---|---|---|
| arXiv API (`export.arxiv.org`) | 검색, 메타데이터 | 3초에 1번으로 맞춰 보냅니다. 몰리면 429가 오고 잠시 뒤 다시 시도합니다. |
| arXiv HTML·PDF (`arxiv.org`) | 본문, 그림, PDF | 오래된 논문이나 변환에 실패한 논문은 HTML이 없어 PDF 텍스트를 씁니다. |
| Semantic Scholar | 검색, 메타데이터, 참고·인용 논문 | 키 없이 쓰면 공용 한도를 나눠 써서 자주 429가 납니다. 그때는 다른 출처로 채우고, 필요하면 무료 API 키를 `paper_key_import`로 넣으세요. |
| OpenAlex | 검색, 메타데이터, 공개 PDF 위치 | 키 필요 없음 |
| Hugging Face 논문 API | 공식 저장소·프로젝트 페이지 | 최근 논문 위주로 등록돼 있습니다. |
| GitHub API | 저장소 별 수·설명·README | 로그인 없이 시간당 60회. 한 번에 상위 후보 6개만 확인합니다. |

- **PDF 텍스트:** DSH에 들어 있는 Python과 pypdf로 뽑습니다(`lib/pdf_extract.py`). 다른 Python을 쓰려면 환경 변수 `PAPER_READER_PYTHON`을 지정하세요.
- **PDF 텍스트의 한계:** 2단 편집이나 수식은 읽는 순서가 섞일 수 있어서, 요약할 때 의심스러운 부분은 원문 PDF로 확인하게 안내합니다. 스캔본(이미지 PDF)은 글자를 읽지 못합니다.
- **그림:** arXiv HTML의 그림(PNG·SVG)을 받습니다. HTML이 없으면 PDF에 들어 있는 그림 이미지를 같은 페이지의 캡션과 짝지어 씁니다. 벡터로만 그려진 그림은 이미지가 없을 수 있습니다.
- **표:** HTML 표의 여러 줄 머리글이나 병합 칸이 Markdown으로 옮길 때 어긋날 수 있습니다. 결과 수치는 원문 표와 대조하게 안내합니다.
- **draw.io 그림:** 내보내기 도구가 없어서, `summary.md`에는 그림 이미지 대신 `.drawio` 파일 링크를 넣고 Diagram 탭에 열어 둡니다.

## 테스트

```powershell
node --test plugins/paper-reader/test/paper-reader.test.mjs
```

네트워크 없이 도는 단위 테스트 12개입니다. 다루는 것은 아래와 같고, 마지막 하나는 실제 pypdf로 작은 PDF를 읽습니다.
- 주소·번호 해석, 출처별 응답 해석과 합치기, 한 출처가 막혔을 때의 대체
- HTML·PDF 본문 변환, 나눠 읽기, 저장소 순위
- 경로 제한, 키 가리기, 가짜 네트워크로 가져오기 전체 흐름

확장 지점: AI 도구(`paper_*`), 스킬(`paper`), 도구 안내문(guidance), 자격 증명 저장소(선택적 Semantic Scholar 키). 다른 플러그인의 도구(draw.io, Document, PDF notes, Append, Graph)는 스킬 안에서 조합해 씁니다.
