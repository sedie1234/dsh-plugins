# Canva (canva-mcp)

Canva의 **공식 MCP 서버**(`https://mcp.canva.com/mcp`)를 DSH에 연결하는 플러그인입니다. 에이전트가 내 Canva 계정의 디자인을 만들고, 고치고, 찾고, 내보낼 수 있습니다. 발표 슬라이드를 만들어 PPTX·PDF로 받는 용도에 특히 맞습니다. `canva` 스킬이 언제 Canva를 쓰고 어떤 순서로 작업할지 안내합니다.

## 사용

1. **Plugins → Canva**를 열고 **Canva 연결**(Connect Canva)을 누릅니다.
2. 브라우저에서 Canva 로그인과 권한 허용을 마칩니다. 로그인은 이 PC의 DSH 자격 증명 저장소에 저장되고, 만료되면 자동으로 갱신됩니다.
3. 대화에서 요청합니다. 예: "이 보고서로 10장짜리 발표 슬라이드를 Canva로 만들어 줘", "지난번 Canva 발표자료를 PPTX로 내보내서 exports 폴더에 저장해 줘", "Canva에서 '분기 보고' 디자인 찾아 줘".

로그아웃은 같은 화면의 **Sign out**으로 합니다. Canva에 있는 디자인은 지워지지 않습니다.

## 할 수 있는 일 (Canva MCP 도구)

- 디자인: 검색·조회(`search-designs`, `get-design`, `get-design-content`, `get-design-pages`, `get-presenter-notes`), 생성(`generate-design`, `create-design-from-candidate`, `create-design`), 복사·합치기
- 내보내기: `get-export-formats`, `export-design` (PPTX, PDF, PNG, JPG 등)
- 에셋·이미지: 업로드, 이미지 생성, 배경 제거
- 브랜드 템플릿·자동 채우기·브랜드 키트·크기 변경 (Canva Pro 이상)
- 댓글, 폴더

도구 이름은 DSH에서 `mcp__canva__<도구>`로 보입니다. 정확한 목록과 호출 한도는 [Canva MCP 문서](https://www.canva.dev/docs/apps/mcp/tools/)를 보세요.

## 다른 도구와 나눠 쓰기

- 구조도(아키텍처, 흐름도)는 draw.io(`diagram` 스킬)로 그리고, 필요하면 내보낸 그림을 Canva 슬라이드에 넣습니다.
- 그림 한 장은 `image_generate`로 만듭니다.
- Canva 없이 PowerPoint 파일을 직접 만들 때는 `office` 스킬을 씁니다.

## 연결 방식과 한계

- Canva 서버는 OAuth 동적 클라이언트 등록과 PKCE를 지원하므로, Canva 개발자 포털에 앱을 따로 만들거나 client ID·secret을 넣을 필요가 없습니다. 처음 연결할 때 DSH가 클라이언트를 자동으로 등록합니다.
- 로그인 창은 DSH가 실행 중인 이 PC의 브라우저에서 완료해야 합니다(인증 결과가 이 PC의 DSH로 돌아옵니다).
- 내보내기 품질, 브랜드 템플릿·크기 변경 등 일부 기능은 Canva 요금제에 따라 다릅니다. 프리미엄 요소가 든 디자인은 내보내기가 `license_required`로 실패할 수 있습니다.
- 디자인 삭제·덮어쓰기·공유 전에는 에이전트가 확인을 받도록 안내되어 있습니다.
- 인터넷이 필요합니다.

확장 지점: MCP 관리자 서버 등록(OAuth), Plugins 화면 계정 구역(MCP account), 스킬(`canva`).
