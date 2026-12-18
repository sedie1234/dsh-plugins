# Gitea Git (gitea-git)

**Gitea** 서버의 저장소를 AI로 다루는 플러그인입니다. 접속정보를 여러 개 관리하고, 저장소 생성·clone·pull·push 등을 합니다. `gitea` 스킬이 작업 흐름을 안내합니다.

## 사용

1. **Settings → Git server (Gitea)**
   - `Default server`: 새 접속정보의 기본 서버 주소. 처음에는 비어 있으니 쓰는 Gitea 주소(예: `http://gitea.example.com:3000`)를 넣고 저장합니다.
   - `Add profile`: 이름, 서버, 사용자명, 커밋 작성자 이름·이메일, 토큰(또는 비밀번호). 기본 접속정보를 정하고 `Test connection`으로 확인합니다.
   - 토큰이 JSON 파일에 있으면 AI에게 `git_profile_import`로 가져오게 할 수 있습니다(지정한 항목만 읽고 값은 보여 주지 않음).
2. 대화에서 요청합니다. 예: "dsh-test라는 비공개 저장소를 만들고 이 폴더를 올려 줘", "owner/repo 받아 와", "커밋하고 푸시해 줘".

![Git server 설정](docs/images/gitea-git-1.png)
*Settings → Git server (Gitea) — 기본 서버와 접속정보 (주소·계정은 가림)*

## AI 도구

- 접속정보: `git_profile_list` · `_add` · `_update` · `_remove` · `_set_default` · `_test` · `_import`
- Gitea API: `gitea_repo_list`, `gitea_repo_get`, `gitea_repo_create`, `gitea_repo_delete`(확인 질문), `gitea_api`
- git: `git_clone`, `git_status`, `git_fetch`, `git_pull`, `git_push`(강제 푸시는 확인 질문), `git_remote_add`, `git_init_and_push`, `git_run`(셸 없이 실행, 전역 설정·자격 증명 관련 인자 거부)

## 보안과 한계

- 토큰·비밀번호는 DSH 자격 증명 저장소에만 둡니다. git 실행 시에만 헤더로 넘겨서 원격 주소·`.git/config`·출력·AI 어디에도 남지 않습니다.
- 커밋 작성자는 접속정보의 이름·이메일을 저장소별로 적용합니다(전역 git 설정은 건드리지 않음).
- HTTP(S) 원격만 지원합니다. 서버가 내부망에 있으면 그 망 안에서만 접속됩니다.
- 다른 플러그인용 인증 연동: Append 플러그인이 Gitea 저장소를 받을 때, 주소의 서버와 맞는 접속정보로 git 실행용 인증 환경과 출력 가리기 함수만 넘겨줍니다. 토큰 값 자체는 넘기지 않습니다.

확장 지점: 설정 화면(Settings 섹션), 자격 증명 저장소, AI 도구, 스킬(`gitea`).
