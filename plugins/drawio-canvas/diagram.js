/**
 * Pure helpers for draw.io XML: reading cells, telling the user's drawings from the agent's,
 * and describing both for the agent. No DSH imports, so the tests can load it directly.
 */

/** Stroke and font colour the editor gives to shapes the user draws (set by the Client half). */
export const PEN_COLOR = '#D6336C';
/** Style key that marks a user-drawn cell in the XML the agent reads and writes. */
export const USER_KEY = 'byUser';

const MAX_NODES = 200_000;
const LIST_CAP = 40;
const RELATED_CAP = 6;
const LABEL_CAP = 80;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function decodeEntities(text) {
  if (typeof text !== 'string' || text.indexOf('&') < 0) return text;
  return text.replace(/&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (whole, name) => {
    if (name[0] === '#') {
      const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      try {
        return String.fromCodePoint(code);
      } catch {
        return whole;
      }
    }
    return Object.prototype.hasOwnProperty.call(ENTITIES, name) ? ENTITIES[name] : whole;
  });
}

const ATTR = /([^\s=/<>"']+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const TAG_STOP = /["'>]/g;

/**
 * A small, tolerant XML reader that builds plain objects (never a DOM).
 * Each element: { tag, attrs, children, text, start, tagEnd, end, spans } where `spans` holds the
 * offsets of raw attribute values for elements named in `spanTags`.
 */
export function parseXml(text, spanTags) {
  const root = { tag: '#root', attrs: {}, children: [], text: '', start: 0, tagEnd: 0, end: text.length };
  const stack = [root];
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
      const stop = e < 0 ? n : e;
      const name = text.slice(lt + 2, stop).trim();
      for (let k = stack.length - 1; k > 0; k--) {
        if (stack[k].tag === name) {
          stack[k].end = Math.min(n, stop + 1);
          stack.length = k;
          break;
        }
      }
      i = Math.min(n, stop + 1);
      continue;
    }
    // Start tag: find its closing '>' outside quoted attribute values.
    let j = lt + 1;
    let close = -1;
    while (j < n) {
      TAG_STOP.lastIndex = j;
      const hit = TAG_STOP.exec(text);
      if (!hit) break;
      if (hit[0] === '>') {
        close = hit.index;
        break;
      }
      const q = text.indexOf(hit[0], hit.index + 1);
      if (q < 0) break;
      j = q + 1;
    }
    if (close < 0) break; // malformed tail
    if (++count > MAX_NODES) throw new Error('The XML has too many elements.');
    const selfClosing = text[close - 1] === '/';
    const body = text.slice(lt + 1, selfClosing ? close - 1 : close);
    const nameEnd = body.search(/[\s/]/);
    const tag = nameEnd < 0 ? body : body.slice(0, nameEnd);
    const node = { tag, attrs: {}, children: [], text: '', start: lt, tagEnd: close + 1, end: close + 1 };
    const wantSpans = !!(spanTags && spanTags.has(tag));
    if (wantSpans) node.spans = {};
    if (nameEnd >= 0) {
      ATTR.lastIndex = nameEnd;
      let m;
      while ((m = ATTR.exec(body))) {
        const raw = m[2] !== undefined ? m[2] : m[3];
        if (!(m[1] in node.attrs)) {
          node.attrs[m[1]] = decodeEntities(raw);
          if (wantSpans) {
            const valueEnd = lt + 1 + m.index + m[0].length - 1;
            node.spans[m[1]] = [valueEnd - raw.length, valueEnd];
          }
        }
      }
    }
    top.children.push(node);
    if (!selfClosing) stack.push(node);
    i = close + 1;
  }
  return root;
}

export function parseStyle(style) {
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

/** HTML label to one line of plain text. */
export function plainText(value, cap = LABEL_CAP) {
  if (typeof value !== 'string' || !value) return '';
  const text = decodeEntities(value.replace(/<br\s*\/?>/gi, ' ').replace(/<\/(div|p|li|h\d)>/gi, ' ').replace(/<[^>]*>/g, ''))
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > cap ? text.slice(0, cap) + '…' : text;
}

const num = (v) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};
const point = (node) => ({ x: num(node.attrs.x), y: num(node.attrs.y) });

/** Read every mxCell of the XML (all pages). Returns { cells: Map<id, cell>, pages: Map<id, cell>[] }. */
export function readCells(xml) {
  const root = parseXml(String(xml ?? ''), new Set(['mxCell']));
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
          const cell = {
            id,
            value: (wrapper ? wrapper.attrs.label : child.attrs.value) ?? '',
            style,
            styleMap: parsed.map,
            flags: parsed.flags,
            vertex: child.attrs.vertex === '1',
            edge: child.attrs.edge === '1',
            parent: child.attrs.parent ?? '',
            source: child.attrs.source ?? '',
            target: child.attrs.target ?? '',
            geo: null,
            sourcePoint: null,
            targetPoint: null,
            waypoints: [],
            node: child,
          };
          for (const g of child.children) {
            if (g.tag !== 'mxGeometry') continue;
            cell.geo = { x: num(g.attrs.x), y: num(g.attrs.y), w: num(g.attrs.width), h: num(g.attrs.height), relative: g.attrs.relative === '1', offset: null };
            for (const p of g.children) {
              if (p.tag === 'mxPoint') {
                if (p.attrs.as === 'sourcePoint') cell.sourcePoint = point(p);
                else if (p.attrs.as === 'targetPoint') cell.targetPoint = point(p);
                else if (p.attrs.as === 'offset') cell.geo.offset = point(p);
              } else if (p.tag === 'Array' && p.attrs.as === 'points') {
                cell.waypoints = p.children.filter((q) => q.tag === 'mxPoint').map(point);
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

/** Shapes and connectors, as opposed to the root and layer cells. */
export const isDrawable = (cell) => !!cell && (cell.vertex || cell.edge);

export function kindOf(cell) {
  const s = cell.styleMap;
  if (cell.edge) {
    const end = s.endArrow ?? 'classic';
    const start = s.startArrow ?? 'none';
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
  if (s.shape) return s.shape.length > 30 ? s.shape.slice(0, 30) : s.shape;
  return 'rectangle';
}

/** Top-left corner a child's geometry is relative to. */
function originOf(cells, id, depth = 0) {
  const cell = cells.get(id);
  if (!cell || depth > 50 || !cell.vertex) return { x: 0, y: 0 };
  const box = boxOf(cells, cell, depth + 1);
  return box ? { x: box.x, y: box.y } : { x: 0, y: 0 };
}

/** Absolute box of a vertex in diagram coordinates, or null (edges, labels on edges). */
export function boxOf(cells, cell, depth = 0) {
  if (!cell || !cell.vertex || !cell.geo || depth > 50) return null;
  const parent = cells.get(cell.parent);
  if (parent && parent.edge) return null;
  const g = cell.geo;
  if (g.relative) {
    const pb = parent ? boxOf(cells, parent, depth + 1) : null;
    if (!pb) return null;
    const off = g.offset || { x: 0, y: 0 };
    return { x: pb.x + g.x * pb.w + off.x, y: pb.y + g.y * pb.h + off.y, w: g.w, h: g.h };
  }
  const o = originOf(cells, cell.parent, depth + 1);
  return { x: o.x + g.x, y: o.y + g.y, w: g.w, h: g.h };
}

/** End points of an edge: { source: { cell } | { point }, target: … , waypoints }. */
export function endsOf(cells, edge) {
  const o = originOf(cells, edge.parent);
  const abs = (p) => (p ? { x: o.x + p.x, y: o.y + p.y } : null);
  const end = (id, p) => {
    const cell = id ? cells.get(id) : null;
    if (cell) return { cell };
    const at = abs(p);
    return at ? { point: at } : {};
  };
  return { source: end(edge.source, edge.sourcePoint), target: end(edge.target, edge.targetPoint), waypoints: edge.waypoints.map(abs) };
}

export const intersects = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const encloses = (outer, inner) => inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
const holds = (box, p) => p.x >= box.x && p.x <= box.x + box.w && p.y >= box.y && p.y <= box.y + box.h;

const sameColor = (a, b) => typeof a === 'string' && a.trim().toLowerCase() === b.toLowerCase();
/** The marks a user-drawn cell carries in its own style. */
export const hasUserMark = (cell) => cell.styleMap[USER_KEY] === '1';
export const hasPenColor = (cell) => sameColor(cell.styleMap.strokeColor, PEN_COLOR) || sameColor(cell.styleMap.fontColor, PEN_COLOR);

/**
 * Ids of user-drawn cells. `userIds` is the Client's list when it sent one; without it the pen colour
 * and the ids missing from the agent's last diagram decide.
 */
export function userSet(cells, userIds, baseline) {
  const out = new Set();
  const listed = userIds ? new Set(userIds) : null;
  for (const cell of cells.values()) {
    if (!isDrawable(cell)) continue;
    if (hasUserMark(cell) || (listed && listed.has(cell.id))) out.add(cell.id);
    else if (!listed && (hasPenColor(cell) || (baseline && !baseline.has(cell.id)))) out.add(cell.id);
  }
  return out;
}

/** Add the user mark to the style of the given cells; returns the new XML. */
export function markUserCells(xml, cells, ids) {
  const edits = [];
  for (const id of ids) {
    const cell = cells.get(id);
    if (!cell || hasUserMark(cell)) continue;
    const node = cell.node;
    const span = node.spans && node.spans.style;
    if (span) {
      const raw = xml.slice(span[0], span[1]).replace(/[;\s]+$/, '');
      edits.push([span[0], span[1], (raw ? raw + ';' : '') + USER_KEY + '=1;']);
    } else {
      const at = node.start + 1 + node.tag.length;
      edits.push([at, at, ` style="${USER_KEY}=1;"`]);
    }
  }
  edits.sort((a, b) => b[0] - a[0]);
  let out = xml;
  for (const [from, to, text] of edits) out = out.slice(0, from) + text + out.slice(to);
  return out;
}

const round = (v) => Math.round(v);
/** `id "label"` for a cell, as the agent sees ids in the XML. */
export function refOf(cell) {
  const label = plainText(cell.value);
  return label ? `${cell.id} "${label}"` : `${cell.id} (${kindOf(cell)}, no label)`;
}
const refs = (list) => {
  const shown = list.slice(0, RELATED_CAP).map(refOf).join(', ');
  return list.length > RELATED_CAP ? `${shown} and ${list.length - RELATED_CAP} more` : shown;
};

function describeUserCell(cells, cell, users) {
  const label = plainText(cell.value);
  const head = `- ${cell.id} [${kindOf(cell)}]${label ? ` "${label}"` : ''}`;
  if (cell.edge) {
    const ends = endsOf(cells, cell);
    const vertices = [...cells.values()].filter((c) => c.vertex && c.id !== cell.id);
    const at = (end) => {
      if (end.cell) return refOf(end.cell);
      if (!end.point) return 'nowhere';
      let hit = null;
      let area = Infinity;
      for (const v of vertices) {
        const box = boxOf(cells, v);
        if (box && holds(box, end.point) && box.w * box.h < area) {
          hit = v;
          area = box.w * box.h;
        }
      }
      const where = `(${round(end.point.x)},${round(end.point.y)})`;
      return hit ? `${where} on ${refOf(hit)}` : where;
    };
    return `${head} from ${at(ends.source)} to ${at(ends.target)}`;
  }
  const box = boxOf(cells, cell);
  if (!box) {
    const parent = cells.get(cell.parent);
    return parent && parent.edge ? `${head} label on ${refOf(parent)}` : head;
  }
  const inside = [];
  const over = [];
  const within = [];
  for (const other of cells.values()) {
    if (!other.vertex || other.id === cell.id || users.has(other.id)) continue;
    const ob = boxOf(cells, other);
    if (!ob || !intersects(box, ob)) continue;
    if (encloses(box, ob)) inside.push(other);
    else if (encloses(ob, box)) within.push(other);
    else over.push(other);
  }
  const facts = [];
  if (inside.length) facts.push(`encloses ${refs(inside)}`);
  if (over.length) facts.push(`overlaps ${refs(over)}`);
  if (within.length) {
    // The innermost container says the most.
    within.sort((a, b) => {
      const ba = boxOf(cells, a);
      const bb = boxOf(cells, b);
      return ba.w * ba.h - bb.w * bb.h;
    });
    facts.push(`inside ${refOf(within[0])}`);
  }
  const edgeHits = [...cells.values()].filter((c) => c.edge && !users.has(c.id) && edgeCrosses(cells, c, box));
  if (edgeHits.length) facts.push(`over connector ${refs(edgeHits)}`);
  return `${head} at (${round(box.x)},${round(box.y)}) size ${round(box.w)}x${round(box.h)}${facts.length ? ' — ' + facts.join('; ') : ''}`;
}

/** Rough test: does the straight path through an edge's end points and waypoints touch the box? */
function edgeCrosses(cells, edge, box) {
  const ends = endsOf(cells, edge);
  const center = (end) => {
    if (end.point) return end.point;
    const b = end.cell ? boxOf(cells, end.cell) : null;
    return b ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : null;
  };
  const pts = [center(ends.source), ...ends.waypoints, center(ends.target)].filter(Boolean);
  for (let i = 0; i + 1 < pts.length; i++) if (segmentHitsBox(pts[i], pts[i + 1], box)) return true;
  return false;
}

export function segmentHitsBox(a, b, box) {
  if (holds(box, a) || holds(box, b)) return true;
  const corners = [
    { x: box.x, y: box.y },
    { x: box.x + box.w, y: box.y },
    { x: box.x + box.w, y: box.y + box.h },
    { x: box.x, y: box.y + box.h },
  ];
  const cross = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  for (let i = 0; i < 4; i++) {
    const c = corners[i];
    const d = corners[(i + 1) % 4];
    if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) return true;
  }
  return false;
}

function describeChange(now, before, nowCells, beforeCells) {
  const facts = [];
  const a = plainText(before.value, 60);
  const b = plainText(now.value, 60);
  if (a !== b) facts.push(`label "${a}" → "${b}"`);
  if (before.geo && now.geo && !before.edge) {
    if (round(before.geo.x) !== round(now.geo.x) || round(before.geo.y) !== round(now.geo.y)) {
      const from = boxOf(beforeCells, before) || before.geo;
      const to = boxOf(nowCells, now) || now.geo;
      facts.push(`moved (${round(from.x)},${round(from.y)}) → (${round(to.x)},${round(to.y)})`);
    }
    if (round(before.geo.w) !== round(now.geo.w) || round(before.geo.h) !== round(now.geo.h)) {
      facts.push(`resized ${round(before.geo.w)}x${round(before.geo.h)} → ${round(now.geo.w)}x${round(now.geo.h)}`);
    }
  }
  if (before.edge) {
    if (before.source !== now.source) facts.push(`source ${before.source || 'none'} → ${now.source || 'none'}`);
    if (before.target !== now.target) facts.push(`target ${before.target || 'none'} → ${now.target || 'none'}`);
    const sig = (c) => JSON.stringify([c.sourcePoint, c.targetPoint, c.waypoints].map((v) => (Array.isArray(v) ? v.map((p) => [round(p.x), round(p.y)]) : v ? [round(v.x), round(v.y)] : null)));
    if (before.source === now.source && before.target === now.target && sig(before) !== sig(now)) facts.push('rerouted');
  }
  if (before.parent !== now.parent) facts.push(`moved into ${now.parent}`);
  const keys = new Set([...Object.keys(before.styleMap), ...Object.keys(now.styleMap)]);
  keys.delete(USER_KEY);
  const changed = [...keys].filter((k) => before.styleMap[k] !== now.styleMap[k]);
  const flagsChanged = before.flags.join(';') !== now.flags.join(';');
  if (changed.length || flagsChanged) {
    const shown = changed.slice(0, 6).join(', ');
    facts.push(`style changed${shown ? ` (${shown}${changed.length > 6 ? ', …' : ''})` : ''}`);
  }
  return facts;
}

/** Keep what a panel may send as a marked selection. */
export function cleanMark(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const ids = (list) => (Array.isArray(list) ? list.filter((v) => typeof v === 'string' && v.length <= 200).slice(0, 200) : []);
  const a = raw.area && typeof raw.area === 'object' ? raw.area : null;
  const area = a && [a.x, a.y, a.w, a.h].every((v) => Number.isFinite(Number(v))) ? { x: round(Number(a.x)), y: round(Number(a.y)), w: round(Number(a.w)), h: round(Number(a.h)) } : null;
  const mark = { kind: raw.kind === 'request' ? 'request' : 'question', ids: ids(raw.ids), areaIds: ids(raw.areaIds), area };
  return mark.ids.length || mark.area ? mark : null;
}

/**
 * Describe the diagram for the agent.
 * @param xml current diagram XML
 * @param options { userIds?: string[], baselineXml?: string, mark? }
 * @returns { text, userIds: string[], users: number, changed: number }
 */
export function analyse(xml, options = {}) {
  const { cells } = readCells(xml);
  let baseline = null;
  if (typeof options.baselineXml === 'string' && options.baselineXml) {
    try {
      baseline = readCells(options.baselineXml).cells;
    } catch {
      baseline = null;
    }
  }
  const users = userSet(cells, options.userIds, baseline);
  const lines = [];
  const userCells = [...cells.values()].filter((c) => users.has(c.id));
  if (userCells.length) {
    lines.push(`User-drawn shapes (${userCells.length}) — the user's marks for talking to you, not part of your diagram:`);
    for (const cell of userCells.slice(0, LIST_CAP)) lines.push(describeUserCell(cells, cell, users));
    if (userCells.length > LIST_CAP) lines.push(`… and ${userCells.length - LIST_CAP} more (see the XML: style contains ${USER_KEY}=1).`);
  } else {
    lines.push('No user-drawn shapes.');
  }
  let changed = 0;
  if (baseline) {
    const notes = [];
    for (const before of baseline.values()) {
      if (!isDrawable(before) || hasUserMark(before) || users.has(before.id)) continue;
      const now = cells.get(before.id);
      if (!now) {
        notes.push(`- ${refOf(before)}: deleted`);
        continue;
      }
      const facts = describeChange(now, before, cells, baseline);
      if (facts.length) notes.push(`- ${refOf(now)}: ${facts.join('; ')}`);
    }
    changed = notes.length;
    if (notes.length) {
      lines.push(`Your shapes the user changed (${notes.length}):`);
      lines.push(...notes.slice(0, LIST_CAP));
      if (notes.length > LIST_CAP) lines.push(`… and ${notes.length - LIST_CAP} more.`);
    }
  }
  const mark = options.mark;
  if (mark) {
    const named = (list) => list.map((id) => cells.get(id)).filter(Boolean);
    const parts = [];
    const picked = named(mark.ids);
    if (picked.length) parts.push(`shapes ${refs(picked)}`);
    if (mark.area) {
      const inArea = named(mark.areaIds);
      parts.push(`area x=${mark.area.x} y=${mark.area.y} width=${mark.area.w} height=${mark.area.h}${inArea.length ? ` containing ${refs(inArea)}` : ''}`);
    }
    if (parts.length) lines.push(`Last marked selection (${mark.kind}): ${parts.join('; ')}.`);
  }
  return { text: lines.join('\n'), userIds: [...users], users: userCells.length, changed };
}
