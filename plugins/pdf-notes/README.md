# PDF notes (pdf-notes)

PDF를 **메모 가능한 뷰어**로 여는 플러그인입니다. 표시한 부분과 메모·질문을 AI에게 보냅니다.

## 사용

1. 대화·파일 트리·파일 카드에서 PDF를 누르거나, AI에게 "이 PDF 열어 줘"라고 하면(`pdf_open`) 오른쪽 패널에 열립니다. `Default viewer`로 한 파일만 기본 뷰어로 돌아갈 수 있습니다.
2. `Mark area`로 영역을 드래그하거나 `Select text`로 글자를 고르고 **Add note**를 누릅니다. 페이지 전체 메모는 **Page note**.
3. 메모를 저장(`Save memo`)하거나 바로 **Ask agent**로 질문합니다. 쌓인 메모는 **Send memos**로 한 번에 보냅니다.
4. AI가 처리하면 메모에 `Done`과 한 줄 답이 붙습니다.
5. **선택하고 바로 묻기 (Panel context 플러그인과 함께):** 메모를 쓰지 않아도, 글을 고르거나 영역을 표시하면 입력창 위에 `PDF · p.3 …` 칩이 생깁니다. 일반 채팅으로 물으면 페이지, 영역, 인용문(영역이면 작은 이미지)이 함께 전달됩니다.

`Select text`에서 고른 글(한글 포함)은 페이지 기준 비율 좌표로 저장되므로, 확대·축소해도 강조 표시와 `Add note` 버튼이 같은 글자 위에 남습니다.

## 테스트

- `test/e2e-select.cjs`: 실제 `client.js`와 PDF로 headless Edge에서 글자 드래그 → 선택 추출 → Panel context 전달 → `Ask agent` 질문 → 확대·축소 → `Mark area` 회귀를 확인합니다. Edge, 인터넷(React·pdf.js CDN), `playwright-core`가 필요합니다.
  ```powershell
  $env:NODE_PATH = '<playwright-core가 있는 node_modules>'
  node test/e2e-select.cjs <한글이 들어 있는 PDF>
  ```

![메모 작성](docs/images/pdf-notes-1.png)
*PDF 뷰어 오른쪽 Notes에 메모 #1*

![메모 처리](docs/images/pdf-notes-2.png)
*메모 전달 → AI 답 → 메모에 Done 표시*

## AI 도구

`pdf_open`, `pdf_notes_get`, `pdf_note_resolve`.

확장 지점: 기본 PDF 뷰어 교체(파일 열기 가로채기), 오른쪽 패널 탭, AI 도구, 사용자 명령(`/pdf-sync`), Panel context 연동.
