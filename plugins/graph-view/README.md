# Graph view (graph-view)

오른쪽 패널 **Graph** 탭에 폴더·문서·코드·주제의 구조를 그래프로 그리는 플러그인입니다. 그래프와 배치는 워크스페이스별로 저장되어 탭을 닫거나 DSH를 다시 시작해도 남습니다.

구조 시각화의 기본은 draw.io(Diagram canvas의 `diagram` 스킬)입니다. AI는 이 Graph 탭을 사용자가 직접 요청했을 때(`/graph`, "Graph 탭에", "탐색할 수 있는 그래프로")나, 폴더 전체 트리·의존 관계망처럼 항목이 너무 많아(대략 60개 이상) 그림으로 읽기 어려울 때만 씁니다. 이때도 주요 부분은 draw.io 개요도로 함께 그리겠다고 제안합니다.

## 사용

1. 대화에서 "이 폴더 구조를 그래프로 그려 줘"처럼 요청하거나 `/graph`(스킬)를 씁니다.
   - 디스크에서 읽을 수 있는 구조는 `graph_build`가 만듭니다: `tree`(폴더 트리), `links`(문서 링크), `code`(JS/TS·Python·C/C++ import 관계, 정규식 기반 근사).
   - 주제 지도·구성도처럼 AI가 직접 쓰는 그래프는 `graph_set`, 고칠 때는 `graph_update`.
2. 탭 위쪽에서 그래프 선택, 검색, 분류 필터, 배치(힘 기반, 계층 위→아래·왼→오른, 방사형, 중요도 동심원, 분류별 격자)를 바꿉니다. 확대·이동·노드 끌기가 됩니다.
3. 노드를 고르면 정보 카드가 뜹니다: 위치, 미리보기, 연결된 노드, `Open` · `Copy path` · `Add to chat` · `Ask about this node`.
4. **선택하고 바로 묻기 (Panel context 플러그인과 함께):** 노드를 고르면(Shift+클릭으로 여러 개) 입력창 위에 `Graph · 노드명` 칩이 생깁니다. 일반 채팅에 "이 둘은 어떻게 연결돼?"처럼 물으면 고른 노드와 그 사이·주변 연결이 함께 전달됩니다.

![Graph 탭](docs/images/graph-view-1.png)
*AI가 그린 폴더 트리 그래프 — 분류별 색, 중요도별 크기*

![노드 정보 카드](docs/images/graph-view-2.png)
*노드 정보 카드 (경로는 가림)*

## 한계

- `graph_build`는 로컬 폴더만 읽습니다(Append로 단 로컬·Git 자료 포함, SSH 자료는 AI가 읽어서 `graph_set`으로 그림).
- `code` 그래프는 정규식 기반이라 동적 import 등은 빠질 수 있습니다.
- 의존 패키지: `cytoscape`, `cytoscape-fcose` (`scripts/install.ps1`이 설치).

확장 지점: 오른쪽 패널 탭, 세션 헤더 버튼, AI 도구, 스킬(`graph`), 플러그인 전용 웹 경로, Panel context 연동.
