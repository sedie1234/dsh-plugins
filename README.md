# dsh-plugins

DeepSeek Harness(DSH) 데스크톱에 추가해서 쓰는 플러그인 모음입니다. 각 폴더가 그대로 설치할 수 있는 DSH 번들입니다.

- 대상: DeepSeek Harness `0.3.0-rc.x` 이상 (Windows 데스크톱에서 사용·검증)
- 라이선스: MIT ([LICENSE](LICENSE)). 포함된 draw.io 웹앱은 Apache-2.0입니다.

## 플러그인

[Chat Math](plugins/chat-math)는 AI가 대화창에서 분수와 긴 수식을 LaTeX로 쓰도록 안내합니다. `/chat-math`로 이전 수식을 다시 요청할 수 있습니다.

| 폴더 | 이름 | 하는 일 |
|---|---|---|
| [`plugins/codex-harness`](plugins/codex-harness) | Codex harness | 모델 선택에 "Codex harness"를 추가합니다. 고르면 대화를 진짜 Codex CLI(app-server)가 자기 프롬프트·도구·샌드박스로 처리하고, 명령·파일 수정은 카드로, 승인은 DSH 승인 창으로 보입니다. Codex가 DSH 도구(다이어그램, PDF, Graph, Append, SSH 읽기 등)를 부르면 일반 DSH 도구 호출로 실행됩니다. Settings → Codex harness에서 로그인합니다. |
| [`plugins/append-sources`](plugins/append-sources) | Append | 세션에 참고 자료를 답니다: 로컬 폴더, Git 저장소(주소만 붙여 넣으면 브랜치·폴더를 읽어 이 PC에 받아 둠, Gitea 저장소는 Gitea Git 접속정보로 자동 로그인), SSH 호스트의 폴더(읽기 전용). 입력창 위 `+ Append`와 오른쪽 패널 `Appended` 탭에서 관리·열람하고, AI에게는 읽을 위치와 `ssh_ls`/`ssh_read`/`ssh_find`/`ssh_grep` 도구가 주어집니다. |
| [`plugins/panel-context`](plugins/panel-context) | Panel context | 오른쪽 패널에서 고른 것(Diagram 도형·영역, Graph 노드, PDF 글·영역, Appended 파일)을 입력창 위 칩으로 보여 주고, 다음 일반 메시지와 함께 AI에게 전달합니다. "이건 뭐야?"처럼 이름 없이 물을 수 있습니다. ×로 한 번만 빼기, 설정에서 켜고 끄기. `panel_selection_get` 도구. |
| [`plugins/drawio-canvas`](plugins/drawio-canvas) | Diagram canvas | **구조 시각화의 기본 도구.** 오른쪽 패널의 draw.io 편집기(플러그인에 포함, 인터넷 불필요). 구조가 들어가는 답은 AI가 요청 없이도 draw.io로 그립니다(`diagram` 스킬, `/diagram`). `diagram_patch`로 일부만 고치며(사용자 편집 보존, 버전 확인), 사용자가 그린 도형은 펜 색으로 구분돼 "사용자의 표시"로 전달됩니다. 편집기에서 고른 도형·연결선·영역을 Panel context로 일반 채팅에 보내고, "Ask about shapes"도 그대로 씁니다. |
| [`plugins/pdf-notes`](plugins/pdf-notes) | PDF notes | PDF를 메모 가능한 뷰어로 엽니다. 영역이나 텍스트를 표시하고 메모·질문을 AI에게 보냅니다(표시 부분 이미지 포함). 고른 글·영역은 Panel context로 일반 채팅에도 붙습니다. |
| [`plugins/graph-view`](plugins/graph-view) | Graph view | 오른쪽 패널 `Graph` 탭. 사용자가 요청하거나 항목이 너무 많아 그림으로 읽기 어려울 때 쓰는 탐색용 그래프입니다. 폴더 트리, 문서 링크, 코드 import 관계를 그래프로 만들고(`graph_build`), 확대·재배치·필터, 노드 클릭 시 정보 카드와 파일 이동. 고른 노드는 Panel context로 일반 채팅에 붙습니다. 워크스페이스별로 저장됩니다. `graph` 스킬 포함. |
| [`plugins/gitea-git`](plugins/gitea-git) | Gitea Git | Gitea 접속정보 여러 개 관리(Settings → Git server (Gitea)), 저장소 생성·목록·삭제와 Gitea API, clone·pull·push 등 git 조작. 토큰은 DSH 자격 증명 저장소에만 두고 URL·`.git/config`·AI에게 노출하지 않습니다. `gitea` 스킬 포함. |
| [`plugins/ds-list`](plugins/ds-list) | ds-list | `ds-list` 스킬: 이 DSH에 추가한 플러그인과 스킬 목록을 짧은 설명과 함께 보여 줍니다. |
| [`plugins/html-doc`](plugins/html-doc) | HTML·Markdown 문서 | 오른쪽 패널 `Document` 탭에 HTML·MD 문서를 격리된 프레임으로 엽니다. 글·요소·영역을 골라 Panel context로 일반 채팅에 붙이거나 메모를 남기고, AI는 `doc_patch`로 버전을 확인하며 문서 일부를 고칩니다. 파일이 바뀌면 바로 다시 불러옵니다. `doc` 스킬 포함. |
| [`plugins/canva-mcp`](plugins/canva-mcp) | Canva | Canva 공식 MCP 서버를 연결합니다(Canva 계정 OAuth). 발표 슬라이드·포스터·SNS 이미지를 만들고 고치며 PDF·PNG·PPTX로 내보냅니다. 일부 기능은 Canva Pro 이상. `canva` 스킬 포함. |
| [`plugins/nano-banana`](plugins/nano-banana) | Nano Banana | Google Gemini 이미지 모델로 이미지를 만들고 고칩니다(참고 이미지·여러 장 합성·글자가 들어간 그림). 결과는 대화에 바로 보이고 파일로 저장됩니다. Google AI Studio API 키 필요(사용량에 따라 Google 요금). `nano-banana` 스킬 포함. |
| [`plugins/paper-reader`](plugins/paper-reader) | Paper reader | 논문을 검색하거나(arXiv·Semantic Scholar·OpenAlex) arXiv 번호·DOI·PDF 주소·PC의 PDF로 가져와 작업 폴더 `papers/`에 저장하고, 섹션별로 읽고, 공식 코드 저장소·데이터셋·참고·인용 논문을 찾습니다. `paper` 스킬이 한국어 요약(개요 → 기존 문제 → 핵심 아이디어 → 결과 → 결론·한계 → 관련 자료)을 draw.io 도식·논문 그림과 함께 쓰고, 요약(Document 탭)과 원문(PDF notes)을 나란히 엽니다. |

화면: 각 플러그인 README에 사용 화면이 있습니다 — [Codex harness](plugins/codex-harness/README.md) · [Append](plugins/append-sources/README.md) · [Panel context](plugins/panel-context/README.md) · [Diagram canvas](plugins/drawio-canvas/README.md) · [PDF notes](plugins/pdf-notes/README.md) · [Graph view](plugins/graph-view/README.md) · [Gitea Git](plugins/gitea-git/README.md) · [ds-list](plugins/ds-list/README.md) · [HTML·Markdown 문서](plugins/html-doc/README.md) · [Canva](plugins/canva-mcp/README.md) · [Nano Banana](plugins/nano-banana/README.md) · [Paper reader](plugins/paper-reader/README.md)

오른쪽 패널과 대화를 오가며 쓰려면 **Panel context**를 Diagram canvas·Graph view·PDF notes·HTML·Markdown 문서·Append와 함께 설치하세요. 없어도 각 플러그인은 따로 동작합니다.

## 설치

1. 저장소를 받습니다.
   ```powershell
   git clone https://github.com/sedie1234/dsh-plugins.git
   ```
2. 의존 패키지를 받습니다. DSH에 들어 있는 Node·pnpm을 씁니다(Codex CLI 약 480MB 포함). draw.io 편집기(약 40MB)는 저장소에 들어 있어서 따로 받지 않습니다.
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\dsh-plugins\scripts\install.ps1
   ```
3. DSH에 번들로 등록합니다. **Plugins → Add plugin**에 플러그인 폴더 경로(`<받은 경로>\dsh-plugins\plugins\<이름>`)를 넣거나, DSH 대화창에서 이렇게 요청합니다(권한 승인 필요).
   > `<받은 경로>\dsh-plugins\plugins` 아래 폴더들을 DSH 번들로 설치해 줘
4. 페이지를 새로고침합니다.

원하는 플러그인만 골라 설치해도 됩니다. 폴더를 옮기면 그 플러그인의 `node_modules`를 지우고 2번을 다시 실행한 뒤 번들을 다시 등록해야 합니다.

## 설치 후 PC마다 할 일

- **Codex harness**: Settings → Codex harness에서 ChatGPT 계정으로 로그인 (`~/.codex`에 저장, Codex CLI와 공유).
- **Gitea Git**: Settings → Git server (Gitea)에서 기본 서버 주소를 넣고, 접속정보를 추가해 토큰 입력, Test connection.
- **Append(SSH)**: `+ Append` → `SSH path…`에서 호스트 등록(비밀번호·키는 이 PC에만 저장).

## 수정과 갱신

DSH는 설치한 폴더를 그대로 연결해서 씁니다. 이 저장소 안에서 파일을 고치면 페이지 새로고침(화면) 또는 해당 플러그인 다시 켜기(호스트)로 반영됩니다. 다른 PC는 `git pull` 후 같은 방법으로 반영합니다.

Codex CLI 버전은 `plugins/codex-harness/cli/package.json`에서 고정합니다. 올리는 방법은 [`plugins/codex-harness/README.md`](plugins/codex-harness/README.md)를 보세요.

## 구조

```
dsh-plugins/
├── README.md
├── plugins/          # 플러그인(DSH 번들) 한 폴더씩
├── scripts/
│   └── install.ps1   # 의존 패키지 설치
├── LICENSE
└── .gitignore
```
