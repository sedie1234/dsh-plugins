window.__ModuleLoader__.load({
  id: '@local/drawio-canvas',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useRef, useCallback, useMemo } = React;

    const NS = 'drawio-canvas';
    const TAB_ID = '@local/drawio-canvas';
    const TAB_KIND = 'drawio';
    const EMBED_ORIGIN = 'https://embed.diagrams.net';
    const EMBED_PARAMS = 'embed=1&proto=json&spin=1&dark=auto&saveAndExit=0&noSaveBtn=1&noExitBtn=1&libraries=1&configure=1';
    const EMBED_URL = EMBED_ORIGIN + '/?' + EMBED_PARAMS;
    /** The editor this plugin serves from its own copy of draw.io: same origin as DSH, no internet needed. */
    const LOCAL_PATH = 'x/drawio-canvas/app/';
    const LOCAL_PARAMS = '&pwa=0&stealth=1&sync=manual';
    const RPC_PATH = 'x/drawio-canvas/rpc';
    const PANEL = 'diagram';
    const SELECTION_DELAY_MS = 0;
    const IMAGE_DELAY_MS = 700;
    const SYNC_DELAY_MS = 400;
    const INIT_TIMEOUT_MS = 30000;
    const EXPORT_TIMEOUT_MS = 20000;
    const EXPORT_BORDER = 10;
    const IMAGE_EDGE = 1600;
    const BASE_CAP = 400000;
    const BLANK = '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel>';
    const storeKey = (sessionId) => 'drawio-canvas.v1.' + sessionId;

    /** Stroke and font colour of shapes the user draws; the Host half and the agent know the same value. */
    const PEN_COLOR = '#D6336C';
    const USER_KEY = 'byUser';
    /**
     * draw.io copies these defaults into the style of shapes the user creates (not into loaded ones),
     * so the user's drawings look different from the agent's diagram.
     */
    const EDITOR_CONFIG = {
      defaultVertexStyle: { strokeColor: PEN_COLOR, fontColor: PEN_COLOR, fillColor: 'none', strokeWidth: '2' },
      defaultEdgeStyle: {
        edgeStyle: 'orthogonalEdgeStyle',
        rounded: '0',
        jettySize: 'auto',
        orthogonalLoop: '1',
        defaultLabelBackgroundColor: 'page',
        labelPadding: '0 4',
        strokeColor: PEN_COLOR,
        fontColor: PEN_COLOR,
        strokeWidth: '2',
      },
    };

    const en = {
      'chip.area': 'Selected area',
      'status.patched': 'Partly updated by the agent; your edits are kept',
      'status.patchProblems': "Part of the agent's edit could not be applied: {list}",
      'tab.title': 'Diagram',
      'button.label': 'Open diagram canvas',
      'status.loading': 'Loading draw.io…',
      'status.agent': 'Updated by the agent',
      'status.edited': 'You have unshared changes',
      'status.shared': 'Shared with the agent. Ask it to look at the diagram.',
      'status.sent': 'Sent to the agent.',
      'status.ready': 'Ready',
      'status.failed': 'Could not load draw.io. Check your internet connection and the app security policy.',
      'action.share': 'Share with agent',
      'action.sharing': 'Sharing…',
      'action.download': 'Download .drawio',
      'action.ask': 'Ask about shapes',
      'action.ask.title': 'Select shapes or an area of the diagram and send a question or request about them',
      'legend.yours': 'Yours',
      'legend.title': 'Shapes you draw get this colour, so the agent can tell your marks from its own diagram',
      'error.unknown': 'The share command is not available.',
      'error.share': 'Sharing failed: {message}',
      'error.timeout': 'draw.io did not answer in time',
      'error.unavailable': 'The session is not available',
      'ask.title': 'Ask about the diagram',
      'ask.loading': 'Preparing a snapshot of the diagram…',
      'ask.empty': 'The diagram is empty. Draw something first.',
      'ask.failed': 'Could not get a snapshot of the diagram: {message}',
      'ask.retry': 'Try again',
      'ask.close': 'Close',
      'ask.tool.shapes': 'Select shapes',
      'ask.tool.area': 'Select area',
      'ask.zoomIn': 'Zoom in',
      'ask.zoomOut': 'Zoom out',
      'ask.fit': 'Fit',
      'ask.hint.shapes': 'Click shapes to select them.',
      'ask.hint.area': 'Drag to mark an area.',
      'ask.none': 'Nothing is selected: the message will be about the whole diagram.',
      'ask.selected': 'Selected',
      'ask.inArea': 'In the area',
      'ask.clear': 'Clear selection',
      'ask.owner.agent': 'AI',
      'ask.owner.user': 'You',
      'ask.noLabel': '{kind}, no label',
      'ask.more': '+{n} more',
      'ask.remove': 'Remove {name}',
      'ask.kind.question': 'Question',
      'ask.kind.request': 'Request',
      'ask.placeholder.question': 'What do you want to know about the selection?',
      'ask.placeholder.request': 'What should the agent change or do with the selection?',
      'ask.send': 'Send',
      'ask.sending': 'Sending…',
      'ask.cancel': 'Cancel',
      'ask.error': 'Sending failed: {message}',
      'kind.rectangle': 'Rectangle',
      'kind.ellipse': 'Ellipse',
      'kind.diamond': 'Diamond',
      'kind.text': 'Text',
      'kind.label': 'Label',
      'kind.arrow': 'Arrow',
      'kind.line': 'Line',
      'kind.container': 'Container',
      'kind.group': 'Group',
      'kind.image': 'Image',
      'kind.shape': 'Shape',
    };
    const zh = {
      'chip.area': '选定区域',
      'status.patched': '智能体更新了部分内容；你的修改已保留',
      'status.patchProblems': '智能体的部分修改无法应用：{list}',
      'tab.title': '图表',
      'button.label': '打开图表画布',
      'status.loading': '正在加载 draw.io…',
      'status.agent': '智能体已更新',
      'status.edited': '有未分享的修改',
      'status.shared': '已分享给智能体。请让它查看图表。',
      'status.sent': '已发送给智能体。',
      'status.ready': '就绪',
      'status.failed': '无法加载 draw.io。请检查网络连接和应用安全策略。',
      'action.share': '分享给智能体',
      'action.sharing': '正在分享…',
      'action.download': '下载 .drawio',
      'action.ask': '就图形提问',
      'action.ask.title': '选择图形或图表中的一块区域，然后发送关于它们的问题或请求',
      'legend.yours': '我画的',
      'legend.title': '你画的图形会使用这种颜色，智能体可以据此区分你的标记和它自己的图表',
      'error.unknown': '分享命令不可用。',
      'error.share': '分享失败：{message}',
      'error.timeout': 'draw.io 未及时响应',
      'error.unavailable': '会话不可用',
      'ask.title': '就图表提问',
      'ask.loading': '正在生成图表快照…',
      'ask.empty': '图表是空的。请先画点内容。',
      'ask.failed': '无法获取图表快照：{message}',
      'ask.retry': '重试',
      'ask.close': '关闭',
      'ask.tool.shapes': '选择图形',
      'ask.tool.area': '选择区域',
      'ask.zoomIn': '放大',
      'ask.zoomOut': '缩小',
      'ask.fit': '适应',
      'ask.hint.shapes': '点击图形即可选择。',
      'ask.hint.area': '拖动以标出一块区域。',
      'ask.none': '未选择任何内容：消息将针对整张图表。',
      'ask.selected': '已选择',
      'ask.inArea': '区域内',
      'ask.clear': '清除选择',
      'ask.owner.agent': 'AI',
      'ask.owner.user': '我',
      'ask.noLabel': '{kind}，无标签',
      'ask.more': '还有 {n} 个',
      'ask.remove': '移除 {name}',
      'ask.kind.question': '提问',
      'ask.kind.request': '请求',
      'ask.placeholder.question': '关于所选内容，你想了解什么？',
      'ask.placeholder.request': '希望智能体对所选内容做什么修改或处理？',
      'ask.send': '发送',
      'ask.sending': '正在发送…',
      'ask.cancel': '取消',
      'ask.error': '发送失败：{message}',
      'kind.rectangle': '矩形',
      'kind.ellipse': '椭圆',
      'kind.diamond': '菱形',
      'kind.text': '文本',
      'kind.label': '标签',
      'kind.arrow': '箭头',
      'kind.line': '线条',
      'kind.container': '容器',
      'kind.group': '组合',
      'kind.image': '图片',
      'kind.shape': '图形',
    };
    const ja = {
      'chip.area': '選択範囲',
      'status.patched': 'エージェントが一部を更新しました。あなたの編集は保持されています',
      'status.patchProblems': 'エージェントの変更の一部を適用できませんでした: {list}',
      'tab.title': 'ダイアグラム',
      'button.label': 'ダイアグラムキャンバスを開く',
      'status.loading': 'draw.io を読み込み中…',
      'status.agent': 'エージェントが更新しました',
      'status.edited': '共有していない変更があります',
      'status.shared': 'エージェントに共有しました。図を見るよう伝えてください。',
      'status.sent': 'エージェントに送信しました。',
      'status.ready': '準備完了',
      'status.failed': 'draw.io を読み込めませんでした。インターネット接続とアプリのセキュリティポリシーを確認してください。',
      'action.share': 'エージェントに共有',
      'action.sharing': '共有中…',
      'action.download': '.drawio をダウンロード',
      'action.ask': '図形について質問',
      'action.ask.title': '図形や図の範囲を選び、それについての質問や依頼を送ります',
      'legend.yours': '自分の描画',
      'legend.title': '自分で描いた図形はこの色になり、エージェントは自分の図と区別できます',
      'error.unknown': '共有コマンドを利用できません。',
      'error.share': '共有に失敗しました: {message}',
      'error.timeout': 'draw.io から時間内に応答がありませんでした',
      'error.unavailable': 'セッションを利用できません',
      'ask.title': '図について質問',
      'ask.loading': '図のスナップショットを準備中…',
      'ask.empty': '図が空です。先に何か描いてください。',
      'ask.failed': '図のスナップショットを取得できませんでした: {message}',
      'ask.retry': '再試行',
      'ask.close': '閉じる',
      'ask.tool.shapes': '図形を選択',
      'ask.tool.area': '範囲を選択',
      'ask.zoomIn': '拡大',
      'ask.zoomOut': '縮小',
      'ask.fit': '全体表示',
      'ask.hint.shapes': '図形をクリックして選択します。',
      'ask.hint.area': 'ドラッグして範囲を指定します。',
      'ask.none': '何も選択されていません。図全体についてのメッセージになります。',
      'ask.selected': '選択中',
      'ask.inArea': '範囲内',
      'ask.clear': '選択を解除',
      'ask.owner.agent': 'AI',
      'ask.owner.user': '自分',
      'ask.noLabel': '{kind}、ラベルなし',
      'ask.more': 'ほか {n} 件',
      'ask.remove': '{name} を外す',
      'ask.kind.question': '質問',
      'ask.kind.request': '依頼',
      'ask.placeholder.question': '選択した部分について何を知りたいですか？',
      'ask.placeholder.request': '選択した部分をどう変更・処理してほしいですか？',
      'ask.send': '送信',
      'ask.sending': '送信中…',
      'ask.cancel': 'キャンセル',
      'ask.error': '送信に失敗しました: {message}',
      'kind.rectangle': '四角形',
      'kind.ellipse': '楕円',
      'kind.diamond': 'ひし形',
      'kind.text': 'テキスト',
      'kind.label': 'ラベル',
      'kind.arrow': '矢印',
      'kind.line': '線',
      'kind.container': 'コンテナ',
      'kind.group': 'グループ',
      'kind.image': '画像',
      'kind.shape': '図形',
    };
    const ko = {
      'chip.area': '선택 영역',
      'status.patched': 'AI가 일부를 고쳤어요. 내가 고친 내용은 그대로예요',
      'status.patchProblems': 'AI 수정 중 일부를 적용하지 못했어요: {list}',
      'tab.title': '다이어그램',
      'button.label': '다이어그램 캔버스 열기',
      'status.loading': 'draw.io를 불러오는 중…',
      'status.agent': '에이전트가 업데이트했어요',
      'status.edited': '공유하지 않은 변경 사항이 있어요',
      'status.shared': '에이전트에게 공유했어요. 다이어그램을 보라고 요청하세요.',
      'status.sent': '에이전트에게 보냈어요.',
      'status.ready': '준비됨',
      'status.failed': 'draw.io를 불러오지 못했어요. 인터넷 연결과 앱 보안 정책을 확인하세요.',
      'action.share': '에이전트와 공유',
      'action.sharing': '공유 중…',
      'action.download': '.drawio 다운로드',
      'action.ask': '도형에 대해 묻기',
      'action.ask.title': '도형이나 다이어그램의 구간을 선택하고 그에 대한 질문이나 요청을 보내요',
      'legend.yours': '내 그림',
      'legend.title': '내가 그린 도형은 이 색으로 그려져서, 에이전트가 내 표시와 자기 다이어그램을 구별할 수 있어요',
      'error.unknown': '공유 명령을 사용할 수 없어요.',
      'error.share': '공유하지 못했어요: {message}',
      'error.timeout': 'draw.io가 제때 응답하지 않았어요',
      'error.unavailable': '세션을 사용할 수 없어요',
      'ask.title': '다이어그램에 대해 묻기',
      'ask.loading': '다이어그램 스냅샷을 준비하는 중…',
      'ask.empty': '다이어그램이 비어 있어요. 먼저 무언가를 그려 주세요.',
      'ask.failed': '다이어그램 스냅샷을 가져오지 못했어요: {message}',
      'ask.retry': '다시 시도',
      'ask.close': '닫기',
      'ask.tool.shapes': '도형 선택',
      'ask.tool.area': '구간 선택',
      'ask.zoomIn': '확대',
      'ask.zoomOut': '축소',
      'ask.fit': '맞춤',
      'ask.hint.shapes': '도형을 클릭해 선택하세요.',
      'ask.hint.area': '드래그해서 구간을 표시하세요.',
      'ask.none': '선택한 것이 없어요. 다이어그램 전체에 대한 메시지로 보내요.',
      'ask.selected': '선택됨',
      'ask.inArea': '구간 안',
      'ask.clear': '선택 지우기',
      'ask.owner.agent': 'AI',
      'ask.owner.user': '나',
      'ask.noLabel': '{kind}, 라벨 없음',
      'ask.more': '외 {n}개',
      'ask.remove': '{name} 빼기',
      'ask.kind.question': '질문',
      'ask.kind.request': '요청',
      'ask.placeholder.question': '선택한 부분에 대해 무엇이 궁금한가요?',
      'ask.placeholder.request': '선택한 부분을 에이전트가 어떻게 바꾸거나 처리하면 될까요?',
      'ask.send': '보내기',
      'ask.sending': '보내는 중…',
      'ask.cancel': '취소',
      'ask.error': '보내지 못했어요: {message}',
      'kind.rectangle': '사각형',
      'kind.ellipse': '타원',
      'kind.diamond': '마름모',
      'kind.text': '텍스트',
      'kind.label': '라벨',
      'kind.arrow': '화살표',
      'kind.line': '선',
      'kind.container': '컨테이너',
      'kind.group': '그룹',
      'kind.image': '이미지',
      'kind.shape': '도형',
    };

    const CSS_TEXT = `
.dc-root{position:relative;display:flex;flex-direction:column;height:100%;min-height:240px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px}
.dc-bar{display:flex;align-items:center;gap:8px;padding:6px 10px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:none;flex-wrap:wrap}
.dc-status{flex:1 1 80px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary)}
.dc-status-warn{color:var(--dsw-alias-state-warn-primary)}
.dc-status-error{color:var(--dsw-alias-state-error-primary)}
.dc-status-ok{color:var(--dsw-alias-state-success-primary)}
.dc-btn{flex:none;box-sizing:border-box;height:28px;padding:0 10px;border:0;border-radius:var(--dsw-radius-sm,8px);background:transparent;box-shadow:inset 0 0 0 var(--dsh-hairline-width,.5px) var(--dsw-alias-border-l3);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:18px;cursor:pointer;white-space:nowrap}
.dc-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.dc-btn:active:not(:disabled){background:var(--dsw-alias-interactive-bg-active)}
.dc-btn:disabled{opacity:.4;cursor:not-allowed}
.dc-btn-primary{background:var(--dsw-alias-button-primary-fill);box-shadow:none;color:var(--dsw-alias-label-primary-foreground)}
.dc-btn-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}
.dc-btn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.dc-btn-icon{width:28px;padding:0}
.dc-frame{flex:1 1 auto;width:100%;min-height:0;border:0;background:#fff}
.dc-open{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:0;border-radius:var(--dsw-radius-sm,8px);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;flex:none}
.dc-open:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dc-open:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.dc-legend{display:inline-flex;align-items:center;gap:5px;flex:none;color:var(--dsw-alias-label-secondary);white-space:nowrap;cursor:default}
.dc-swatch{width:11px;height:11px;border-radius:50%;border:2px solid ${PEN_COLOR};box-sizing:border-box;flex:none}
.dc-ask{position:absolute;inset:0;z-index:2;display:flex;flex-direction:column;min-height:0;background:var(--dsw-alias-bg-base);outline:none}
.dc-ask-bar{display:flex;align-items:center;gap:6px;padding:6px 10px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:none;flex-wrap:wrap}
.dc-ask-title{flex:1 1 auto;min-width:0;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dc-seg{display:inline-flex;flex:none;gap:2px;padding:2px;border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-interactive-bg-hover)}
.dc-seg button{height:24px;padding:0 10px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer}
.dc-seg button:hover{color:var(--dsw-alias-label-primary)}
.dc-seg button[aria-pressed="true"]{background:var(--dsw-alias-bg-layer-1);box-shadow:var(--dsw-elevation-soft,0 1px 3px rgba(0,0,0,.12));color:var(--dsw-alias-label-primary)}
.dc-seg button:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.dc-ask-view{flex:1 1 auto;min-height:90px;overflow:auto;background:var(--dsw-alias-bg-layer-2)}
.dc-stage{position:relative;margin:12px;background:#fff;box-shadow:0 0 0 1px var(--dsw-alias-border-l2);touch-action:none;user-select:none;-webkit-user-select:none}
.dc-stage img,.dc-stage svg{position:absolute;left:0;top:0;width:100%;height:100%;display:block;pointer-events:none}
.dc-stage img{color-scheme:light;-webkit-user-drag:none}
.dc-tool-shapes{cursor:pointer}
.dc-tool-area{cursor:crosshair}
.dc-hl-sel{fill:var(--dsw-alias-state-business-primary);fill-opacity:.14;stroke:var(--dsw-alias-state-business-primary);stroke-width:2;vector-effect:non-scaling-stroke}
.dc-hl-line{fill:none;stroke:var(--dsw-alias-state-business-primary);stroke-opacity:.55;stroke-width:5;stroke-linecap:round;stroke-linejoin:round;vector-effect:non-scaling-stroke}
.dc-hl-in{fill:none;stroke:var(--dsw-alias-state-business-primary);stroke-width:1.5;stroke-dasharray:4 3;vector-effect:non-scaling-stroke}
.dc-hl-hover{fill:none;stroke:var(--dsw-alias-state-business-primary);stroke-opacity:.6;stroke-width:1;vector-effect:non-scaling-stroke}
.dc-hl-area{fill:var(--dsw-alias-state-business-primary);fill-opacity:.08;stroke:var(--dsw-alias-state-business-primary);stroke-width:1.5;stroke-dasharray:6 4;vector-effect:non-scaling-stroke}
.dc-ask-form{flex:none;display:flex;flex-direction:column;gap:6px;max-height:55%;overflow:auto;padding:8px 10px;border-top:1px solid var(--dsw-alias-border-l1)}
.dc-chips{display:flex;flex-wrap:wrap;gap:4px;align-items:center}
.dc-chips-label{color:var(--dsw-alias-label-secondary);margin-right:2px}
.dc-chip{display:inline-flex;align-items:center;gap:4px;max-width:220px;height:24px;padding:0 4px 0 8px;border:none;border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:12px;white-space:nowrap;box-sizing:border-box}
.dc-chip-area{box-shadow:inset 0 0 0 1px var(--dsw-alias-border-l3)}
.dc-chip-text{overflow:hidden;text-overflow:ellipsis}
.dc-chip-owner{flex:none;font-size:10px;line-height:14px;padding:0 5px;border-radius:999px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}
.dc-chip-user .dc-chip-owner{background:${PEN_COLOR};color:#fff}
.dc-chip-x{flex:none;width:18px;height:18px;padding:0;border:0;border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;line-height:16px;cursor:pointer}
.dc-chip-x:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dc-link{padding:0;border:0;background:transparent;color:var(--dsw-alias-state-business-primary);font:inherit;cursor:pointer}
.dc-link:hover{text-decoration:underline}
.dc-hint{color:var(--dsw-alias-label-secondary)}
.dc-error{color:var(--dsw-alias-state-error-primary)}
.dc-text{width:100%;min-height:56px;max-height:160px;resize:vertical;box-sizing:border-box;padding:6px 8px;border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit}
.dc-text::placeholder{color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary))}
.dc-text:focus,.dc-text:focus-visible{outline:none;border-color:var(--dsw-alias-state-business-primary)}
.dc-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dc-grow{flex:1 1 auto}
.dc-progress{flex:none;height:3px;overflow:hidden;background:var(--dsw-alias-bg-layer-2)}
.dc-progress i{display:block;width:35%;height:100%;background:var(--dsw-alias-brand-primary);animation:dc-slide 1.1s linear infinite}
@keyframes dc-slide{from{transform:translateX(-100%)}to{transform:translateX(300%)}}
.dc-ask-msg{display:flex;flex-direction:column;align-items:flex-start;gap:10px;padding:16px}
`;

    // ======================================================================
    // Pure helpers (no DOM): draw.io XML, the exported SVG, hit-testing, text
    // ======================================================================
    const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
    function decodeEntities(text) {
      if (typeof text !== 'string' || text.indexOf('&') < 0) return text;
      return text.replace(/&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (whole, name) => {
        if (name[0] === '#') {
          const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
          try {
            return String.fromCodePoint(code);
          } catch (_) {
            return whole;
          }
        }
        return Object.prototype.hasOwnProperty.call(ENTITIES, name) ? ENTITIES[name] : whole;
      });
    }

    const MAX_NODES = 200000;
    /** A small, tolerant XML reader that builds plain objects; nothing it reads is put into the page. */
    function parseXml(text) {
      const root = { tag: '#root', attrs: {}, children: [], text: '' };
      const stack = [root];
      const attr = /([^\s=/<>"']+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
      const stop = /["'>]/g;
      const n = text.length;
      let i = 0;
      let count = 0;
      while (i < n) {
        const top = stack[stack.length - 1];
        const lt = text.indexOf('<', i);
        if (lt < 0) {
          top.text += text.slice(i);
          break;
        }
        if (lt > i) top.text += text.slice(i, lt);
        const next = text[lt + 1];
        if (next === '!') {
          if (text.startsWith('<!--', lt)) {
            const e = text.indexOf('-->', lt + 4);
            i = e < 0 ? n : e + 3;
          } else if (text.startsWith('<![CDATA[', lt)) {
            const e = text.indexOf(']]>', lt + 9);
            top.text += text.slice(lt + 9, e < 0 ? n : e);
            i = e < 0 ? n : e + 3;
          } else {
            const e = text.indexOf('>', lt + 2);
            i = e < 0 ? n : e + 1;
          }
          continue;
        }
        if (next === '?') {
          const e = text.indexOf('?>', lt + 2);
          i = e < 0 ? n : e + 2;
          continue;
        }
        if (next === '/') {
          const e = text.indexOf('>', lt + 2);
          const end = e < 0 ? n : e;
          const name = text.slice(lt + 2, end).trim();
          for (let k = stack.length - 1; k > 0; k--) {
            if (stack[k].tag === name) {
              stack.length = k;
              break;
            }
          }
          i = Math.min(n, end + 1);
          continue;
        }
        let j = lt + 1;
        let close = -1;
        while (j < n) {
          stop.lastIndex = j;
          const hit = stop.exec(text);
          if (!hit) break;
          if (hit[0] === '>') {
            close = hit.index;
            break;
          }
          const q = text.indexOf(hit[0], hit.index + 1);
          if (q < 0) break;
          j = q + 1;
        }
        if (close < 0) break;
        if (++count > MAX_NODES) throw new Error('too many elements');
        const selfClosing = text[close - 1] === '/';
        const body = text.slice(lt + 1, selfClosing ? close - 1 : close);
        const nameEnd = body.search(/[\s/]/);
        const node = { tag: nameEnd < 0 ? body : body.slice(0, nameEnd), attrs: {}, children: [], text: '' };
        if (nameEnd >= 0) {
          attr.lastIndex = nameEnd;
          let m;
          while ((m = attr.exec(body))) {
            if (!(m[1] in node.attrs)) node.attrs[m[1]] = decodeEntities(m[2] !== undefined ? m[2] : m[3]);
          }
        }
        top.children.push(node);
        if (!selfClosing) stack.push(node);
        i = close + 1;
      }
      return root;
    }

    function parseStyle(style) {
      const map = {};
      const flags = [];
      if (typeof style !== 'string') return { map, flags };
      for (const part of style.split(';')) {
        const piece = part.trim();
        if (!piece) continue;
        const eq = piece.indexOf('=');
        if (eq < 0) flags.push(piece);
        else map[piece.slice(0, eq)] = piece.slice(eq + 1);
      }
      return { map, flags };
    }

    function plainText(value, cap) {
      if (typeof value !== 'string' || !value) return '';
      const limit = cap || 80;
      const text = decodeEntities(value.replace(/<br\s*\/?>/gi, ' ').replace(/<\/(div|p|li|h\d)>/gi, ' ').replace(/<[^>]*>/g, ''))
        .replace(/\s+/g, ' ')
        .trim();
      return text.length > limit ? text.slice(0, limit) + '…' : text;
    }

    const num = (v) => {
      const x = Number(v);
      return Number.isFinite(x) ? x : 0;
    };
    const pointOf = (node) => ({ x: num(node.attrs.x), y: num(node.attrs.y) });

    /** Every mxCell of the XML. Returns { cells: Map<id, cell>, pages: Map<id, cell>[] }. */
    function readCells(xml) {
      const root = parseXml(String(xml || ''));
      const cells = new Map();
      const pages = [];
      const visit = (node, wrapper, page) => {
        for (const child of node.children) {
          if (child.tag === 'diagram') {
            const own = new Map();
            pages.push(own);
            visit(child, null, own);
            continue;
          }
          if (child.tag === 'mxCell') {
            const id = wrapper ? wrapper.attrs.id : child.attrs.id;
            if (typeof id === 'string' && id !== '') {
              const style = typeof child.attrs.style === 'string' ? child.attrs.style : '';
              const parsed = parseStyle(style);
              const value = wrapper ? wrapper.attrs.label : child.attrs.value;
              const cell = {
                id,
                value: value == null ? '' : value,
                style,
                styleMap: parsed.map,
                flags: parsed.flags,
                vertex: child.attrs.vertex === '1',
                edge: child.attrs.edge === '1',
                parent: child.attrs.parent || '',
                source: child.attrs.source || '',
                target: child.attrs.target || '',
                geo: null,
                sourcePoint: null,
                targetPoint: null,
                waypoints: [],
              };
              for (const g of child.children) {
                if (g.tag !== 'mxGeometry') continue;
                cell.geo = { x: num(g.attrs.x), y: num(g.attrs.y), w: num(g.attrs.width), h: num(g.attrs.height), relative: g.attrs.relative === '1', offset: null };
                for (const p of g.children) {
                  if (p.tag === 'mxPoint') {
                    if (p.attrs.as === 'sourcePoint') cell.sourcePoint = pointOf(p);
                    else if (p.attrs.as === 'targetPoint') cell.targetPoint = pointOf(p);
                    else if (p.attrs.as === 'offset') cell.geo.offset = pointOf(p);
                  } else if (p.tag === 'Array' && p.attrs.as === 'points') {
                    cell.waypoints = p.children.filter((q) => q.tag === 'mxPoint').map(pointOf);
                  }
                }
              }
              if (!cells.has(id)) cells.set(id, cell);
              if (page && !page.has(id)) page.set(id, cell);
            }
            visit(child, null, page);
            continue;
          }
          visit(child, child.tag === 'UserObject' || child.tag === 'object' ? child : null, page);
        }
      };
      visit(root, null, null);
      if (pages.length === 0) pages.push(cells);
      return { cells, pages };
    }
    function readCellsSafe(xml) {
      try {
        return readCells(xml);
      } catch (_) {
        return { cells: new Map(), pages: [new Map()] };
      }
    }

    const isDrawable = (cell) => !!cell && (cell.vertex || cell.edge);

    function kindOf(cell) {
      const s = cell.styleMap;
      if (cell.edge) {
        const end = s.endArrow === undefined ? 'classic' : s.endArrow;
        const start = s.startArrow === undefined ? 'none' : s.startArrow;
        return end === 'none' && start === 'none' ? 'line' : 'arrow';
      }
      const flags = cell.flags;
      if (flags.includes('text')) return 'text';
      if (flags.includes('edgeLabel')) return 'label';
      if (flags.includes('ellipse') || s.shape === 'ellipse') return 'ellipse';
      if (flags.includes('rhombus') || s.shape === 'rhombus') return 'diamond';
      if (flags.includes('swimlane') || s.container === '1') return 'container';
      if (flags.includes('group')) return 'group';
      if (flags.includes('image') || s.shape === 'image') return 'image';
      if (s.shape) return 'shape';
      return 'rectangle';
    }

    function originOf(cells, id, depth) {
      const cell = cells.get(id);
      if (!cell || depth > 50 || !cell.vertex) return { x: 0, y: 0 };
      const box = boxOf(cells, cell, depth + 1);
      return box ? { x: box.x, y: box.y } : { x: 0, y: 0 };
    }
    /** Absolute box of a vertex in diagram coordinates, or null. */
    function boxOf(cells, cell, depth) {
      const d = depth || 0;
      if (!cell || !cell.vertex || !cell.geo || d > 50) return null;
      const parent = cells.get(cell.parent);
      if (parent && parent.edge) return null;
      const g = cell.geo;
      if (g.relative) {
        const pb = parent ? boxOf(cells, parent, d + 1) : null;
        if (!pb) return null;
        const off = g.offset || { x: 0, y: 0 };
        return { x: pb.x + g.x * pb.w + off.x, y: pb.y + g.y * pb.h + off.y, w: g.w, h: g.h };
      }
      const o = originOf(cells, cell.parent, d + 1);
      return { x: o.x + g.x, y: o.y + g.y, w: g.w, h: g.h };
    }
    /** Straight path through an edge's ends and waypoints, in diagram coordinates. */
    function edgePath(cells, edge) {
      const o = originOf(cells, edge.parent, 0);
      const end = (id, p) => {
        const cell = id ? cells.get(id) : null;
        const b = cell ? boxOf(cells, cell) : null;
        if (b) return [b.x + b.w / 2, b.y + b.h / 2];
        return p ? [o.x + p.x, o.y + p.y] : null;
      };
      return [end(edge.source, edge.sourcePoint), ...edge.waypoints.map((p) => [o.x + p.x, o.y + p.y]), end(edge.target, edge.targetPoint)].filter(Boolean);
    }

    const sameColor = (a, b) => typeof a === 'string' && a.trim().toLowerCase() === b.toLowerCase();
    /** Does the cell's own style say the user drew it? */
    const looksUser = (cell) => cell.styleMap[USER_KEY] === '1' || sameColor(cell.styleMap.strokeColor, PEN_COLOR) || sameColor(cell.styleMap.fontColor, PEN_COLOR);

    /** Ids of the agent's own cells in a diagram it drew; `keep` are ids known to be the user's. */
    function agentIdsFor(xml, keep) {
      const out = [];
      for (const cell of readCellsSafe(xml).cells.values()) {
        if (isDrawable(cell) && !(keep && keep.has(cell.id)) && !looksUser(cell)) out.push(cell.id);
      }
      return out;
    }
    /** Ids of user-drawn cells: everything the agent did not draw. */
    function userIdsOf(cells, agentIds) {
      const out = [];
      for (const cell of cells.values()) if (isDrawable(cell) && !agentIds.has(cell.id)) out.push(cell.id);
      return out;
    }

    // ---- SVG geometry ----
    const IDENTITY = [1, 0, 0, 1, 0, 0];
    const multiply = (m, n) => [
      m[0] * n[0] + m[2] * n[1],
      m[1] * n[0] + m[3] * n[1],
      m[0] * n[2] + m[2] * n[3],
      m[1] * n[2] + m[3] * n[3],
      m[0] * n[4] + m[2] * n[5] + m[4],
      m[1] * n[4] + m[3] * n[5] + m[5],
    ];
    const applyTo = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
    function parseTransform(text) {
      let m = IDENTITY;
      const re = /([a-zA-Z]+)\s*\(([^)]*)\)/g;
      let hit;
      while ((hit = re.exec(String(text || '')))) {
        const a = hit[2].split(/[\s,]+/).filter(Boolean).map(Number);
        if (a.some((v) => !Number.isFinite(v))) continue;
        if (hit[1] === 'translate') m = multiply(m, [1, 0, 0, 1, a[0] || 0, a[1] || 0]);
        else if (hit[1] === 'scale') m = multiply(m, [a[0], 0, 0, a.length > 1 ? a[1] : a[0], 0, 0]);
        else if (hit[1] === 'rotate') {
          const r = ((a[0] || 0) * Math.PI) / 180;
          const cos = Math.cos(r);
          const sin = Math.sin(r);
          const cx = a[1] || 0;
          const cy = a[2] || 0;
          m = multiply(m, [cos, sin, -sin, cos, cx - cos * cx + sin * cy, cy - sin * cx - cos * cy]);
        } else if (hit[1] === 'matrix' && a.length === 6) m = multiply(m, a);
      }
      return m;
    }

    const NEED = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7 };
    /** Points of an SVG path: `all` (with control points, for the bounding box) and `lines` (polylines along the path). */
    function pathPoints(d) {
      const all = [];
      const lines = [];
      let cur = null;
      let x = 0;
      let y = 0;
      let sx = 0;
      let sy = 0;
      let cmd = '';
      let args = [];
      const add = (px, py) => {
        all.push([px, py]);
        if (!cur) {
          cur = [[x, y]];
          lines.push(cur);
        }
        cur.push([px, py]);
      };
      const run = () => {
        const up = cmd.toUpperCase();
        const rel = cmd !== up;
        const a = args;
        const ax = (v) => (rel ? x + v : v);
        const ay = (v) => (rel ? y + v : v);
        if (up === 'M') {
          x = ax(a[0]);
          y = ay(a[1]);
          sx = x;
          sy = y;
          cur = [[x, y]];
          lines.push(cur);
          all.push([x, y]);
          cmd = rel ? 'l' : 'L';
        } else if (up === 'L' || up === 'T') {
          const nx = ax(a[0]);
          const ny = ay(a[1]);
          add(nx, ny);
          x = nx;
          y = ny;
        } else if (up === 'H') {
          const nx = ax(a[0]);
          add(nx, y);
          x = nx;
        } else if (up === 'V') {
          const ny = ay(a[0]);
          add(x, ny);
          y = ny;
        } else if (up === 'C' || up === 'S') {
          const c1 = up === 'C' ? [ax(a[0]), ay(a[1])] : [x, y];
          const o = up === 'C' ? 2 : 0;
          const c2 = [ax(a[o]), ay(a[o + 1])];
          const e = [ax(a[o + 2]), ay(a[o + 3])];
          all.push(c1, c2);
          for (const t of [0.25, 0.5, 0.75]) {
            const u = 1 - t;
            add(u * u * u * x + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * e[0], u * u * u * y + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * e[1]);
            all.pop();
          }
          add(e[0], e[1]);
          x = e[0];
          y = e[1];
        } else if (up === 'Q') {
          const c = [ax(a[0]), ay(a[1])];
          const e = [ax(a[2]), ay(a[3])];
          all.push(c);
          for (const t of [0.25, 0.5, 0.75]) {
            const u = 1 - t;
            add(u * u * x + 2 * u * t * c[0] + t * t * e[0], u * u * y + 2 * u * t * c[1] + t * t * e[1]);
            all.pop();
          }
          add(e[0], e[1]);
          x = e[0];
          y = e[1];
        } else if (up === 'A') {
          const nx = ax(a[5]);
          const ny = ay(a[6]);
          add(nx, ny);
          x = nx;
          y = ny;
        }
        args = [];
      };
      const re = /([MLHVCSQTAZmlhvcsqtaz])|(-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/g;
      let tok;
      while ((tok = re.exec(String(d || '')))) {
        if (tok[1]) {
          if (tok[1] === 'Z' || tok[1] === 'z') {
            if (cur) cur.push([sx, sy]);
            x = sx;
            y = sy;
            cur = null;
            cmd = '';
          } else cmd = tok[1];
          args = [];
        } else if (cmd) {
          args.push(Number(tok[2]));
          if (args.length === NEED[cmd.toUpperCase()]) run();
        }
      }
      return { all, lines };
    }

    const SKIP_TAGS = new Set(['switch', 'foreignObject', 'text', 'defs', 'style', 'title', 'desc', 'clipPath', 'mask', 'pattern', 'linearGradient', 'radialGradient', 'marker', 'filter', 'symbol', 'metadata']);
    const growBox = (box, x, y) => {
      if (!box) return { x0: x, y0: y, x1: x, y1: y };
      if (x < box.x0) box.x0 = x;
      if (y < box.y0) box.y0 = y;
      if (x > box.x1) box.x1 = x;
      if (y > box.y1) box.y1 = y;
      return box;
    };
    /**
     * Read draw.io's exported SVG: size, view box, and per cell the box of what it paints plus the
     * polylines of its paths. Cells are the `g[data-cell-id]` groups; a cell's own primitives exclude nested cells.
     */
    function indexSvg(svgText) {
      const doc = parseXml(String(svgText || ''));
      const root = doc.children.find((c) => c.tag === 'svg');
      if (!root) throw new Error('not an SVG');
      const width = parseFloat(root.attrs.width) || 0;
      const height = parseFloat(root.attrs.height) || 0;
      const vbNums = String(root.attrs.viewBox || '').split(/[\s,]+/).filter(Boolean).map(Number);
      const vb = vbNums.length === 4 && vbNums.every(Number.isFinite) && vbNums[2] > 0 && vbNums[3] > 0 ? { x: vbNums[0], y: vbNums[1], w: vbNums[2], h: vbNums[3] } : { x: 0, y: 0, w: width, h: height };
      const raw = new Map();
      const lines = new Map();
      let hasIds = false;
      const put = (id, m, pts, polylines) => {
        if (id == null || !pts.length) return;
        let box = raw.get(id) || null;
        for (const p of pts) {
          const q = applyTo(m, p[0], p[1]);
          box = growBox(box, q[0], q[1]);
        }
        raw.set(id, box);
        if (polylines && polylines.length) {
          const list = lines.get(id) || [];
          for (const line of polylines) if (line.length > 1) list.push(line.map((p) => applyTo(m, p[0], p[1])));
          lines.set(id, list);
        }
      };
      const walk = (node, matrix, id) => {
        if (SKIP_TAGS.has(node.tag)) return;
        const m = node.attrs.transform ? multiply(matrix, parseTransform(node.attrs.transform)) : matrix;
        let cellId = id;
        if (node.tag === 'g' && typeof node.attrs['data-cell-id'] === 'string') {
          cellId = node.attrs['data-cell-id'];
          hasIds = true;
        }
        const a = node.attrs;
        if (node.tag === 'rect' || node.tag === 'image') {
          const x = num(a.x);
          const y = num(a.y);
          const w = num(a.width);
          const hh = num(a.height);
          put(cellId, m, [[x, y], [x + w, y], [x + w, y + hh], [x, y + hh]]);
        } else if (node.tag === 'ellipse' || node.tag === 'circle') {
          const cx = num(a.cx);
          const cy = num(a.cy);
          const rx = node.tag === 'circle' ? num(a.r) : num(a.rx);
          const ry = node.tag === 'circle' ? num(a.r) : num(a.ry);
          put(cellId, m, [[cx - rx, cy - ry], [cx + rx, cy - ry], [cx + rx, cy + ry], [cx - rx, cy + ry]]);
        } else if (node.tag === 'path') {
          const pts = pathPoints(a.d);
          put(cellId, m, pts.all, pts.lines);
        } else if (node.tag === 'line') {
          const line = [[num(a.x1), num(a.y1)], [num(a.x2), num(a.y2)]];
          put(cellId, m, line, [line]);
        } else if (node.tag === 'polyline' || node.tag === 'polygon') {
          const v = String(a.points || '').split(/[\s,]+/).filter(Boolean).map(Number);
          const line = [];
          for (let k = 0; k + 1 < v.length; k += 2) line.push([v[k], v[k + 1]]);
          if (node.tag === 'polygon' && line.length) line.push(line[0]);
          put(cellId, m, line, [line]);
        }
        for (const child of node.children) walk(child, m, cellId);
      };
      for (const child of root.children) walk(child, IDENTITY, null);
      const boxes = new Map();
      for (const [id, b] of raw) boxes.set(id, { x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0 });
      return { width, height, vb, boxes, lines, hasIds };
    }

    const median = (list) => {
      const s = list.slice().sort((a, b) => a - b);
      const mid = s.length >> 1;
      return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
    };
    const linesBox = (lines) => {
      let box = null;
      for (const line of lines) for (const p of line) box = growBox(box, p[0], p[1]);
      return box ? { x: box.x0, y: box.y0, w: box.x1 - box.x0, h: box.y1 - box.y0 } : null;
    };

    /**
     * Everything the Ask view needs: selectable items with boxes in SVG coordinates, and the offset
     * between SVG and diagram coordinates (svg = diagram + offset).
     * @param cells cells of the shown page
     * @param agentIds Set of ids the agent drew
     * @param exportInfo draw.io's export message ({ modelBounds }) or null
     */
    function buildSnapshot(svgText, cells, agentIds, exportInfo, border) {
      const svg = indexSvg(svgText);
      const dxs = [];
      const dys = [];
      for (const cell of cells.values()) {
        if (!cell.vertex || num(cell.styleMap.rotation) !== 0) continue;
        const sb = svg.boxes.get(cell.id);
        const xb = boxOf(cells, cell);
        if (!sb || !xb || Math.abs(sb.w - xb.w) > 2 || Math.abs(sb.h - xb.h) > 2) continue;
        dxs.push(sb.x - xb.x);
        dys.push(sb.y - xb.y);
      }
      let dx;
      let dy;
      let offsetFrom;
      const mb = exportInfo && exportInfo.modelBounds;
      if (dxs.length) {
        dx = median(dxs);
        dy = median(dys);
        offsetFrom = 'shapes';
      } else if (mb && Number.isFinite(Number(mb.x)) && Number.isFinite(Number(mb.y))) {
        dx = border - Number(mb.x);
        dy = border - Number(mb.y);
        offsetFrom = 'bounds';
      } else {
        let box = null;
        for (const cell of cells.values()) {
          const b = boxOf(cells, cell);
          if (b) {
            box = growBox(box, b.x, b.y);
            box = growBox(box, b.x + b.w, b.y + b.h);
          } else if (cell.edge) for (const p of edgePath(cells, cell)) box = growBox(box, p[0], p[1]);
        }
        dx = box ? border - box.x0 : 0;
        dy = box ? border - box.y0 : 0;
        offsetFrom = 'estimate';
      }
      const items = [];
      for (const cell of cells.values()) {
        if (!isDrawable(cell)) continue;
        let box = svg.boxes.get(cell.id) || null;
        let lines = null;
        if (cell.edge) {
          lines = svg.lines.get(cell.id) || null;
          if (!lines || !lines.length) {
            const path = edgePath(cells, cell).map((p) => [p[0] + dx, p[1] + dy]);
            lines = path.length > 1 ? [path] : null;
            box = lines ? linesBox(lines) : null;
          }
        } else if (!box) {
          const xb = boxOf(cells, cell);
          if (xb) box = { x: xb.x + dx, y: xb.y + dy, w: xb.w, h: xb.h };
        }
        if (!box) continue;
        items.push({ id: cell.id, label: plainText(cell.value), kind: kindOf(cell), owner: agentIds.has(cell.id) ? 'agent' : 'user', edge: cell.edge, box, lines });
      }
      const byId = new Map(items.map((it) => [it.id, it]));
      return { svgText, width: svg.width, height: svg.height, vb: svg.vb, dx, dy, offsetFrom, hasIds: svg.hasIds, items, byId };
    }

    function distToSegment(px, py, a, b) {
      const vx = b[0] - a[0];
      const vy = b[1] - a[1];
      const len = vx * vx + vy * vy;
      let t = len ? ((px - a[0]) * vx + (py - a[1]) * vy) / len : 0;
      t = Math.max(0, Math.min(1, t));
      return Math.hypot(px - (a[0] + t * vx), py - (a[1] + t * vy));
    }
    /** The item under a point: the nearest connector within `tol`, else the smallest shape containing it. */
    function hitTest(items, x, y, tol) {
      let best = null;
      let bestD = Infinity;
      for (const it of items) {
        if (!it.lines) continue;
        for (const line of it.lines) {
          for (let i = 0; i + 1 < line.length; i++) {
            const d = distToSegment(x, y, line[i], line[i + 1]);
            if (d <= tol && d < bestD) {
              best = it;
              bestD = d;
            }
          }
        }
      }
      if (best) return best.id;
      let area = Infinity;
      for (const it of items) {
        if (it.lines) continue;
        const b = it.box;
        if (x >= b.x - 1 && x <= b.x + b.w + 1 && y >= b.y - 1 && y <= b.y + b.h + 1 && b.w * b.h < area) {
          best = it;
          area = b.w * b.h;
        }
      }
      return best ? best.id : null;
    }

    const boxesMeet = (a, b) => a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
    function segmentMeetsBox(a, b, box) {
      const inside = (p) => p[0] >= box.x && p[0] <= box.x + box.w && p[1] >= box.y && p[1] <= box.y + box.h;
      if (inside(a) || inside(b)) return true;
      const c = [
        [box.x, box.y],
        [box.x + box.w, box.y],
        [box.x + box.w, box.y + box.h],
        [box.x, box.y + box.h],
      ];
      const cross = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
      for (let i = 0; i < 4; i++) {
        const p = c[i];
        const q = c[(i + 1) % 4];
        if (cross(a, b, p) * cross(a, b, q) < 0 && cross(p, q, a) * cross(p, q, b) < 0) return true;
      }
      return false;
    }
    /** Ids of the items that touch the rectangle. */
    function shapesInArea(items, area) {
      if (!area || area.w <= 0 || area.h <= 0) return [];
      const out = [];
      for (const it of items) {
        if (it.lines) {
          if (it.lines.some((line) => line.some((p, i) => i + 1 < line.length && segmentMeetsBox(p, line[i + 1], area)))) out.push(it.id);
        } else if (boxesMeet(it.box, area)) out.push(it.id);
      }
      return out;
    }

    const normArea = (a) => ({ x: Math.min(a.x, a.x + a.w), y: Math.min(a.y, a.y + a.h), w: Math.abs(a.w), h: Math.abs(a.h) });
    /** A rectangle in SVG coordinates as diagram coordinates (whole numbers). */
    const toDiagram = (snap, a) => ({ x: Math.round(a.x - snap.dx), y: Math.round(a.y - snap.dy), w: Math.round(a.w), h: Math.round(a.h) });

    /** The text of the message the agent receives. Kept in English: it is read by the model, and the user's words follow verbatim. */
    function buildAskText(o) {
      const line = (it) => `- ${it.id} — ${it.label ? `"${it.label}"` : 'no label'} (${it.kind}, drawn by ${it.owner === 'user' ? 'the user' : 'you'})`;
      const cap = (list) => (list.length > 30 ? list.slice(0, 30).map(line).concat(`- … and ${list.length - 30} more`) : list.map(line));
      const out = [`[Diagram ${o.kind === 'request' ? 'request' : 'question'}]`, String(o.text || '').trim(), ''];
      if (o.selected.length) out.push(`Selected shapes (${o.selected.length}):`, ...cap(o.selected));
      if (o.area) {
        out.push(`Marked area in diagram coordinates: x=${o.area.x}, y=${o.area.y}, width=${o.area.w}, height=${o.area.h}.`);
        if (o.areaShapes.length) out.push(`Shapes in the area (${o.areaShapes.length}):`, ...cap(o.areaShapes));
        else out.push('No shape touches the area.');
      }
      if (!o.selected.length && !o.area) out.push('Nothing is marked: this is about the whole diagram.');
      out.push(o.shared ? 'The diagram was shared just now: diagram_get returns its XML and lists the user-drawn shapes.' : 'The diagram could not be shared, so diagram_get may be out of date.');
      if (o.images === 'marked') out.push('Images: first the marked part, then the whole diagram with the marks in red (selected shapes outlined, the area dashed).');
      else if (o.images === 'overview') out.push('Image: the whole diagram.');
      return out.join('\n');
    }

    /**
     * The same SVG with another pixel size, so the browser rasterises it sharply at that size.
     * The view box stays as it is: draw.io places labels with CSS offsets that a moved view box loses.
     */
    function svgSized(svgText, outW, outH) {
      const m = /<svg\b[^>]*>/.exec(svgText);
      if (!m) return svgText;
      const set = (tag, name, value) => {
        const re = new RegExp('\\s' + name + '\\s*=\\s*(?:"[^"]*"|\'[^\']*\')');
        const text = ' ' + name + '="' + value + '"';
        return re.test(tag) ? tag.replace(re, text) : tag.replace(/^<svg\b/, '<svg' + text);
      };
      let tag = m[0];
      tag = set(tag, 'width', Math.round(outW) + 'px');
      tag = set(tag, 'height', Math.round(outH) + 'px');
      return svgText.slice(0, m.index) + tag + svgText.slice(m.index + m[0].length);
    }
    const svgDataUri = (svg) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);

    /** The region the first image shows: the marked area and the selected shapes (with a margin); null when nothing is marked. */
    function focusRegion(snap, ids, area) {
      let box = null;
      if (area) {
        box = growBox(box, area.x, area.y);
        box = growBox(box, area.x + area.w, area.y + area.h);
      }
      for (const id of ids) {
        const it = snap.byId.get(id);
        if (!it) continue;
        box = growBox(box, it.box.x - 24, it.box.y - 24);
        box = growBox(box, it.box.x + it.box.w + 24, it.box.y + it.box.h + 24);
      }
      if (!box) return null;
      const vb = snap.vb;
      let x0 = Math.max(vb.x, box.x0);
      let y0 = Math.max(vb.y, box.y0);
      let x1 = Math.min(vb.x + vb.w, box.x1);
      let y1 = Math.min(vb.y + vb.h, box.y1);
      // Keep very small marks readable.
      const padX = Math.max(0, 80 - (x1 - x0)) / 2;
      const padY = Math.max(0, 80 - (y1 - y0)) / 2;
      x0 = Math.max(vb.x, x0 - padX);
      x1 = Math.min(vb.x + vb.w, x1 + padX);
      y0 = Math.max(vb.y, y0 - padY);
      y1 = Math.min(vb.y + vb.h, y1 + padY);
      if (x1 - x0 < 1 || y1 - y0 < 1) return null;
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }

    /**
     * Pixels per SVG unit for a picture of `region`: its long edge reaches IMAGE_EDGE at most, and the
     * whole diagram, which is rendered at the same scale, stays within what a browser will decode.
     */
    function rasterScale(vb, region, maxScale) {
      const whole = Math.min(8192 / Math.max(vb.w, vb.h), Math.sqrt(32e6 / (vb.w * vb.h)));
      return Math.max(0.02, Math.min(maxScale, IMAGE_EDGE / Math.max(region.w, region.h), whole));
    }

    const pure = {
      decodeEntities, parseXml, parseStyle, plainText, readCells, kindOf, boxOf, edgePath, looksUser, agentIdsFor, userIdsOf,
      parseTransform, pathPoints, indexSvg, buildSnapshot, hitTest, shapesInArea, normArea, toDiagram, buildAskText, svgSized, focusRegion, rasterScale,
      PEN_COLOR, EDITOR_CONFIG,
    };
    if (window.__DRAWIO_CANVAS_TEST__ && typeof window.__DRAWIO_CANVAS_TEST__ === 'object') Object.assign(window.__DRAWIO_CANVAS_TEST__, pure, { trackSelection, describeSelection, applyPatchLive });

    // ======================================================================
    // Browser helpers
    // ======================================================================
    /** Expand compressed `<diagram>` bodies (base64, raw deflate, URI-encoded). draw.io normally sends plain XML. */
    async function expandXml(xml) {
      if (typeof xml !== 'string' || !/<diagram\b[^>]*>\s*[^<\s]/.test(xml) || typeof window.DecompressionStream !== 'function') return xml;
      const re = /(<diagram\b[^>]*>)([^<]+)(<\/diagram>)/g;
      let out = '';
      let last = 0;
      let m;
      while ((m = re.exec(xml))) {
        let body = m[2];
        try {
          const bytes = Uint8Array.from(window.atob(body.trim()), (c) => c.charCodeAt(0));
          const stream = new Blob([bytes]).stream().pipeThrough(new window.DecompressionStream('deflate-raw'));
          body = decodeURIComponent(await new Response(stream).text());
        } catch (_) {
          body = m[2];
        }
        out += xml.slice(last, m.index) + m[1] + body + m[3];
        last = m.index + m[0].length;
      }
      return out + xml.slice(last);
    }

    /** The SVG text of draw.io's export message (`asText`, or a data URI on older editors). */
    function svgFromExport(data) {
      const text = String(data || '');
      if (!text.startsWith('data:')) return text;
      const comma = text.indexOf(',');
      const body = text.slice(comma + 1);
      if (/;base64/i.test(text.slice(0, comma))) {
        const bytes = Uint8Array.from(window.atob(body), (c) => c.charCodeAt(0));
        return new TextDecoder('utf-8').decode(bytes);
      }
      return decodeURIComponent(body);
    }

    function loadImage(uri) {
      return new Promise((resolve, reject) => {
        const img = new Image();
        const timer = window.setTimeout(() => reject(new Error('image timeout')), 15000);
        img.onload = () => {
          window.clearTimeout(timer);
          resolve(img);
        };
        img.onerror = () => {
          window.clearTimeout(timer);
          reject(new Error('image decode failed'));
        };
        img.src = uri;
      });
    }

    /** Draw a part of the snapshot to a JPEG data URL; `paint(ctx, k)` adds marks in SVG coordinates. */
    async function rasterise(snap, region, maxScale, paint) {
      const vb = snap.vb;
      const k = rasterScale(vb, region, maxScale);
      const outW = Math.max(1, Math.round(region.w * k));
      const outH = Math.max(1, Math.round(region.h * k));
      // The whole SVG is rendered at the wanted scale and the part is cut out of it.
      const img = await loadImage(svgDataUri(svgSized(snap.svgText, vb.w * k, vb.h * k)));
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const g = canvas.getContext('2d');
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, outW, outH);
      g.drawImage(img, -(region.x - vb.x) * k, -(region.y - vb.y) * k, vb.w * k, vb.h * k);
      if (paint) {
        g.save();
        g.scale(k, k);
        g.translate(-region.x, -region.y);
        paint(g, k);
        g.restore();
      }
      return canvas.toDataURL('image/jpeg', 0.86); // throws when the canvas is tainted
    }

    /** Images for the message: [marked part, whole diagram with marks outlined], or [whole diagram] when nothing is marked. */
    async function renderAskImages(snap, ids, area) {
      const focus = focusRegion(snap, ids, area);
      const marked = ids.length > 0 || !!area;
      const overview = await rasterise(snap, snap.vb, 2, (g, k) => {
        if (!marked) return;
        g.strokeStyle = '#e03131';
        g.lineWidth = Math.max(2, 2.5 / k);
        g.lineJoin = 'round';
        g.lineCap = 'round';
        for (const id of ids) {
          const it = snap.byId.get(id);
          if (!it) continue;
          if (it.lines) {
            // A connector is traced along its path; a box around it would read as an area.
            g.save();
            g.globalAlpha = 0.45;
            g.lineWidth = Math.max(7, 7 / k);
            for (const line of it.lines) {
              g.beginPath();
              line.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
              g.stroke();
            }
            g.restore();
          } else g.strokeRect(it.box.x - 3, it.box.y - 3, it.box.w + 6, it.box.h + 6);
        }
        if (area) {
          g.setLineDash([10 / k, 6 / k]);
          g.strokeRect(area.x, area.y, area.w, area.h);
        }
      });
      const out = [];
      if (focus) out.push({ uri: await rasterise(snap, focus, 3, null), name: 'diagram-marked.jpg' });
      out.push({ uri: overview, name: 'diagram-overview.jpg' });
      return out;
    }

    const imagePart = (uri, name) => {
      const comma = uri.indexOf(',');
      const mediaType = /^data:image\/png/i.test(uri) ? 'image/png' : 'image/jpeg';
      return { type: 'image', mediaType, data: uri.slice(comma + 1), name };
    };
    const errText = (error) => (error instanceof Error ? error.message : error && error.message ? String(error.message) : String(error));

    // ======================================================================
    // Host calls, the local editor, selection context and partial edits
    // ======================================================================
    let workingBase = null;
    function bases() {
      const list = [];
      if (workingBase) list.push(workingBase);
      for (const b of [new URL('./', document.baseURI).href, new URL('/', window.location.href).href]) if (!list.includes(b)) list.push(b);
      return list;
    }
    async function rpc(method, args) {
      const init = { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-dsh-drawio-canvas': '1' }, body: JSON.stringify({ method, args: args || {} }) };
      for (const base of bases()) {
        let response;
        try {
          response = await fetch(new URL(RPC_PATH, base).href, init);
        } catch (_) {
          continue;
        }
        let json = null;
        try {
          json = await response.json();
        } catch (_) {
          json = null;
        }
        if (!json || typeof json.ok !== 'boolean') continue;
        workingBase = base;
        if (json.ok) return json.value;
        throw new Error(json.error && json.error.message ? json.error.message : 'failed');
      }
      throw new Error('route');
    }

    /** Which editor to load: the one this plugin serves (same origin, selection tracking), else the hosted embed. */
    let editorChoice = null;
    function chooseEditor() {
      if (!editorChoice) {
        editorChoice = rpc('editor.info').then(
          (info) =>
            info && info.local
              ? { local: true, origin: window.location.origin, url: new URL(LOCAL_PATH, workingBase || bases()[0]).href + '?' + EMBED_PARAMS + LOCAL_PARAMS, version: info.version }
              : { local: false, origin: EMBED_ORIGIN, url: EMBED_URL },
          () => ({ local: false, origin: EMBED_ORIGIN, url: EMBED_URL }),
        );
      }
      return editorChoice;
    }

    /** Hand a selection to the Panel context plugin (queued until it loads). */
    function pcPublish(sessionId, entry) {
      const api = window.__dshPanelContext;
      if (api && typeof api.publish === 'function') return api.publish(sessionId, PANEL, entry);
      const queue = window.__dshPanelContextQueue || (window.__dshPanelContextQueue = new Map());
      queue.set(sessionId + '\n' + PANEL, [sessionId, PANEL, entry]);
    }
    const pcWantsImages = () => {
      const api = window.__dshPanelContext;
      return !api || typeof api.wantsImages !== 'function' || api.wantsImages();
    };

    const KIND_OF_SHAPE = (style) => {
      const map = parseStyle(style).map;
      const shape = map.shape || '';
      if (map.ellipse !== undefined || shape === 'ellipse' || /^ellipse/.test(String(style))) return 'ellipse';
      if (shape === 'rhombus' || /^rhombus/.test(String(style))) return 'diamond';
      if (map.text !== undefined || /^text;/.test(String(style))) return 'text';
      if (shape === 'image' || map.image) return 'image';
      if (map.swimlane !== undefined || shape === 'swimlane' || map.container === '1') return 'container';
      if (map.group !== undefined || /^group/.test(String(style))) return 'group';
      return shape ? 'shape' : 'rectangle';
    };

    /**
     * Describe the editor's current selection for the agent. Runs in this page on the same-origin editor's objects.
     * @returns null when nothing is selected, else { entry fields for Panel context, ids, areaSvg? }.
     */
    function describeSelection(ui, area, agentIds, rev, tr) {
      const graph = ui.editor.graph;
      const model = graph.getModel();
      const view = graph.view;
      const s = view.scale || 1;
      const t = view.translate;
      const root = model.getRoot();
      const cells = graph
        .getSelectionCells()
        .filter((c) => c && c !== root && model.getParent(c) !== root)
        .slice(0, 200);
      if (!cells.length && !area) return null;
      const r = (v) => Math.round(v * 10) / 10;
      const box = (cell) => {
        const st = view.getState(cell);
        if (st && st.width + st.height > 0) return { x: r(st.x / s - t.x), y: r(st.y / s - t.y), width: r(st.width / s), height: r(st.height / s) };
        const g = model.getGeometry(cell);
        return g ? { x: r(g.x), y: r(g.y), width: r(g.width), height: r(g.height) } : null;
      };
      const labelOf = (cell) => {
        let v = '';
        try {
          v = graph.convertValueToString(cell);
        } catch (_) {
          v = typeof cell.value === 'string' ? cell.value : '';
        }
        return plainText(String(v || ''), 120);
      };
      const isLayer = (c) => !c || c === root || model.getParent(c) === root;
      const styleMapOf = (cell) => parseStyle(model.getStyle(cell) || '').map;
      const ownerOf = (cell) => {
        const m = styleMapOf(cell);
        if (m[USER_KEY] === '1' || String(m.strokeColor || '').toLowerCase() === PEN_COLOR.toLowerCase()) return 'user';
        if (agentIds && agentIds.size) return agentIds.has(cell.id) ? 'ai' : 'user';
        return 'ai';
      };
      const kindOf = (cell) => (model.isEdge(cell) ? 'edge' : model.getChildCount(cell) > 0 && !model.isEdge(model.getChildAt(cell, 0)) ? 'group' : KIND_OF_SHAPE(model.getStyle(cell)));
      const ref = (cell) => (cell && !isLayer(cell) ? { id: cell.id, label: labelOf(cell) } : null);
      const selected = new Set(cells.map((c) => c.id));
      const describe = (cell) => {
        const parent = model.getParent(cell);
        const item = { id: cell.id, label: labelOf(cell), type: model.isEdge(cell) ? 'edge' : 'vertex', kind: kindOf(cell), drawnBy: ownerOf(cell), geometry: box(cell) };
        if (!isLayer(parent)) item.parent = ref(parent);
        if (model.isEdge(cell)) {
          item.source = ref(model.getTerminal(cell, true));
          item.target = ref(model.getTerminal(cell, false));
        } else {
          const n = model.getChildCount(cell);
          if (n) {
            const kids = [];
            for (let i = 0; i < n && kids.length < 12; i++) {
              const c = model.getChildAt(cell, i);
              if (!model.isEdge(c)) kids.push(ref(c));
            }
            item.children = kids;
            if (n > kids.length) item.childCount = n;
          }
          const edges = model.getEdges(cell) || [];
          const links = [];
          for (const e of edges) {
            if (links.length >= 12) break;
            const src = model.getTerminal(e, true);
            const out = src === cell;
            const other = model.getTerminal(e, !out);
            links.push({ edge: e.id, label: labelOf(e), direction: out ? 'out' : 'in', other: ref(other), otherSelected: !!(other && selected.has(other.id)) });
          }
          if (links.length) item.connections = links;
        }
        return item;
      };
      const list = cells.slice(0, 40).map(describe);
      const type = area ? 'area' : cells.length === 1 ? (model.isEdge(cells[0]) ? 'edge' : 'single') : 'multiple';
      const selection = { type, count: cells.length, cells: list };
      if (cells.length > list.length) selection.more = cells.length - list.length;
      if (area) selection.area = { x: r(area.x), y: r(area.y), width: r(area.w), height: r(area.h) };
      // bounding box of everything selected, for orientation
      const boxes = list.map((c) => c.geometry).filter(Boolean).concat(area ? [{ x: area.x, y: area.y, width: area.w, height: area.h }] : []);
      if (boxes.length) {
        const x0 = Math.min(...boxes.map((b) => b.x));
        const y0 = Math.min(...boxes.map((b) => b.y));
        const x1 = Math.max(...boxes.map((b) => b.x + b.width));
        const y1 = Math.max(...boxes.map((b) => b.y + b.height));
        selection.boundingBox = { x: r(x0), y: r(y0), width: r(x1 - x0), height: r(y1 - y0) };
      }
      const nameOf = (c) => c.label || (c.type === 'edge' && c.source && c.target ? `${c.source.label || c.source.id} → ${c.target.label || c.target.id}` : tr('kind.' + (c.kind === 'edge' ? 'arrow' : c.kind)));
      let chip;
      if (type === 'area') chip = tr('chip.area') + (cells.length ? ` (${cells.length})` : '');
      else if (cells.length === 1) chip = nameOf(list[0]);
      else {
        const names = list.slice(0, 2).map(nameOf).join(', ');
        chip = cells.length > 2 ? `${names} +${cells.length - 2}` : names;
      }
      const page = ui.currentPage && typeof ui.currentPage.getName === 'function' ? ui.currentPage.getName() : undefined;
      const payload = { type: 'diagram_selection', revision: rev || undefined, page, selection };
      let context = JSON.stringify(payload);
      if (context.length > 20000) {
        selection.cells = list.slice(0, 10);
        selection.more = cells.length - 10;
        context = JSON.stringify(payload);
      }
      // the selected cells' own XML, for diagram_get_selection (not sent with the message)
      const xml = {};
      let budget = 60000;
      const win = ui.editor.graph.container.ownerDocument.defaultView;
      for (const cell of cells.slice(0, 20)) {
        try {
          const text = win.mxUtils.getXml(new win.mxCodec().encode(cell));
          if (text.length > budget) break;
          budget -= text.length;
          xml[cell.id] = text;
        } catch (_) {
          /* skip */
        }
      }
      const sig = [rev || 0, area ? [area.x, area.y, area.w, area.h].map(Math.round).join(',') : '', cells.map((c) => c.id).sort().join(',')].join('|');
      return {
        entry: { title: tr('tab.title'), chip, sig, context: 'Diagram selection (JSON):\n' + context, detail: { xml } },
        ids: cells.map((c) => c.id),
        area,
      };
    }

    /**
     * Follow the editor's selection: clicks, shift-clicks, rubber-band areas, keyboard selection, and changes to
     * the selected cells. Calls `onChange()` (callers debounce); never touches the diagram.
     */
    function trackSelection(win, ui, onChange) {
      const graph = ui.editor.graph;
      const model = graph.getModel();
      const sel = graph.getSelectionModel();
      const state = { area: null };
      let inRegion = false;
      const ownSelectRegion = Object.prototype.hasOwnProperty.call(graph, 'selectRegion');
      const original = graph.selectRegion;
      graph.selectRegion = function (rect, evt) {
        const s = graph.view.scale || 1;
        const t = graph.view.translate;
        const area = { x: rect.x / s - t.x, y: rect.y / s - t.y, w: rect.width / s, h: rect.height / s };
        inRegion = true;
        try {
          return original.apply(this, arguments);
        } finally {
          inRegion = false;
          state.area = area.w > 2 && area.h > 2 ? area : null;
          onChange();
        }
      };
      const onSelection = () => {
        if (!inRegion) state.area = null;
        onChange();
      };
      const onModel = () => {
        if (state.area || !graph.isSelectionEmpty()) onChange();
      };
      // Empty rubber bands have no cells, so clearing them emits no selection event.
      const resetArea = () => {
        if (!state.area || inRegion) return;
        state.area = null;
        onChange();
      };
      const onKey = event => { if (event.key === 'Escape') resetArea(); };
      graph.container.addEventListener('pointerdown', resetArea, true);
      win.addEventListener('keydown', onKey, true);
      sel.addListener(win.mxEvent.CHANGE, onSelection);
      model.addListener(win.mxEvent.CHANGE, onModel);
      return {
        state,
        clearArea() {
          state.area = null;
        },
        dispose() {
          graph.container.removeEventListener('pointerdown', resetArea, true);
          win.removeEventListener('keydown', onKey, true);
          sel.removeListener(onSelection);
          model.removeListener(onModel);
          if (ownSelectRegion) graph.selectRegion = original;
          else delete graph.selectRegion;
        },
      };
    }

    /** Apply diagram_patch to the live editor model in one undoable step. @returns problems found (ids). */
    function applyPatchLive(win, graph, patch) {
      const model = graph.getModel();
      const problems = [];
      model.beginUpdate();
      try {
        if (patch.remove && patch.remove.length) {
          const cells = patch.remove.map((id) => model.getCell(id)).filter(Boolean);
          patch.remove.filter((id) => !model.getCell(id)).forEach((id) => problems.push(`remove ${id}: not found`));
          if (cells.length) graph.removeCells(cells, true);
        }
        for (const u of patch.update || []) {
          const cell = model.getCell(u.id);
          if (!cell) {
            problems.push(`update ${u.id}: not found`);
            continue;
          }
          if (typeof u.value === 'string') model.setValue(cell, u.value);
          if (typeof u.style === 'string') model.setStyle(cell, u.style);
          if (u.geometry) {
            const old = model.getGeometry(cell);
            const g = old ? old.clone() : new win.mxGeometry(0, 0, 0, 0);
            for (const k of ['x', 'y', 'width', 'height']) if (Number.isFinite(u.geometry[k])) g[k] = u.geometry[k];
            model.setGeometry(cell, g);
          }
          if (typeof u.parent === 'string') {
            const parent = model.getCell(u.parent);
            if (parent) model.add(parent, cell);
            else problems.push(`update ${u.id}: parent ${u.parent} not found`);
          }
        }
        if (patch.add) {
          const doc = win.mxUtils.parseXml('<root>' + patch.add + '</root>');
          const nodes = Array.from(doc.documentElement.childNodes).filter((n) => n.nodeType === 1 && n.nodeName === 'mxCell');
          const codec = new win.mxCodec(doc);
          const created = {};
          codec.lookup = (id) => model.getCell(id) || created[id] || null;
          const fresh = [];
          for (const node of nodes) {
            const id = node.getAttribute('id');
            if (!id || model.getCell(id)) {
              problems.push(`add ${id || '(no id)'}: ${id ? 'id already used' : 'missing id'}`);
              continue;
            }
            const cell = codec.getObject(id);
            if (cell) {
              created[id] = cell;
              fresh.push(cell);
            }
          }
          const fallback = model.getChildAt(model.getRoot(), 0);
          const pending = fresh.slice();
          for (let guard = 0; pending.length && guard < 50; guard++) {
            for (let i = 0; i < pending.length; i++) {
              const cell = pending[i];
              let parent = cell.parent;
              if (parent && created[parent.id] === parent && !model.contains(parent)) continue; // its parent comes first
              if (!parent || !(model.contains(parent) || created[parent.id])) parent = fallback;
              cell.parent = null;
              model.add(parent, cell);
              pending.splice(i--, 1);
            }
          }
          pending.forEach((c) => problems.push(`add ${c.id}: parent not found`));
        }
      } finally {
        model.endUpdate();
      }
      return problems;
    }

    /** The same patch on draw.io XML text (for the hosted editor, where the model is out of reach). */
    function applyPatchToXml(xmlText, patch) {
      const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
      if (doc.getElementsByTagName('parsererror').length) throw new Error('unreadable diagram');
      const root = doc.getElementsByTagName('root')[0];
      if (!root) throw new Error('no <root> in the diagram');
      const cells = () => Array.from(root.children).filter((n) => n.nodeName === 'mxCell' || n.getAttribute('id'));
      const byId = (id) => cells().find((n) => n.getAttribute('id') === id);
      const problems = [];
      if (patch.remove && patch.remove.length) {
        const gone = new Set(patch.remove.filter((id) => byId(id)));
        patch.remove.filter((id) => !gone.has(id)).forEach((id) => problems.push(`remove ${id}: not found`));
        let grew = true;
        while (grew) {
          grew = false;
          for (const n of cells()) {
            const id = n.getAttribute('id');
            if (gone.has(id)) continue;
            const cell = n.nodeName === 'mxCell' ? n : n.querySelector('mxCell') || n;
            if (gone.has(cell.getAttribute('parent')) || gone.has(cell.getAttribute('source')) || gone.has(cell.getAttribute('target'))) {
              gone.add(id);
              grew = true;
            }
          }
        }
        for (const n of cells()) if (gone.has(n.getAttribute('id'))) root.removeChild(n);
      }
      for (const u of patch.update || []) {
        const n = byId(u.id);
        if (!n) {
          problems.push(`update ${u.id}: not found`);
          continue;
        }
        const cell = n.nodeName === 'mxCell' ? n : n.querySelector('mxCell') || n;
        if (typeof u.value === 'string') (n.nodeName === 'mxCell' ? n : n).setAttribute(n.nodeName === 'mxCell' ? 'value' : 'label', u.value);
        if (typeof u.style === 'string') cell.setAttribute('style', u.style);
        if (typeof u.parent === 'string') cell.setAttribute('parent', u.parent);
        if (u.geometry) {
          let g = Array.from(cell.children).find((c) => c.nodeName === 'mxGeometry');
          if (!g) {
            g = doc.createElement('mxGeometry');
            g.setAttribute('as', 'geometry');
            cell.appendChild(g);
          }
          for (const k of ['x', 'y', 'width', 'height']) if (Number.isFinite(u.geometry[k])) g.setAttribute(k, String(u.geometry[k]));
        }
      }
      if (patch.add) {
        const extra = new DOMParser().parseFromString('<root>' + patch.add + '</root>', 'application/xml');
        if (extra.getElementsByTagName('parsererror').length) problems.push('add: unreadable XML');
        else
          for (const n of Array.from(extra.documentElement.children)) {
            if (byId(n.getAttribute('id'))) problems.push(`add ${n.getAttribute('id')}: id already used`);
            else root.appendChild(doc.importNode(n, true));
          }
      }
      return { xml: new XMLSerializer().serializeToString(doc), problems };
    }

    // diagram_patch calls in the loaded conversation, after the latest diagram_set
    const patchArgs = new Map();
    function patchesAfterSet(snapshot) {
      const nodes = snapshot && snapshot.legacy ? snapshot.legacy.nodes : null;
      if (!nodes) return [];
      const out = [];
      for (let i = nodes.length - 1; i >= 0; i--) {
        const node = nodes[i];
        if (node.kind !== 'tool-result' || node.isError) continue;
        if (node.name === 'diagram_set') break;
        if (node.name !== 'diagram_patch') continue;
        if (!patchArgs.has(node.callId)) {
          let args = null;
          try {
            args = JSON.parse(node.call ? node.call.argsRaw : '');
          } catch (_) {
            args = null;
          }
          patchArgs.set(node.callId, args && typeof args === 'object' ? { add: typeof args.add === 'string' ? args.add : '', update: Array.isArray(args.update) ? args.update : [], remove: Array.isArray(args.remove) ? args.remove : [] } : null);
        }
        if (patchArgs.get(node.callId)) out.push(node.callId);
      }
      return out.reverse();
    }
    const selectPatchKey = (snapshot) => patchesAfterSet(snapshot).join(',');
    const patchesAfterSetIds = (key) => (key ? key.split(',').filter(Boolean) : []);

    // ---- reading the agent's latest diagram_set call from the loaded conversation ----
    const parsed = new Map();
    function latestSet(snapshot) {
      const nodes = snapshot && snapshot.legacy ? snapshot.legacy.nodes : null;
      if (!nodes) return null;
      for (let i = nodes.length - 1; i >= 0; i--) {
        const node = nodes[i];
        if (node.kind !== 'tool-result' || node.name !== 'diagram_set' || node.isError) continue;
        if (parsed.has(node.callId)) {
          const hit = parsed.get(node.callId);
          if (hit) return hit;
          continue;
        }
        let hit = null;
        try {
          const args = JSON.parse(node.call ? node.call.argsRaw : '');
          if (args && typeof args.xml === 'string') hit = { id: node.callId, xml: args.xml };
        } catch (_) {
          hit = null;
        }
        parsed.set(node.callId, hit);
        if (hit) return hit;
      }
      return null;
    }
    const selectLatestId = (snapshot) => {
      const hit = latestSet(snapshot);
      return hit ? hit.id : '';
    };
    const selectLatestXml = (snapshot) => {
      const hit = latestSet(snapshot);
      return hit ? hit.xml : '';
    };

    function readStore(sessionId) {
      try {
        const raw = window.localStorage.getItem(storeKey(sessionId));
        return raw ? JSON.parse(raw) : null;
      } catch (_) {
        return null;
      }
    }
    function writeStore(sessionId, value) {
      try {
        window.localStorage.setItem(storeKey(sessionId), JSON.stringify(value));
      } catch (_) {
        /* storage full or unavailable: the diagram still lives in the editor */
      }
    }

    function OpenIcon() {
      return h(
        'svg',
        { viewBox: '0 0 16 16', width: 16, height: 16, fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: false },
        h('rect', { x: 1.5, y: 2, width: 5.5, height: 4, rx: 1 }),
        h('rect', { x: 9, y: 10, width: 5.5, height: 4, rx: 1 }),
        h('path', { d: 'M4.25 6v3a1 1 0 0 0 1 1H9' }),
      );
    }

    // ======================================================================
    // Ask view: pick shapes or an area on a snapshot, then write a question or request
    // ======================================================================
    function AskView({ tr, snap, busy, error, onCancel, onSend }) {
      const [tool, setTool] = useState('shapes');
      const [selected, setSelected] = useState([]);
      const [area, setArea] = useState(null);
      const [kind, setKind] = useState('question');
      const [text, setText] = useState('');
      const [zoom, setZoom] = useState(0); // 0 follows the fitted scale
      const [fit, setFit] = useState(1);
      const [hover, setHover] = useState('');
      const [showAll, setShowAll] = useState(false);
      const rootRef = useRef(null);
      const viewRef = useRef(null);
      const stageRef = useRef(null);
      const drag = useRef(null);
      const vb = snap.vb;
      const scale = zoom || fit;

      useEffect(() => {
        const el = viewRef.current;
        if (!el) return undefined;
        const compute = () => {
          const s = Math.min((el.clientWidth - 24) / vb.w, (el.clientHeight - 24) / vb.h);
          setFit(Math.max(0.05, Math.min(2, Number.isFinite(s) && s > 0 ? s : 1)));
        };
        compute();
        if (typeof window.ResizeObserver !== 'function') return undefined;
        const observer = new window.ResizeObserver(compute);
        observer.observe(el);
        return () => observer.disconnect();
      }, [vb.w, vb.h]);

      useEffect(() => {
        if (rootRef.current) rootRef.current.focus();
      }, []);

      const at = (event) => {
        const r = stageRef.current.getBoundingClientRect();
        return { x: vb.x + (event.clientX - r.left) / scale, y: vb.y + (event.clientY - r.top) / scale };
      };
      const onPointerDown = (event) => {
        if (busy || event.button !== 0 || tool !== 'area') return;
        const p = at(event);
        drag.current = p;
        setArea({ x: p.x, y: p.y, w: 0, h: 0 });
        if (event.currentTarget.setPointerCapture) event.currentTarget.setPointerCapture(event.pointerId);
      };
      const onPointerMove = (event) => {
        const p = at(event);
        if (drag.current) {
          setArea(normArea({ x: drag.current.x, y: drag.current.y, w: p.x - drag.current.x, h: p.y - drag.current.y }));
        } else if (tool === 'shapes') {
          const id = hitTest(snap.items, p.x, p.y, 6 / scale) || '';
          if (id !== hover) setHover(id);
        }
      };
      const onPointerUp = () => {
        if (!drag.current) return;
        drag.current = null;
        setArea((a) => (a && a.w >= 3 && a.h >= 3 ? a : null));
      };
      const onClick = (event) => {
        if (busy || tool !== 'shapes') return;
        const p = at(event);
        const id = hitTest(snap.items, p.x, p.y, 6 / scale);
        if (!id) return;
        setSelected((list) => (list.includes(id) ? list.filter((v) => v !== id) : list.concat(id)));
      };

      const areaIds = useMemo(() => (area && !drag.current ? shapesInArea(snap.items, area) : area ? shapesInArea(snap.items, area) : []), [snap, area]);
      const areaOnly = areaIds.filter((id) => !selected.includes(id));
      const nameOf = (it) => it.label || tr('ask.noLabel', { kind: tr('kind.' + it.kind) });

      const send = () => {
        if (busy || !text.trim()) return;
        onSend({ kind, text: text.trim(), selected, area: area && area.w >= 3 && area.h >= 3 ? area : null });
      };
      const onKeyDown = (event) => {
        if (event.key === 'Escape' && !busy) {
          event.stopPropagation();
          onCancel();
        } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          send();
        }
      };

      const outline = (id, className) => {
        const it = snap.byId.get(id);
        if (!it) return null;
        if (it.lines) {
          return h(
            React.Fragment,
            { key: className + id },
            it.lines.map((line, i) => h('polyline', { key: i, className: className === 'dc-hl-sel' ? 'dc-hl-line' : className, points: line.map((p) => p[0] + ',' + p[1]).join(' ') })),
          );
        }
        return h('rect', { key: className + id, className, x: it.box.x - 2, y: it.box.y - 2, width: it.box.w + 4, height: it.box.h + 4, rx: 3 });
      };

      const chip = (id, removable) => {
        const it = snap.byId.get(id);
        if (!it) return null;
        const name = nameOf(it);
        return h(
          'span',
          { key: (removable ? 's' : 'a') + id, className: 'dc-chip' + (it.owner === 'user' ? ' dc-chip-user' : '') + (removable ? '' : ' dc-chip-area'), title: name },
          h('span', { className: 'dc-chip-owner' }, tr(it.owner === 'user' ? 'ask.owner.user' : 'ask.owner.agent')),
          h('span', { className: 'dc-chip-text' }, name),
          removable
            ? h('button', { type: 'button', className: 'dc-chip-x', 'aria-label': tr('ask.remove', { name }), disabled: busy, onClick: () => setSelected((list) => list.filter((v) => v !== id)) }, '×')
            : null,
        );
      };
      const CHIP_CAP = 12;
      const shownSelected = showAll ? selected : selected.slice(0, CHIP_CAP);
      const shownArea = showAll ? areaOnly : areaOnly.slice(0, Math.max(0, CHIP_CAP - shownSelected.length));
      const hidden = selected.length + areaOnly.length - shownSelected.length - shownArea.length;
      const nothing = selected.length === 0 && !area;

      return h(
        'div',
        { className: 'dc-ask', ref: rootRef, tabIndex: -1, role: 'dialog', 'aria-label': tr('ask.title'), onKeyDown },
        h(
          'div',
          { className: 'dc-ask-bar' },
          h('span', { className: 'dc-ask-title' }, tr('ask.title')),
          h(
            'span',
            { className: 'dc-seg', role: 'group' },
            h('button', { type: 'button', 'aria-pressed': tool === 'shapes', onClick: () => setTool('shapes') }, tr('ask.tool.shapes')),
            h('button', { type: 'button', 'aria-pressed': tool === 'area', onClick: () => setTool('area') }, tr('ask.tool.area')),
          ),
          h('button', { type: 'button', className: 'dc-btn dc-btn-icon', title: tr('ask.zoomOut'), 'aria-label': tr('ask.zoomOut'), onClick: () => setZoom(Math.max(0.05, scale / 1.25)) }, '−'),
          h('button', { type: 'button', className: 'dc-btn dc-btn-icon', title: tr('ask.zoomIn'), 'aria-label': tr('ask.zoomIn'), onClick: () => setZoom(Math.min(8, scale * 1.25)) }, '+'),
          h('button', { type: 'button', className: 'dc-btn', onClick: () => setZoom(0) }, tr('ask.fit')),
        ),
        h(
          'div',
          { className: 'dc-ask-view', ref: viewRef },
          h(
            'div',
            {
              className: 'dc-stage dc-tool-' + tool,
              ref: stageRef,
              style: { width: Math.round(vb.w * scale) + 'px', height: Math.round(vb.h * scale) + 'px' },
              onPointerDown,
              onPointerMove,
              onPointerUp,
              onPointerCancel: onPointerUp,
              onPointerLeave: () => {
                if (!drag.current && hover) setHover('');
              },
              onClick,
            },
            h('img', { src: snap.uri, alt: '', draggable: false }),
            h(
              'svg',
              { viewBox: [vb.x, vb.y, vb.w, vb.h].join(' '), preserveAspectRatio: 'none', 'aria-hidden': true, focusable: false },
              areaOnly.map((id) => outline(id, 'dc-hl-in')),
              selected.map((id) => outline(id, 'dc-hl-sel')),
              hover && !selected.includes(hover) ? outline(hover, 'dc-hl-hover') : null,
              area ? h('rect', { className: 'dc-hl-area', x: area.x, y: area.y, width: area.w, height: area.h }) : null,
            ),
          ),
        ),
        h(
          'div',
          { className: 'dc-ask-form' },
          nothing
            ? h('div', { className: 'dc-hint' }, tr(tool === 'area' ? 'ask.hint.area' : 'ask.hint.shapes') + ' ' + tr('ask.none'))
            : h(
                'div',
                { className: 'dc-chips' },
                shownSelected.length ? h('span', { className: 'dc-chips-label' }, tr('ask.selected')) : null,
                shownSelected.map((id) => chip(id, true)),
                area ? h('span', { className: 'dc-chips-label' }, tr('ask.inArea')) : null,
                shownArea.map((id) => chip(id, false)),
                hidden > 0 ? h('button', { type: 'button', className: 'dc-link', onClick: () => setShowAll(true) }, tr('ask.more', { n: hidden })) : null,
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dc-link',
                    disabled: busy,
                    onClick: () => {
                      setSelected([]);
                      setArea(null);
                      setShowAll(false);
                    },
                  },
                  tr('ask.clear'),
                ),
              ),
          h(
            'div',
            { className: 'dc-row' },
            h(
              'span',
              { className: 'dc-seg', role: 'group' },
              h('button', { type: 'button', 'aria-pressed': kind === 'question', onClick: () => setKind('question') }, tr('ask.kind.question')),
              h('button', { type: 'button', 'aria-pressed': kind === 'request', onClick: () => setKind('request') }, tr('ask.kind.request')),
            ),
          ),
          h('textarea', {
            className: 'dc-text',
            value: text,
            disabled: busy,
            placeholder: tr(kind === 'request' ? 'ask.placeholder.request' : 'ask.placeholder.question'),
            'aria-label': tr(kind === 'request' ? 'ask.kind.request' : 'ask.kind.question'),
            onChange: (event) => setText(event.target.value),
          }),
          error ? h('div', { className: 'dc-error', role: 'alert' }, error) : null,
          h(
            'div',
            { className: 'dc-row' },
            h('span', { className: 'dc-grow' }),
            h('button', { type: 'button', className: 'dc-btn', onClick: onCancel, disabled: busy }, tr('ask.cancel')),
            h('button', { type: 'button', className: 'dc-btn dc-btn-primary', onClick: send, disabled: busy || !text.trim() }, busy ? tr('ask.sending') : tr('ask.send')),
          ),
        ),
        busy ? h('div', { className: 'dc-progress', role: 'progressbar', 'aria-label': tr('ask.sending') }, h('i')) : null,
      );
    }

    function createComponents(ctx) {
      function CanvasTab({ sessionId, useChat, t }) {
        const tr = t || ((key) => key);
        const latestId = useChat(selectLatestId);
        const latestXml = useChat(selectLatestXml);
        const frameRef = useRef(null);
        const currentXml = useRef('');
        const appliedId = useRef('');
        const agentIds = useRef(new Set());
        const readyRef = useRef(false);
        const pendingExport = useRef(null);
        const latest = useRef({ id: latestId, xml: latestXml });
        latest.current = { id: latestId, xml: latestXml };
        const [failure, setFailure] = useState('');
        const [phase, setPhase] = useState('loading'); // loading | ready | failed
        const [note, setNote] = useState('');
        const [dirty, setDirty] = useState(false);
        const [busy, setBusy] = useState(false);
        const [message, setMessage] = useState(null); // { kind, text }
        const [ask, setAsk] = useState(null); // { phase: loading | ready | error, snap?, error? }
        const [askBusy, setAskBusy] = useState(false);
        const [askError, setAskError] = useState('');
        const [editor, setEditor] = useState(null); // { local, origin, url }
        const editorRef = useRef(null);
        editorRef.current = editor;
        const patchKey = useChat(selectPatchKey);
        const revRef = useRef(0);
        const trackerRef = useRef(null);
        const timers = useRef({ selection: 0, images: 0, sync: 0, echoUntil: 0 });
        const askOpen = useRef(false);
        askOpen.current = !!ask;
        const appliedPatches = useRef(new Set());
        const requestExportRef = useRef(null);

        useEffect(() => {
          let alive = true;
          chooseEditor().then((choice) => {
            if (alive) setEditor(choice);
          });
          return () => {
            alive = false;
          };
        }, []);

        const send = useCallback((payload) => {
          const win = frameRef.current && frameRef.current.contentWindow;
          const choice = editorRef.current;
          if (win && choice) win.postMessage(JSON.stringify(payload), choice.origin);
        }, []);

        const save = useCallback(
          (xml) => {
            writeStore(sessionId, { xml, appliedId: appliedId.current, agentIds: Array.from(agentIds.current).slice(0, 5000), patches: Array.from(appliedPatches.current).slice(-200) });
          },
          [sessionId],
        );

        /** The user's ids in a diagram that is about to be replaced by the agent's new one. */
        const usersBefore = (xml, ids) => new Set(xml ? userIdsOf(readCellsSafe(xml).cells, ids) : []);

        // ---- live link with the Host and the Panel context plugin (local editor only for selections) ----
        const lastSel = useRef(null);
        const patchKeyRef = useRef(patchKey);
        patchKeyRef.current = patchKey;
        const live = useRef({});

        live.current.uiOf = () => {
          const choice = editorRef.current;
          if (!choice || !choice.local) return null;
          try {
            const win = frameRef.current && frameRef.current.contentWindow;
            return win && win.__dshUi && win.__dshUi.editor ? { win, ui: win.__dshUi } : null;
          } catch (_) {
            return null;
          }
        };

        /** Keep the Host's copy current, so diagram_get and revision checks see the user's latest edits. */
        live.current.syncNow = async (echo) => {
          const raw = currentXml.current || BLANK;
          try {
            const cells = readCellsSafe(await expandXml(raw)).cells;
            const payload = { sessionId, xml: raw, userIds: userIdsOf(cells, agentIds.current), echo: !!echo };
            const base = latest.current;
            if (base.id && base.id === appliedId.current && base.xml && base.xml.length <= BASE_CAP) payload.base = base.xml;
            const r = await rpc('sync', payload);
            if (r && Number.isInteger(r.rev) && r.rev !== revRef.current) {
              revRef.current = r.rev;
              if (lastSel.current) live.current.scheduleSelection();
            }
          } catch (_) {
            /* the next edit syncs again */
          }
        };
        live.current.scheduleSync = (echo) => {
          window.clearTimeout(timers.current.sync);
          timers.current.sync = window.setTimeout(() => live.current.syncNow(echo), echo ? 0 : SYNC_DELAY_MS);
        };

        live.current.addImages = async (d) => {
          if (askOpen.current || pendingExport.current || lastSel.current !== d) return;
          try {
            const parsedXml = readCellsSafe(await expandXml(currentXml.current || BLANK));
            const msg = await requestExportRef.current('svg', { asText: true, border: EXPORT_BORDER, scale: 1, theme: 'light' }, EXPORT_TIMEOUT_MS);
            if (lastSel.current !== d) return;
            const svgText = svgFromExport(msg.data);
            const page = parsedXml.pages[Number.isInteger(msg.currentPage) ? msg.currentPage : 0] || parsedXml.cells;
            const snap = buildSnapshot(svgText, page.size ? page : parsedXml.cells, agentIds.current, msg, EXPORT_BORDER);
            if (!(snap.vb.w > 0 && snap.vb.h > 0)) return;
            const areaSvg = d.area ? { x: d.area.x + snap.dx, y: d.area.y + snap.dy, w: d.area.w, h: d.area.h } : null;
            const ids = d.ids.filter((id) => snap.byId.has(id));
            const imgs = await renderAskImages(snap, ids, areaSvg);
            if (lastSel.current !== d) return;
            const captions = { 'diagram-marked.jpg': 'the selected part, enlarged', 'diagram-overview.jpg': 'the whole diagram with the selection outlined in red' };
            const images = imgs.map((img) => {
              const part = imagePart(img.uri, img.name);
              return { mediaType: part.mediaType, data: part.data, name: img.name, caption: captions[img.name] || img.name };
            });
            pcPublish(sessionId, Object.assign({}, d.entry, { images }));
          } catch (_) {
            /* the selection still goes as text */
          }
        };

        live.current.publishSelection = () => {
          const got = live.current.uiOf();
          const tracker = trackerRef.current;
          if (!got || !tracker) return;
          let d = null;
          try {
            d = describeSelection(got.ui, tracker.state.area, agentIds.current, revRef.current, tr);
          } catch (_) {
            d = null;
          }
          window.clearTimeout(timers.current.images);
          if (!d) {
            if (lastSel.current) pcPublish(sessionId, null);
            lastSel.current = null;
            return;
          }
          if (lastSel.current && lastSel.current.entry.sig === d.entry.sig && lastSel.current.entry.context === d.entry.context) return;
          lastSel.current = d;
          pcPublish(sessionId, d.entry);
          if (pcWantsImages()) timers.current.images = window.setTimeout(() => live.current.addImages(d), IMAGE_DELAY_MS);
        };
        live.current.scheduleSelection = () => {
          window.clearTimeout(timers.current.selection);
          timers.current.selection = window.setTimeout(() => live.current.publishSelection(), SELECTION_DELAY_MS);
        };

        live.current.attach = (tries) => {
          if (trackerRef.current) return;
          const got = live.current.uiOf();
          if (!got) {
            if (editorRef.current && editorRef.current.local && tries < 50) window.setTimeout(() => live.current.attach(tries + 1), 100);
            return;
          }
          try {
            trackerRef.current = trackSelection(got.win, got.ui, () => live.current.scheduleSelection());
          } catch (_) {
            trackerRef.current = null;
          }
        };

        /** Apply the agent's diagram_patch calls that this editor has not applied yet, keeping everything else. */
        live.current.applyPatches = async () => {
          if (!readyRef.current) return;
          const ids = patchesAfterSetIds(patchKeyRef.current).filter((id) => !appliedPatches.current.has(id));
          if (!ids.length) return;
          const got = live.current.uiOf();
          const problems = [];
          let xml = null;
          for (const id of ids) {
            appliedPatches.current.add(id);
            const patch = patchArgs.get(id);
            if (!patch) continue;
            try {
              if (got) problems.push(...applyPatchLive(got.win, got.ui.editor.graph, patch));
              else {
                const result = applyPatchToXml(xml || (await expandXml(currentXml.current || BLANK)), patch);
                xml = result.xml;
                problems.push(...result.problems);
              }
            } catch (error) {
              problems.push(errText(error));
            }
          }
          timers.current.echoUntil = Date.now() + 2500;
          if (xml) {
            currentXml.current = xml;
            send({ action: 'load', xml, autosave: 1 });
            live.current.scheduleSync(true);
          }
          save(currentXml.current);
          setNote('patched');
          setDirty(false);
          setMessage(problems.length ? { kind: 'error', text: tr('status.patchProblems', { list: problems.slice(0, 3).join('; ') }) } : null);
        };

        // Which diagram goes into the editor: the agent's newest, unless the user's saved edits are newer.
        const pickInitial = useCallback(() => {
          const saved = readStore(sessionId);
          const savedIds = saved && Array.isArray(saved.agentIds) ? new Set(saved.agentIds.filter((v) => typeof v === 'string')) : null;
          if (latestId && (!saved || saved.appliedId !== latestId)) {
            appliedId.current = latestId;
            appliedPatches.current = new Set();
            const keep = saved && saved.xml ? usersBefore(saved.xml, savedIds || new Set(agentIdsFor(saved.xml, null))) : null;
            agentIds.current = new Set(agentIdsFor(latestXml, keep));
            return { xml: latestXml, from: 'agent' };
          }
          appliedId.current = saved ? saved.appliedId || '' : '';
          appliedPatches.current = new Set(saved && Array.isArray(saved.patches) ? saved.patches.filter((v) => typeof v === 'string') : []);
          if (saved && saved.xml) {
            // Older saves carry no id list: the agent's diagram decides, else the pen colour of each shape.
            agentIds.current = savedIds || new Set(agentIdsFor(latestId && saved.appliedId === latestId ? latestXml : saved.xml, null));
            return { xml: saved.xml, from: 'saved' };
          }
          agentIds.current = new Set(latestXml ? agentIdsFor(latestXml, null) : []);
          return { xml: latestXml || BLANK, from: 'agent' };
        }, [sessionId, latestId, latestXml]);

        useEffect(() => {
          if (!editor) return undefined;
          let active = true;
          let configured = false;
          const fail = (reason) => {
            if (!active || readyRef.current) return;
            setFailure(previous => previous || reason);
            setPhase('failed');
          };
          const policy = (e) => {
            if (e.disposition === 'enforce' && ['frame-src', 'child-src'].includes(e.effectiveDirective)
                && (e.blockedURI === editor.origin || e.blockedURI === editor.url))
              fail('draw.io - CSP blocked iframe (' + e.effectiveDirective + ')');
          };
          const onMessage = (event) => {
            if (event.origin !== editor.origin) return;
            if (!frameRef.current || event.source !== frameRef.current.contentWindow) return;
            let msg;
            try {
              msg = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
            } catch (_) {
              return;
            }
            if (!msg || typeof msg.event !== 'string') return;
            if (msg.event === 'configure') {
              // Sent before `init` because the URL asks for it: new shapes get the pen style.
              configured = true;
              send({ action: 'configure', config: EDITOR_CONFIG });
            } else if (msg.event === 'init') {
              readyRef.current = true;
              const initial = pickInitial();
              currentXml.current = initial.xml;
              send({ action: 'load', xml: initial.xml, autosave: 1 });
              setPhase('ready');
              setNote(initial.from === 'agent' && latestId ? 'agent' : '');
              setDirty(false);
            } else if (msg.event === 'load') {
              // The editor shows a diagram: follow its selection, apply pending partial edits, tell the Host.
              live.current.attach(0);
              live.current.applyPatches();
              live.current.scheduleSync(false);
              live.current.scheduleSelection();
            } else if ((msg.event === 'autosave' || msg.event === 'save') && typeof msg.xml === 'string') {
              if (msg.xml === currentXml.current) return;
              currentXml.current = msg.xml;
              save(msg.xml);
              const echo = Date.now() < timers.current.echoUntil;
              live.current.scheduleSync(echo);
              if (!echo) {
                setDirty(true);
                setNote('');
                setMessage(null);
              }
            } else if (msg.event === 'export') {
              const waiting = pendingExport.current;
              if (!waiting) return;
              const format = msg.format === 'xmlsvg' ? 'svg' : msg.format === 'xmlpng' ? 'png' : msg.format;
              if (format && format !== waiting.format) return;
              pendingExport.current = null;
              window.clearTimeout(waiting.timer);
              waiting.resolve(msg);
            }
          };
          window.addEventListener('message', onMessage);
          window.addEventListener('securitypolicyviolation', policy);
          const timer = window.setTimeout(async () => {
            if (readyRef.current) return;
            if (configured) return fail('draw.io - configure received, init timed out');
            if (!editor.local && !navigator.onLine) return fail('draw.io - offline, local editor unavailable');
            if (editor.local) {
              try {
                for (const file of ['./', 'js/bootstrap.js', 'js/main.js', 'js/PreConfig.js', 'js/app.min.js']) {
                  const r = await fetch(new URL(file, editor.url), {method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(4000)});
                  if (!r.ok) return fail('draw.io - HTTP ' + r.status + ' - ' + file);
                }
              } catch {
                return fail('draw.io - local server unreachable or fetch blocked');
              }
            }
            fail('draw.io - ' + (editor.local ? 'local' : 'hosted') + ' editor: configure timed out');
          }, INIT_TIMEOUT_MS);
          return () => {
            active = false;
            window.removeEventListener('securitypolicyviolation', policy);
            window.removeEventListener('message', onMessage);
            window.clearTimeout(timer);
            const waiting = pendingExport.current;
            if (waiting) {
              pendingExport.current = null;
              window.clearTimeout(waiting.timer);
              waiting.reject(new Error('closed'));
            }
          };
          // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [sessionId, send, editor]);

        // Partial edits the agent made (diagram_patch) arrive through the conversation.
        useEffect(() => {
          live.current.applyPatches();
        }, [patchKey]);

        // Leaving the session or closing the tab: no selection, no tracker, no timers.
        useEffect(
          () => () => {
            const t = timers.current;
            window.clearTimeout(t.selection);
            window.clearTimeout(t.images);
            window.clearTimeout(t.sync);
            if (trackerRef.current) {
              try {
                trackerRef.current.dispose();
              } catch (_) {
                /* the editor is gone */
              }
              trackerRef.current = null;
            }
            pcPublish(sessionId, null);
          },
          [sessionId],
        );

        // The agent drew something new while the editor is open.
        useEffect(() => {
          if (!readyRef.current || !latestId || latestId === appliedId.current) return;
          const keep = usersBefore(currentXml.current, agentIds.current);
          appliedId.current = latestId;
          appliedPatches.current = new Set();
          if (trackerRef.current) trackerRef.current.clearArea();
          agentIds.current = new Set(agentIdsFor(latestXml, keep));
          currentXml.current = latestXml;
          save(latestXml);
          send({ action: 'load', xml: latestXml, autosave: 1 });
          setNote('agent');
          setDirty(false);
          setMessage(null);
          setAsk(null); // a snapshot of the old diagram no longer matches
          setAskError('');
          // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [latestId, latestXml, sessionId, send]);

        /** Ask the editor for an export; resolves with draw.io's message. One request at a time. */
        const requestExport = useCallback(
          (format, options, timeoutMs) =>
            new Promise((resolve, reject) => {
              const before = pendingExport.current;
              if (before) {
                window.clearTimeout(before.timer);
                before.reject(new Error('superseded'));
              }
              const timer = window.setTimeout(() => {
                if (pendingExport.current && pendingExport.current.timer === timer) pendingExport.current = null;
                reject(new Error(tr('error.timeout')));
              }, timeoutMs || EXPORT_TIMEOUT_MS);
              pendingExport.current = { format, resolve, reject, timer };
              send(Object.assign({ action: 'export', format }, options));
            }),
          [send, tr],
        );
        requestExportRef.current = requestExport;

        /** Give the Host the current diagram, the ids of the user's shapes, and optionally what the user marked. */
        const syncDiagram = useCallback(
          async (mark) => {
            const remote = ctx.remote;
            if (!remote || !remote.commands) throw new Error(tr('error.unknown'));
            const raw = currentXml.current || BLANK;
            const cells = readCellsSafe(await expandXml(raw)).cells;
            const payload = { xml: raw, userIds: userIdsOf(cells, agentIds.current) };
            const base = latest.current;
            if (base.id && base.id === appliedId.current && base.xml && base.xml.length <= BASE_CAP) payload.base = base.xml;
            if (mark) payload.mark = mark;
            const result = await remote.commands.execute(sessionId, '/diagram-sync ' + encodeURIComponent(JSON.stringify(payload)), []);
            if (!result.ok) throw new Error(result.error && result.error.message ? result.error.message : 'failed');
            if (result.value === undefined) throw new Error(tr('error.unknown'));
            if (result.value.result && result.value.result.kind === 'error') throw new Error(result.value.result.text);
          },
          [sessionId, tr],
        );

        const share = useCallback(async () => {
          setBusy(true);
          setMessage(null);
          try {
            await syncDiagram(null);
            setDirty(false);
            setMessage({ kind: 'ok', text: tr('status.shared') });
          } catch (error) {
            setMessage({ kind: 'error', text: tr('error.share', { message: errText(error) }) });
          } finally {
            setBusy(false);
          }
        }, [syncDiagram, tr]);

        const download = useCallback(() => {
          const blob = new Blob([currentXml.current || BLANK], { type: 'application/vnd.jgraph.mxfile+xml' });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = 'diagram.drawio';
          link.click();
          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        }, []);

        const openAsk = useCallback(async () => {
          setAsk({ phase: 'loading' });
          setAskError('');
          setMessage(null);
          try {
            const parsedXml = readCellsSafe(await expandXml(currentXml.current || BLANK));
            if (![...parsedXml.cells.values()].some(isDrawable)) {
              setAsk({ phase: 'error', error: tr('ask.empty'), empty: true });
              return;
            }
            const options = { asText: true, border: EXPORT_BORDER, scale: 1, theme: 'light' };
            let msg;
            try {
              msg = await requestExport('svg', options, EXPORT_TIMEOUT_MS);
            } catch (first) {
              if (errText(first) === 'superseded' || errText(first) === 'closed') throw first;
              // Embedding linked images can be what takes too long: ask again without them.
              msg = await requestExport('svg', Object.assign({ embedImages: false }, options), EXPORT_TIMEOUT_MS);
            }
            const svgText = svgFromExport(msg.data);
            const page = parsedXml.pages[Number.isInteger(msg.currentPage) ? msg.currentPage : 0] || parsedXml.cells;
            const snap = buildSnapshot(svgText, page.size ? page : parsedXml.cells, agentIds.current, msg, EXPORT_BORDER);
            if (!(snap.vb.w > 0 && snap.vb.h > 0)) throw new Error('empty image');
            snap.uri = svgDataUri(svgText);
            try {
              await loadImage(snap.uri);
            } catch (_) {
              // Some security policies refuse data: images; a blob: URL may still be allowed.
              const blobUrl = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml' }));
              try {
                await loadImage(blobUrl);
              } catch (failure) {
                URL.revokeObjectURL(blobUrl);
                throw failure;
              }
              snap.uri = blobUrl;
              snap.blobUrl = blobUrl;
            }
            setAsk((cur) => {
              if (cur && cur.phase === 'loading') return { phase: 'ready', snap };
              if (snap.blobUrl) URL.revokeObjectURL(snap.blobUrl);
              return cur;
            });
          } catch (error) {
            if (errText(error) === 'superseded' || errText(error) === 'closed') return;
            setAsk((cur) => (cur && cur.phase === 'loading' ? { phase: 'error', error: tr('ask.failed', { message: errText(error) }) } : cur));
          }
        }, [requestExport, tr]);

        // Release the snapshot's blob: URL (if one was needed) when the Ask view goes away.
        const askBlobUrl = ask && ask.snap ? ask.snap.blobUrl : undefined;
        useEffect(() => {
          if (!askBlobUrl) return undefined;
          return () => URL.revokeObjectURL(askBlobUrl);
        }, [askBlobUrl]);

        const closeAsk = useCallback(() => {
          setAsk(null);
          setAskError('');
        }, []);

        const sendAsk = useCallback(
          async (form) => {
            const snap = ask && ask.snap;
            if (!snap) return;
            const remote = ctx.remote;
            if (!remote || !remote.session) {
              setAskError(tr('ask.error', { message: tr('error.unavailable') }));
              return;
            }
            setAskBusy(true);
            setAskError('');
            try {
              const pick = (ids) => ids.map((id) => snap.byId.get(id)).filter(Boolean);
              const selected = pick(form.selected);
              const areaIds = form.area ? shapesInArea(snap.items, form.area) : [];
              const area = form.area ? toDiagram(snap, form.area) : null;
              // 1. pictures: the snapshot itself, then draw.io's own PNG, then none
              let images = [];
              let imagesNote = '';
              try {
                images = (await renderAskImages(snap, form.selected, form.area)).map((img) => imagePart(img.uri, img.name));
                imagesNote = images.length > 1 ? 'marked' : 'overview';
              } catch (_) {
                try {
                  const scale = Math.min(1, IMAGE_EDGE / Math.max(snap.vb.w, snap.vb.h));
                  const png = await requestExport('png', { border: EXPORT_BORDER, scale }, EXPORT_TIMEOUT_MS);
                  if (typeof png.data === 'string' && png.data.startsWith('data:image/png')) {
                    images = [imagePart(png.data, 'diagram-overview.png')];
                    imagesNote = 'overview';
                  }
                } catch (_e) {
                  images = [];
                }
              }
              // 2. the Host learns the diagram and the marks, so diagram_get is current
              let shared = true;
              try {
                await syncDiagram({ kind: form.kind, ids: selected.map((it) => it.id), areaIds, area });
              } catch (_) {
                shared = false;
              }
              // 3. the message
              const text = buildAskText({ kind: form.kind, text: form.text, selected, area, areaShapes: pick(areaIds), shared, images: imagesNote });
              const result = await remote.session.prompt({
                requestId: window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID() : String(Date.now()) + Math.random(),
                sessionId,
                mode: 'queue',
                content: [{ type: 'text', text }].concat(images),
                clientTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
              });
              if (!result.ok) throw new Error(result.error && result.error.message ? result.error.message : 'failed');
              if (shared) setDirty(false);
              setAsk(null);
              setMessage({ kind: 'ok', text: tr('status.sent') });
            } catch (error) {
              setAskError(tr('ask.error', { message: errText(error) }));
            } finally {
              setAskBusy(false);
            }
          },
          [ask, requestExport, sessionId, syncDiagram, tr],
        );

        let statusClass = 'dc-status';
        let statusText = tr('status.ready');
        if (phase === 'loading') statusText = tr('status.loading');
        else if (phase === 'failed') {
          statusText = failure || tr('status.failed');
          statusClass += ' dc-status-error';
        } else if (message) {
          statusText = message.text;
          statusClass += message.kind === 'ok' ? ' dc-status-ok' : ' dc-status-error';
        } else if (dirty) {
          statusText = tr('status.edited');
          statusClass += ' dc-status-warn';
        } else if (note === 'agent') statusText = tr('status.agent');
        else if (note === 'patched') statusText = tr('status.patched');

        let overlay = null;
        if (ask && ask.phase === 'ready') {
          overlay = h(AskView, { tr, snap: ask.snap, busy: askBusy, error: askError, onCancel: closeAsk, onSend: sendAsk });
        } else if (ask) {
          const loading = ask.phase === 'loading';
          overlay = h(
            'div',
            { className: 'dc-ask', role: 'dialog', 'aria-label': tr('ask.title') },
            h('div', { className: 'dc-ask-bar' }, h('span', { className: 'dc-ask-title' }, tr('ask.title'))),
            loading ? h('div', { className: 'dc-progress', role: 'progressbar', 'aria-label': tr('ask.loading') }, h('i')) : null,
            h(
              'div',
              { className: 'dc-ask-msg' },
              h('div', { className: loading ? 'dc-hint' : 'dc-error', role: loading ? 'status' : 'alert' }, loading ? tr('ask.loading') : ask.error),
              h(
                'div',
                { className: 'dc-row' },
                !loading && !ask.empty ? h('button', { type: 'button', className: 'dc-btn dc-btn-primary', onClick: openAsk }, tr('ask.retry')) : null,
                h('button', { type: 'button', className: 'dc-btn', onClick: closeAsk }, tr(loading ? 'ask.cancel' : 'ask.close')),
              ),
            ),
          );
        }

        return h(
          'div',
          { className: 'dc-root', 'data-drawio-canvas': '' },
          h('style', null, CSS_TEXT),
          h(
            'div',
            { className: 'dc-bar' },
            h('span', { className: statusClass, role: 'status', title: statusText }, statusText),
            h('span', { className: 'dc-legend', title: tr('legend.title') }, h('i', { className: 'dc-swatch', 'aria-hidden': true }), tr('legend.yours')),
            h('button', { type: 'button', className: 'dc-btn', onClick: openAsk, disabled: phase !== 'ready' || busy || !!ask, title: tr('action.ask.title') }, tr('action.ask')),
            h('button', { type: 'button', className: 'dc-btn', onClick: download, disabled: phase !== 'ready' }, tr('action.download')),
            h(
              'button',
              { type: 'button', className: 'dc-btn dc-btn-primary', onClick: share, disabled: phase !== 'ready' || busy },
              busy ? tr('action.sharing') : tr('action.share'),
            ),
          ),
          editor
            ? h('iframe', {
                key: editor.url,
                ref: frameRef,
                className: 'dc-frame',
                src: editor.url,
                title: tr('tab.title'),
                allow: 'clipboard-read; clipboard-write',
              })
            : h('div', { className: 'dc-frame' }),
          overlay,
        );
      }

      // Header button: opens the tab, and opens it once when the agent draws a new diagram.
      function OpenButton({ useChat, t }) {
        const tr = t || ((key) => key);
        const latestId = useChat(selectLatestId);
        const seen = useRef(latestId);
        const open = useCallback(() => {
          const sidebar = ctx.get('sidebarRight');
          if (sidebar) sidebar.openTab(TAB_KIND);
        }, []);
        useEffect(() => {
          if (latestId && latestId !== seen.current) open();
          seen.current = latestId;
        }, [latestId, open]);
        return h(
          React.Fragment,
          null,
          h('style', null, CSS_TEXT),
          h('button', { type: 'button', className: 'dc-open', title: tr('button.label'), 'aria-label': tr('button.label'), onClick: open }, h(OpenIcon)),
        );
      }

      return { CanvasTab, OpenButton };
    }

    return {
      inject: ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs', 'remote', 'remote.commands', 'remote.session'],
      apply(ctx) {
        const { CanvasTab, OpenButton } = createComponents(ctx);
        ctx.effect(() => {
          const disposers = Object.entries({ en, zh, ja, ko }).map(([id, dict]) => ctx.locale.register(NS, id, dict));
          return () => disposers.forEach((dispose) => dispose());
        }, 'drawio-canvas: dictionaries');
        const t = ctx.locale.bind(NS);
        ctx.effect(
          () =>
            ctx.sidebarRightTabs.register({
              id: TAB_ID,
              kind: TAB_KIND,
              title: () => t('tab.title'),
              keepMounted: true,
            }),
          'drawio-canvas: tab type',
        );
        ctx.slots.inject('sidebar.right.pane.tab', () =>
          ctx.slots.register({ name: 'sidebar.right.pane.tab', key: TAB_ID, locale: NS }, CanvasTab),
        );
        ctx.slots.inject('conversation.session.header.utilities', () =>
          ctx.slots.register(
            { name: 'conversation.session.header.utilities', id: 'drawio-canvas', order: 1, locale: NS },
            OpenButton,
          ),
        );
      },
    };
  },
});
