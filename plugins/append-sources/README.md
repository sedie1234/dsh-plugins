# Append (append-sources)

세션에 **참고 자료를 다는** 플러그인입니다. 로컬 폴더, Git 저장소, SSH 호스트의 폴더를 달면 AI에게 위치와 설명이 전달되고, 사용자는 오른쪽 패널 `Appended` 탭에서 직접 열어 봅니다.

## 사용

1. 입력칸 위 **+ Append**를 누르고 종류를 고릅니다.
   - `Local folder…`: 이 PC의 폴더 경로
   - `Git repository…`: **주소만 붙여 넣으면 됩니다.** 이 PC에 받아 두고(`~/.dsh/plugins/append-sources/repos/`) 읽습니다. 자세한 것은 아래 "Git 주소" 참고.
   - `SSH path…`: 호스트를 고르거나 새로 등록(`~/.ssh/config`에서 가져오기 가능)하고, 원격 최상위 폴더를 고릅니다.
   - `From library…`: 전에 단 자료를 다시 답니다.
2. 이름과 설명(AI가 언제 읽을지)을 적고 **Append**를 누릅니다. "Append to new sessions in this workspace"를 체크하면 그 워크스페이스의 새 세션에 자동으로 달립니다.
3. 입력칸 위 칩을 누르면 오른쪽 패널 `Appended` 탭에서 트리와 파일 미리보기가 열립니다.
4. 대화에서 경로를 주며 "달아 줘"라고 하면 AI가 `append_add`로 답니다.

![Append 메뉴](docs/images/append-sources-1.png)
*입력칸 위 + Append 메뉴*

![로컬 폴더 달기](docs/images/append-sources-2.png)
*Append a local folder — 폴더, 이름, 설명 (경로는 가림)*

![Appended 탭](docs/images/append-sources-3.png)
*Appended 탭 — 단 자료의 트리와 파일 미리보기 (경로·주소는 가림)*

![SSH 경로 달기](docs/images/append-sources-4.png)
*SSH path — 호스트 선택과 원격 폴더 고르기 (호스트·경로는 가림)*

## Git 주소

주소 칸 하나만 채우면 됩니다. 붙여 넣는 즉시 창에 서버·저장소·브랜치·폴더·접근 방식이 어떻게 이해됐는지 보이고, 브랜치·폴더·이름은 `Options` 아래에서 바꿀 때만 적습니다. AI에게 주소만 줘도 같은 방식으로 답니다.

- 받는 형식: clone 주소(`.git`·끝의 `/` 있든 없든), 브라우저 주소창의 주소 — Gitea `…/src/branch|tag|commit/…`, GitHub `…/tree|blob/<브랜치>/…`·`/commit/<sha>`, GitLab `…/-/tree|blob/…` (쿼리·`#` 포함 가능), `git@host:owner/repo`, `ssh://…`, `owner/repo`.
- 브라우저 주소에 브랜치와 폴더가 있으면 그 브랜치를 받고 그 **폴더만** 자료로 답니다. 브랜치 이름에 `/`가 있어도 원격의 실제 브랜치 목록과 맞춰 정확히 나눕니다. 파일 주소면 그 파일이 있는 폴더를 달고 파일을 기억합니다.
- 브랜치가 없으면 기본 브랜치를 받고, 받은 브랜치 이름을 표시합니다.
- `owner/repo`는 Gitea Git 플러그인에 기본 접속정보가 있고 그 서버에 저장소가 있으면 사내 Gitea, 아니면 GitHub로 봅니다.
- **로그인 자동 처리:** 주소의 서버가 Gitea Git 플러그인의 접속정보와 맞으면 그 토큰을 git 실행 순간에만 넘깁니다(주소·`.git/config`·로그·화면·AI에 남지 않음). 그 밖에는 이 PC의 git에 이미 있는 로그인(자격 증명 관리자, ssh 키)을 씁니다. 공개 저장소는 아무것도 필요 없습니다.
- 주소에 사용자 이름이나 토큰(`user:token@`)이 들어 있으면 거절합니다.
- 실패 이유를 나눠서 보여 줍니다: 저장소 없음·권한 없음(접속정보가 필요하면 Settings → Git server (Gitea) 안내), 서버 접속 불가(사내망 전용), 브랜치 없음, 시간 초과.

## AI 도구

`append_list`, `append_add`, `append_remove`, 그리고 SSH 자료용 `ssh_ls`, `ssh_read`, `ssh_find`, `ssh_grep`(읽기 전용, 정한 최상위 폴더 밖으로 못 나감). 로컬·Git 자료는 AI가 자기 파일 도구로 읽습니다.

## 설정과 한계

- SSH 비밀번호·키 암호는 DSH 자격 증명 저장소(없으면 이 PC의 비공개 파일)에만 저장하고 화면이나 AI에게 넘기지 않습니다. 비밀번호 호스트는 Append 창에서 직접 등록해야 하며, AI가 대신 달 수 있는 것은 키 파일 호스트뿐입니다.
- 비공개 Git 저장소는 Gitea Git 플러그인의 접속정보, 또는 이 PC의 git에 있는 로그인 정보로 받아집니다. 새로 고치면 받아 둔 사본이 원격 상태로 덮어써집니다.
- 의존 패키지: `ssh2` (`scripts/install.ps1`이 설치).

`Appended` 탭에서 연 파일은 Panel context 플러그인이 있으면 입력창 위에 `Appended · 파일명` 칩으로 보이고, 다음 메시지와 함께 경로가 전달됩니다.

확장 지점: 입력칸 위 줄(composer dock), 오른쪽 패널 탭, AI 도구, 대화 맥락(runtime context) 주입, Panel context 연동, Gitea Git 플러그인의 인증 연동.
