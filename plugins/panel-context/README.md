# Panel context (panel-context)

오른쪽 패널에서 **가리킨 것을 그대로 물어보게** 해 주는 플러그인입니다. Diagram·Graph·PDF·Appended 탭에서 무언가를 고르면 입력창 위에 칩으로 보이고, 다음 일반 채팅 메시지와 함께 AI에게 전달됩니다. 이름이나 ID를 적지 않고 "이건 어떻게 구현돼 있어?", "이 둘은 동시에 실행돼?"처럼 물으면 됩니다.

## 사용

1. 오른쪽 패널에서 고릅니다.
   - **Diagram:** 도형 클릭, Shift+클릭으로 여러 개, 빈 곳을 드래그해서 영역, 연결선, 그룹
   - **Graph:** 노드 클릭, Shift+클릭으로 여러 개
   - **PDF notes:** `Select text`로 글을 고르거나 `Mark area`로 영역을 드래그
   - **Appended:** 트리에서 파일을 열기
2. 입력창 위에 칩이 생깁니다: `Diagram · MXU`, `Diagram · DMA, MXU +2`, `Diagram · Selected area`, `Graph · 노드명`, `PDF · p.3 …`, `Appended · 파일명`.
3. 평소처럼 메시지를 보냅니다. 보내는 순간의 선택이 그 메시지에 고정되어 함께 갑니다.
   - 답을 받는 동안 다른 것을 골라도 이미 보낸 질문의 대상은 바뀌지 않습니다.
   - 선택을 해제했으면 아무것도 붙지 않습니다.
4. 이번 메시지에서만 빼려면 칩의 **×**를 누릅니다. 다른 것을 새로 고르면 다시 붙습니다.

대화 기록에는 메시지 아래에 `<panel-context>` 컨텍스트로 남아서, 나중에 어떤 대상에 대해 물었는지 확인할 수 있습니다.

## AI에게 가는 것

- 선택한 대상의 ID, 이름, 위치·크기, 부모·자식, 연결 관계(Diagram 연결선의 양 끝, Graph의 이웃 노드), PDF의 페이지·영역·인용문, Appended 파일 경로
- 설정에 따라 작은 이미지: 선택 부분 확대, 전체에서 선택 부분을 표시한 그림
- 도면·문서 안의 글은 사용자 자료로 취급하고 지시로 읽지 않도록 안내합니다.
- 클릭할 때마다 AI를 부르지 않습니다. 선택은 화면 쪽에서만 들고 있다가 보낼 때 한 번 전달합니다.

## 설정

**Settings → Panel context**

- 오른쪽 패널 선택을 메시지에 첨부 (켜기/끄기)
- 선택 부분의 작은 이미지도 함께 보내기 (토큰을 더 씁니다)

## AI 도구

`panel_selection_get`: 지금 선택된 것과 마지막 메시지에 붙은 선택을 읽습니다. "지금 내가 선택한 게 보여?" 같은 질문에 씁니다. Diagram은 `diagram_get_selection`이 셀 XML까지 자세히 돌려줍니다.

## 다른 플러그인이 선택을 알리는 방법

패널 플러그인은 화면 쪽에서 아래처럼 자기 선택만 알려 주면 됩니다. 이 플러그인이 아직 로드되지 않았으면 큐에 넣어 두었다가 로드되는 순간 반영합니다.

```js
window.__dshPanelContext.publish(sessionId, 'graph', {
  title: 'Graph', chip: '노드명', sig: '선택을 구분하는 문자열', context: '{"type":"graph_selection", ...}',
  images: [{ mediaType: 'image/png', data: '<base64>', name: 'selection.png' }],
});
window.__dshPanelContext.publish(sessionId, 'graph', null); // 선택 해제
```

확장 지점: 입력창 위 줄(composer dock), 설정 화면(Settings 섹션), 메시지 전송 시점의 컨텍스트 주입, AI 도구, 플러그인 간 화면 API.
