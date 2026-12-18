// The bridge runs inside the document frame (sandbox="allow-scripts", no allow-same-origin: an opaque origin
// that cannot reach the DSH page). The Host inlines lib/anchor.js where the ANCHOR marker is and serves the
// result with a CSP nonce; it is the only script the frame runs. It talks to the Document tab with
// postMessage only: it reports selections, picked elements, areas, links and scroll, and it draws the
// highlights and flashes the tab asks for.
(function () {
  'use strict';
  var script = document.currentScript;
  var CHANNEL = (script && script.getAttribute('data-channel')) || '';
  /*ANCHOR*/

  var mode = 'text';
  var hadSelection = false;
  var SKIP = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEMPLATE: 1 };

  function post(msg) {
    msg.source = 'dsh-html-doc';
    msg.channel = CHANNEL;
    try {
      parent.postMessage(msg, '*');
    } catch (_) {
      /* the tab is gone */
    }
  }

  // ------------------------------------------------------------- styles and UI layer
  var style = document.createElement('style');
  style.setAttribute('data-dsh-ui', '');
  style.textContent =
    'mark.dsh-hl{background:rgba(242,182,50,.45);color:inherit;border-radius:2px;cursor:pointer;padding:0}' +
    'mark.dsh-hl.dsh-hl-sel{background:rgba(214,69,61,.38)}' +
    'mark.dsh-hl.dsh-hl-done{background:rgba(46,160,67,.28)}' +
    'mark.dsh-flash{background:rgba(47,125,225,.38);color:inherit;border-radius:2px;transition:background-color 1.2s ease}' +
    'mark.dsh-flash.dsh-flash-out{background:transparent}' +
    '[data-dsh-ui].dsh-box{position:absolute;pointer-events:none;z-index:2147483646;border-radius:3px}' +
    '.dsh-hover{outline:2px solid rgba(47,125,225,.9);background:rgba(47,125,225,.08)}' +
    '.dsh-picked{outline:2px solid rgba(214,69,61,.95);background:rgba(214,69,61,.08)}' +
    '.dsh-band{border:1.5px dashed rgba(214,69,61,.95);background:rgba(214,69,61,.08)}' +
    'html.dsh-mode-pick,html.dsh-mode-pick *{cursor:crosshair!important}' +
    'html.dsh-mode-area,html.dsh-mode-area *{cursor:crosshair!important;-webkit-user-select:none!important;user-select:none!important}';
  (document.head || document.documentElement).appendChild(style);

  function box(cls) {
    var el = document.createElement('div');
    el.setAttribute('data-dsh-ui', '');
    el.className = 'dsh-box ' + cls;
    el.style.display = 'none';
    document.body.appendChild(el);
    return el;
  }
  var hoverBox = null;
  var pickedBox = null;
  var bandBox = null;
  function boxes() {
    if (!hoverBox) {
      hoverBox = box('dsh-hover');
      pickedBox = box('dsh-picked');
      bandBox = box('dsh-band');
    }
  }
  function place(el, r) {
    el.style.left = r.left + window.scrollX + 'px';
    el.style.top = r.top + window.scrollY + 'px';
    el.style.width = r.width + 'px';
    el.style.height = r.height + 'px';
    el.style.display = 'block';
  }

  // ------------------------------------------------------------- text model
  function isUi(node) {
    for (var p = node; p && p !== document.body; p = p.parentNode) {
      if (p.nodeType === 1 && (SKIP[p.nodeName] || p.hasAttribute('data-dsh-ui'))) return true;
    }
    return false;
  }
  function textNodes() {
    var list = [];
    if (!document.body) return list;
    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        return isUi(n.parentNode) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      },
    });
    var n;
    while ((n = walker.nextNode())) list.push(n);
    return list;
  }
  function joined(nodes) {
    var parts = [];
    for (var i = 0; i < nodes.length; i++) parts.push(nodes[i].data);
    return parts.join('');
  }
  /** Offset, in the joined body text, of a DOM boundary point. */
  function globalOffset(nodes, container, offset) {
    var probe = document.createRange();
    probe.setStart(container, offset);
    probe.collapse(true);
    var acc = 0;
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n === container) return acc + offset;
      if (probe.comparePoint(n, n.data.length) <= 0) acc += n.data.length;
      else return acc;
    }
    return acc;
  }
  /** Text-node segments covering [start, end) of the joined text. */
  function segments(nodes, start, end) {
    var out = [];
    var acc = 0;
    for (var i = 0; i < nodes.length && acc < end; i++) {
      var n = nodes[i];
      var len = n.data.length;
      var a = Math.max(start, acc);
      var b = Math.min(end, acc + len);
      if (b > a) out.push({ node: n, start: a - acc, end: b - acc });
      acc += len;
    }
    return out;
  }
  function wrap(segs, make) {
    var made = [];
    // Wrap from the end so earlier offsets stay valid when a node is split.
    for (var i = segs.length - 1; i >= 0; i--) {
      var s = segs[i];
      if (!s.node.data.slice(s.start, s.end).trim() && segs.length > 1) continue;
      var range = document.createRange();
      range.setStart(s.node, s.start);
      range.setEnd(s.node, s.end);
      var mark = make();
      try {
        range.surroundContents(mark);
        made.unshift(mark);
      } catch (_) {
        /* a boundary inside a non-text node; skip this piece */
      }
    }
    return made;
  }
  function unwrapAll(selector) {
    var marks = document.querySelectorAll(selector);
    for (var i = 0; i < marks.length; i++) {
      var m = marks[i];
      var parentNode = m.parentNode;
      while (m.firstChild) parentNode.insertBefore(m.firstChild, m);
      parentNode.removeChild(m);
      parentNode.normalize();
    }
  }

  // ------------------------------------------------------------- element descriptions
  function cssPath(el) {
    var parts = [];
    for (var e = el; e && e.nodeType === 1 && e !== document.documentElement; e = e.parentElement) {
      if (e === document.body) {
        parts.unshift('body');
        break;
      }
      var tag = e.tagName.toLowerCase();
      if (e.id && /^[A-Za-z][\w-]*$/.test(e.id) && document.querySelectorAll('#' + e.id).length === 1) {
        parts.unshift(tag + '#' + e.id);
        break;
      }
      var n = 1;
      for (var s = e.previousElementSibling; s; s = s.previousElementSibling) if (s.tagName === e.tagName) n++;
      parts.unshift(tag + ':nth-of-type(' + n + ')');
    }
    return parts.join(' > ');
  }
  function sourceOf(el) {
    var o = el && el.closest ? el.closest('[data-dsh-o]') : null;
    var l = el && el.closest ? el.closest('[data-dsh-line]') : null;
    return {
      offset: o ? Number(o.getAttribute('data-dsh-o')) : undefined,
      line: l ? Number(l.getAttribute('data-dsh-line')) : undefined,
    };
  }
  function visibleText(el) {
    return (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  }
  function cleanOuter(el) {
    var copy = el.cloneNode(true);
    var marks = copy.querySelectorAll('mark.dsh-hl, mark.dsh-flash');
    for (var i = 0; i < marks.length; i++) {
      var m = marks[i];
      while (m.firstChild) m.parentNode.insertBefore(m.firstChild, m);
      m.parentNode.removeChild(m);
    }
    var all = [copy].concat(Array.prototype.slice.call(copy.querySelectorAll('*')));
    for (var j = 0; j < all.length; j++) {
      var names = all[j].getAttributeNames ? all[j].getAttributeNames() : [];
      for (var k = 0; k < names.length; k++) if (names[k].indexOf('data-dsh-') === 0) all[j].removeAttribute(names[k]);
    }
    var html = copy.outerHTML;
    return html.length > 2000 ? html.slice(0, 2000) + '…' : html;
  }
  function describe(el, full) {
    var src = sourceOf(el);
    var out = { path: cssPath(el), tag: el.tagName.toLowerCase(), text: clip(visibleText(el), full ? 600 : 160), offset: src.offset, line: src.line };
    if (full) {
      out.id = el.id || undefined;
      out.classes = el.classList && el.classList.length ? Array.prototype.slice.call(el.classList) : undefined;
      out.outer = cleanOuter(el);
    }
    return out;
  }

  // ------------------------------------------------------------- selection reporting
  var selTimer = 0;
  function reportText() {
    if (mode !== 'text') return;
    var sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed || !document.body.contains(sel.anchorNode)) {
      if (hadSelection) {
        hadSelection = false;
        post({ type: 'selection', sel: null });
      }
      return;
    }
    var range = sel.getRangeAt(0);
    var nodes = textNodes();
    var text = joined(nodes);
    var start = globalOffset(nodes, range.startContainer, range.startOffset);
    var end = globalOffset(nodes, range.endContainer, range.endOffset);
    if (end <= start) return;
    var quote = text.slice(start, end);
    if (!quote.trim()) return;
    var around = contextAround(text, start, end, 48);
    var host = range.commonAncestorContainer.nodeType === 1 ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
    var src = sourceOf(range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement);
    hadSelection = true;
    post({
      type: 'selection',
      sel: { kind: 'text', quote: quote.length > 8000 ? quote.slice(0, 8000) : quote, prefix: around.prefix, suffix: around.suffix, start: start, end: end, path: host ? cssPath(host) : '', tag: host ? host.tagName.toLowerCase() : '', offset: src.offset, line: src.line },
    });
  }
  function scheduleText() {
    clearTimeout(selTimer);
    selTimer = setTimeout(reportText, 180);
  }
  document.addEventListener('selectionchange', scheduleText);
  document.addEventListener('mouseup', scheduleText);
  document.addEventListener('keyup', scheduleText);

  // ------------------------------------------------------------- pick and area modes
  function targetOf(ev) {
    var t = ev.target;
    if (!t || t.nodeType !== 1 || t === document.body || t === document.documentElement || isUi(t)) return null;
    if (t.tagName === 'MARK' && /dsh-/.test(t.className) && t.parentElement) t = t.parentElement;
    return t;
  }
  document.addEventListener(
    'mousemove',
    function (ev) {
      if (mode === 'pick') {
        boxes();
        var t = targetOf(ev);
        if (t) place(hoverBox, t.getBoundingClientRect());
        else hoverBox.style.display = 'none';
      } else if (mode === 'area' && band) {
        band.x2 = ev.clientX;
        band.y2 = ev.clientY;
        place(bandBox, bandRect());
      }
    },
    true,
  );
  document.addEventListener(
    'click',
    function (ev) {
      var link = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
      if (mode === 'pick') {
        ev.preventDefault();
        ev.stopPropagation();
        var t = targetOf(ev);
        if (!t) return;
        boxes();
        place(pickedBox, t.getBoundingClientRect());
        pickedEl = t;
        post({ type: 'selection', sel: Object.assign({ kind: 'element' }, describe(t, true)) });
        return;
      }
      if (mode === 'area') {
        ev.preventDefault();
        return;
      }
      var mark = ev.target && ev.target.closest ? ev.target.closest('mark.dsh-hl') : null;
      if (mark && !link) {
        post({ type: 'note-click', id: Number(mark.getAttribute('data-dsh-note')) });
        return;
      }
      if (!link) return;
      var href = link.getAttribute('href') || '';
      ev.preventDefault();
      if (href.charAt(0) === '#') {
        var id = decodeURIComponent(href.slice(1));
        var target = id ? document.getElementById(id) || document.getElementsByName(id)[0] : document.body;
        if (target) target.scrollIntoView({ block: 'start' });
        return;
      }
      post({ type: 'link', href: href });
    },
    true,
  );
  var pickedEl = null;
  var band = null;
  function bandRect() {
    var x = Math.min(band.x1, band.x2);
    var y = Math.min(band.y1, band.y2);
    return { left: x, top: y, width: Math.abs(band.x2 - band.x1), height: Math.abs(band.y2 - band.y1) };
  }
  document.addEventListener(
    'mousedown',
    function (ev) {
      if (mode !== 'area' || ev.button !== 0) return;
      ev.preventDefault();
      boxes();
      band = { x1: ev.clientX, y1: ev.clientY, x2: ev.clientX, y2: ev.clientY };
      place(bandBox, bandRect());
    },
    true,
  );
  document.addEventListener(
    'mouseup',
    function () {
      if (mode !== 'area' || !band) return;
      var r = bandRect();
      band = null;
      if (r.width < 6 || r.height < 6) {
        bandBox.style.display = 'none';
        post({ type: 'selection', sel: null });
        return;
      }
      var found = [];
      var all = document.body.querySelectorAll('*');
      for (var i = 0; i < all.length && found.length < 200; i++) {
        var el = all[i];
        if (isUi(el)) continue;
        var b = el.getBoundingClientRect();
        if (b.width === 0 || b.height === 0) continue;
        if (b.right < r.left || b.left > r.left + r.width || b.bottom < r.top || b.top > r.top + r.height) continue;
        var own = false;
        for (var c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 3 && c.data.trim()) own = true;
        if (own || /^(IMG|SVG|CANVAS|VIDEO|TABLE|FIGURE|HR|INPUT)$/.test(el.tagName)) found.push(el);
      }
      // Keep the outermost of nested hits, so a paragraph is reported once rather than each inline element.
      var kept = found.filter(function (el) {
        for (var p = el.parentElement; p; p = p.parentElement) if (found.indexOf(p) !== -1) return false;
        return true;
      });
      var texts = kept.map(function (el) {
        return visibleText(el);
      });
      post({
        type: 'selection',
        sel: {
          kind: 'area',
          rect: { x: Math.round(r.left + window.scrollX), y: Math.round(r.top + window.scrollY), w: Math.round(r.width), h: Math.round(r.height) },
          elements: kept.slice(0, 30).map(function (el) {
            return describe(el, false);
          }),
          text: clip(texts.join(' / '), 1500),
        },
      });
    },
    true,
  );

  // ------------------------------------------------------------- commands from the tab
  var notes = [];
  var activeNote = 0;
  function drawNotes() {
    unwrapAll('mark.dsh-hl');
    var nodes = textNodes();
    var text = joined(nodes);
    var placed = [];
    var hits = [];
    for (var i = 0; i < notes.length; i++) {
      var n = notes[i];
      if (!n.quote) continue;
      var hit = findQuote(text, n);
      if (!hit) continue;
      hits.push({ note: n, hit: hit });
      placed.push({ id: n.id, start: hit.start, end: hit.end, exact: hit.exact });
    }
    // Wrap from the last hit backwards so earlier offsets stay valid.
    hits.sort(function (a, b) {
      return b.hit.start - a.hit.start;
    });
    for (var j = 0; j < hits.length; j++) {
      var h = hits[j];
      wrap(segments(textNodes(), h.hit.start, h.hit.end), function () {
        var m = document.createElement('mark');
        m.className = 'dsh-hl' + (h.note.id === activeNote ? ' dsh-hl-sel' : '') + (h.note.done ? ' dsh-hl-done' : '');
        m.setAttribute('data-dsh-note', String(h.note.id));
        return m;
      });
    }
    var found = placed.map(function (p) {
      return p.id;
    });
    post({
      type: 'anchors',
      placed: placed,
      missing: notes
        .filter(function (n) {
          return n.quote && found.indexOf(n.id) === -1;
        })
        .map(function (n) {
          return n.id;
        }),
    });
  }
  function flash(quote) {
    if (!quote) return;
    var nodes = textNodes();
    var hit = findQuote(joined(nodes), { quote: quote });
    if (!hit) return;
    var marks = wrap(segments(nodes, hit.start, hit.end), function () {
      var m = document.createElement('mark');
      m.className = 'dsh-flash';
      return m;
    });
    if (marks[0]) marks[0].scrollIntoView({ block: 'center' });
    setTimeout(function () {
      for (var i = 0; i < marks.length; i++) marks[i].classList.add('dsh-flash-out');
    }, 1800);
    setTimeout(function () {
      unwrapAll('mark.dsh-flash');
    }, 3200);
  }
  function setMode(next) {
    mode = next;
    var cls = document.documentElement.classList;
    cls.remove('dsh-mode-pick', 'dsh-mode-area', 'dsh-mode-text', 'dsh-mode-read');
    cls.add('dsh-mode-' + mode);
    if (hoverBox) hoverBox.style.display = 'none';
    if (mode !== 'area' && bandBox) bandBox.style.display = 'none';
    if (mode !== 'pick' && pickedBox) pickedBox.style.display = 'none';
  }
  window.addEventListener('message', function (ev) {
    if (ev.source !== parent) return;
    var msg = ev.data;
    if (!msg || msg.target !== 'dsh-html-doc') return;
    if (msg.type === 'mode') setMode(msg.mode);
    else if (msg.type === 'notes') {
      notes = Array.isArray(msg.notes) ? msg.notes : [];
      activeNote = msg.active || 0;
      drawNotes();
    } else if (msg.type === 'reveal') {
      activeNote = msg.id;
      drawNotes();
      var m = document.querySelector('mark.dsh-hl[data-dsh-note="' + Number(msg.id) + '"]');
      if (m) m.scrollIntoView({ block: 'center' });
    } else if (msg.type === 'flash') flash(msg.quote);
    else if (msg.type === 'zoom') document.documentElement.style.zoom = String(msg.value || 1);
    else if (msg.type === 'clear') {
      var s = window.getSelection();
      if (s) s.removeAllRanges();
      hadSelection = false;
      if (pickedBox) pickedBox.style.display = 'none';
      if (bandBox) bandBox.style.display = 'none';
    } else if (msg.type === 'scrollTo') window.scrollTo(0, Number(msg.y) || 0);
  });

  // ------------------------------------------------------------- scroll and ready
  var scrollTimer = 0;
  window.addEventListener('scroll', function () {
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(function () {
      post({ type: 'scroll', y: Math.round(window.scrollY) });
    }, 250);
  });
  function ready() {
    var m = /[#&]y=(\d+)/.exec(location.hash || '');
    if (m) window.scrollTo(0, Number(m[1]));
    setMode(mode);
    post({ type: 'ready', title: document.title || '', length: joined(textNodes()).length });
  }
  if (document.readyState === 'complete') ready();
  else window.addEventListener('load', ready);
})();
