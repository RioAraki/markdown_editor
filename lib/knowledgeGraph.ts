import type { Edge, EdgeType, Taxonomy } from '@shared/knowledge/model';
import type { PointSummary } from '@/lib/knowledgeFileSystem';

/**
 * What the knowledge graph draws, as plain data: element lists for Cytoscape
 * and the whole-library layout. No Cytoscape or React here, so it can be tested
 * on its own.
 */

export type GraphView = 'all' | 'topic' | 'local';
/** Lines in the expanded whole-library view. See libraryEdges. */
export type EdgeMode = 'selected' | 'topic' | 'all';

export const EDGE_TYPES: Record<EdgeType, { label: string; color: string; arrow: boolean; out: string; in: string }> = {
  prereq:   { label: '前置',       color: '#1c1917', arrow: true,  out: '后续（以它为基础）', in: '前置（先懂这些）' },
  uses:     { label: '被谁用',     color: '#2563eb', arrow: true,  out: '被谁用',             in: '底层机制' },
  extends:  { label: '延伸',       color: '#a8a29e', arrow: true,  out: '延伸',               in: '延伸自' },
  contrast: { label: '对比',       color: '#ea580c', arrow: false, out: '对比',               in: '对比' },
  tradeoff: { label: '同一种思路', color: '#9333ea', arrow: false, out: '同一种思路',         in: '同一种思路' },
};
/** These mean "read the source first"; contrast and tradeoff have no order. */
const ORDERED = new Set<EdgeType>(['prereq', 'uses', 'extends']);

const PALETTE: [string, string][] = [
  ['#0369a1', '#e0f2fe'], ['#047857', '#d1fae5'], ['#7c3aed', '#ede9fe'], ['#b45309', '#fef3c7'],
  ['#be123c', '#ffe4e6'], ['#0f766e', '#ccfbf1'], ['#4338ca', '#e0e7ff'], ['#a16207', '#fef9c3'], ['#475569', '#f1f5f9'],
];
export const UNSORTED_TOPIC = '_unsorted';

export interface DomainInfo { id: string; title: string; intro: string; color: string; tint: string }
export interface TopicInfo { id: string; title: string; intro: string; domain: string }

/** The taxonomy as lookups, with a catch-all topic for pages whose topic is unknown. */
export function structure(taxonomy: Taxonomy, points: PointSummary[]) {
  const domains = new Map<string, DomainInfo>();
  const topics = new Map<string, TopicInfo>();
  taxonomy.domains.forEach((d, i) => {
    const [color, tint] = PALETTE[i % PALETTE.length];
    domains.set(d.id, { id: d.id, title: d.title, intro: d.intro, color, tint });
    for (const t of d.topics) topics.set(t.id, { id: t.id, title: t.title, intro: t.intro, domain: d.id });
  });
  if (points.some((p) => !topics.has(p.topic))) {
    domains.set('_other', { id: '_other', title: '未归类', intro: '主题不在目录里的知识点。', color: '#57534e', tint: '#f5f5f4' });
    topics.set(UNSORTED_TOPIC, { id: UNSORTED_TOPIC, title: '未归类', intro: '这些页面的主题在 taxonomy.json 里找不到。', domain: '_other' });
  }
  const topicOf = (p: PointSummary) => (topics.has(p.topic) ? p.topic : UNSORTED_TOPIC);
  return { domains, topics, topicOf };
}
export type Structure = ReturnType<typeof structure>;

export interface GraphOptions {
  view: GraphView;
  selected: string | null;
  topic: string | null;
  collapse: boolean;
  edgeMode: EdgeMode;
  hops: 1 | 2;
  types: Set<EdgeType>;
  showInferred: boolean;
}

interface El { data: Record<string, unknown>; classes?: string }

/** Width of a line of text at `px`, counting CJK characters as square and the rest as 0.6 wide. */
export const textWidth = (s: string, px: number) => [...s].reduce((w, ch) => w + (ch.charCodeAt(0) > 255 ? px : px * 0.6), 0);
/** Width of a point box, sized for its 13px title. */
export const labelWidth = (s: string) => Math.max(60, textWidth(s, 14) + 20);

export function visibleEdges(edges: Edge[], o: GraphOptions) {
  return edges.filter((e) => o.types.has(e.type) && (o.showInferred || !e.inferred));
}
const edgeId = (e: Edge) => `${e.type}:${e.source}>${e.target}`;

function edgeEl(e: Edge, extra = ''): El {
  const t = EDGE_TYPES[e.type];
  return {
    data: { id: edgeId(e), source: e.source, target: e.target, type: e.type, color: t.color, label: t.label + (e.inferred ? '（推断）' : '') },
    classes: [e.type, e.inferred ? 'inferred' : '', t.arrow ? 'arrow' : '', extra].filter(Boolean).join(' '),
  };
}

function pointEl(p: PointSummary, s: Structure, parent: string | undefined, faded: boolean): El {
  const d = s.domains.get(s.topics.get(s.topicOf(p))!.domain)!;
  return { data: { id: p.id, label: p.title, parent, color: d.color, tint: d.tint, w: labelWidth(p.title), kind: 'point' }, classes: faded ? 'faded' : '' };
}

/**
 * Lines for the expanded whole-library view:
 *   selected: only the selected page's own lines;
 *   topic:    lines inside a topic are left out (rows already show the order),
 *             lines between topics are bundled per pair of topic boxes, and the
 *             selected page's own lines are drawn on top;
 *   all:      every line.
 */
export function libraryEdges(points: PointSummary[], edges: Edge[], s: Structure, o: GraphOptions): El[] {
  const visible = visibleEdges(edges, o);
  if (o.edgeMode === 'all') return visible.map((e) => edgeEl(e));
  const own = (e: Edge) => e.source === o.selected || e.target === o.selected;
  const els = visible.filter(own).map((e) => edgeEl(e, 'focus'));
  if (o.edgeMode === 'topic') {
    const byId = new Map(points.map((p) => [p.id, p]));
    const bundles = new Map<string, number>();
    for (const e of visible) {
      if (own(e)) continue;
      const a = s.topicOf(byId.get(e.source)!), b = s.topicOf(byId.get(e.target)!);
      if (a === b) continue;
      const key = [a, b].sort().join('|');
      bundles.set(key, (bundles.get(key) ?? 0) + 1);
    }
    for (const [key, n] of bundles) {
      const [a, b] = key.split('|');
      els.push({ data: { id: `bundle:${key}`, source: `t:${a}`, target: `t:${b}`, n, label: `${s.topics.get(a)!.title} — ${s.topics.get(b)!.title}：${n} 条` }, classes: 'bundle' });
    }
  }
  return els;
}

/** Everything one view draws. */
export function elementsFor(points: PointSummary[], edges: Edge[], s: Structure, o: GraphOptions): El[] {
  const els: El[] = [];
  const visible = visibleEdges(edges, o);
  const byId = new Map(points.map((p) => [p.id, p]));
  const usedTopics = new Set(points.map((p) => s.topicOf(p)));
  const usedDomains = new Set([...usedTopics].map((t) => s.topics.get(t)!.domain));

  if (o.view === 'all') {
    for (const d of s.domains.values()) if (usedDomains.has(d.id)) els.push({ data: { id: `d:${d.id}`, label: d.title, color: d.color, tint: d.tint, kind: 'domain' } });
    if (o.collapse) {
      for (const t of s.topics.values()) {
        if (!usedTopics.has(t.id)) continue;
        const d = s.domains.get(t.domain)!;
        const n = points.filter((p) => s.topicOf(p) === t.id).length;
        const label = `${t.title} · ${n}`;
        els.push({ data: { id: `t:${t.id}`, label, parent: `d:${t.domain}`, color: d.color, tint: d.tint, kind: 'topicnode', w: labelWidth(label) + 10 } });
      }
      const agg = new Map<string, number>();
      for (const e of visible) {
        const a = s.topicOf(byId.get(e.source)!), b = s.topicOf(byId.get(e.target)!);
        if (a === b) continue;
        const key = [a, b].sort().join('|');
        agg.set(key, (agg.get(key) ?? 0) + 1);
      }
      for (const [key, n] of agg) {
        const [a, b] = key.split('|');
        els.push({ data: { id: `agg:${key}`, source: `t:${a}`, target: `t:${b}`, label: String(n), n }, classes: 'agg' });
      }
      return els;
    }
    for (const t of s.topics.values()) {
      if (!usedTopics.has(t.id)) continue;
      const d = s.domains.get(t.domain)!;
      els.push({ data: { id: `t:${t.id}`, label: t.title, parent: `d:${t.domain}`, color: d.color, tint: d.tint, kind: 'topic' } });
    }
    for (const p of points) els.push(pointEl(p, s, `t:${s.topicOf(p)}`, false));
    els.push(...libraryEdges(points, edges, s, o));
    return els;
  }

  if (o.view === 'topic' && o.topic) {
    const t = s.topics.get(o.topic);
    if (!t) return els;
    const d = s.domains.get(t.domain)!;
    els.push({ data: { id: `t:${t.id}`, label: t.title, color: d.color, tint: d.tint, kind: 'topic' } });
    const inside = new Set(points.filter((p) => s.topicOf(p) === t.id).map((p) => p.id));
    const keep = visible.filter((e) => inside.has(e.source) || inside.has(e.target));
    const shown = new Set(inside);
    for (const e of keep) { shown.add(e.source); shown.add(e.target); }
    for (const id of shown) els.push(pointEl(byId.get(id)!, s, inside.has(id) ? `t:${t.id}` : undefined, !inside.has(id)));
    for (const e of keep) els.push(edgeEl(e));
    return els;
  }

  // local: the selected page and its neighbours, one or two hops out
  if (!o.selected || !byId.has(o.selected)) return els;
  const shown = new Set([o.selected]);
  let frontier = [o.selected];
  for (let hop = 0; hop < o.hops; hop++) {
    const next: string[] = [];
    for (const e of visible) {
      for (const [a, b] of [[e.source, e.target], [e.target, e.source]]) {
        if (frontier.includes(a) && !shown.has(b)) { shown.add(b); next.push(b); }
      }
    }
    frontier = next;
  }
  for (const id of shown) els.push(pointEl(byId.get(id)!, s, undefined, false));
  for (const e of visible) if (shown.has(e.source) && shown.has(e.target)) els.push(edgeEl(e));
  return els;
}

// ------------------------------------------------------------------ whole-library layout
// Deterministic rather than force-directed: a force layout lets nested boxes
// overlap once many lines run between them. Inside a topic, points sit in rows
// by "read first" depth, so top to bottom is the reading order; topics are
// packed into their domain and domains into the canvas, choosing the packing
// that can be shown at the largest zoom.

const GAP = 14, ROW = 46, POINT_H = 30, TOPIC_PAD = 10, DOMAIN_PAD = 14, TOPIC_GAP = 32, DOMAIN_GAP = 72;

/**
 * Domain and topic titles keep a fixed size on screen (`px`) while zooming,
 * but never grow past the band the layout reserved for them (`max`, in graph
 * units), so zoomed far out they shrink instead of covering their neighbours.
 */
export const TITLE = { domain: { px: 17, max: 96 }, topic: { px: 13, max: 80 } } as const;
export interface TitleSizes { domain: number; topic: number }
export const titleSize = (px: number, max: number, zoom: number) => Math.min(px / zoom, max);
const band = (font: number) => Math.ceil(font * 1.3) + 6;
const titleWidth = (s: string, font: number) => textWidth(s, font) * 1.08 + 16;

interface Box { w: number; h: number }

function shelfPack<T extends Box>(items: T[], targetWidth: number, gap: number) {
  let x = 0, y = 0, rowH = 0, width = 0;
  const at = items.map((it) => {
    if (x > 0 && x + it.w > targetWidth) { x = 0; y += rowH + gap; rowH = 0; }
    const p = { x, y };
    x += it.w + gap; rowH = Math.max(rowH, it.h); width = Math.max(width, x - gap);
    return p;
  });
  return { at, w: width, h: y + rowH };
}

function candidateWidths(items: Box[], gap: number) {
  const widths = new Set([Math.max(...items.map((i) => i.w))]);
  for (let start = 0; start < items.length; start++) {
    let w = 0;
    for (let k = start; k < items.length; k++) { w += items[k].w + (k > start ? gap : 0); widths.add(w); }
  }
  return [...widths].sort((a, b) => a - b);
}

/** The order to read a topic's pages in: each after everything inside the topic it builds on. */
export function readingOrder(ids: string[], edges: Edge[]): string[] {
  const inside = new Set(ids);
  const indeg = new Map(ids.map((id) => [id, 0]));
  const internal = edges.filter((e) => ORDERED.has(e.type) && inside.has(e.source) && inside.has(e.target));
  for (const e of internal) indeg.set(e.target, indeg.get(e.target)! + 1);
  const order: string[] = [];
  const queue = ids.filter((id) => indeg.get(id) === 0);
  while (queue.length) {
    const id = queue.shift()!;
    order.push(id);
    for (const e of internal) if (e.source === id) { indeg.set(e.target, indeg.get(e.target)! - 1); if (indeg.get(e.target) === 0) queue.push(e.target); }
  }
  for (const id of ids) if (!order.includes(id)) order.push(id); // cycles: append the rest as they are
  return order;
}

/** Points of one topic in rows by reading depth, relative to the block's top left. */
function topicRows(ids: string[], titles: Map<string, string>, edges: Edge[]) {
  const inside = new Set(ids);
  const level = new Map(ids.map((id) => [id, 0]));
  const internal = edges.filter((e) => ORDERED.has(e.type) && inside.has(e.source) && inside.has(e.target));
  for (let pass = 0; pass < ids.length; pass++) {
    for (const e of internal) level.set(e.target, Math.max(level.get(e.target)!, Math.min(ids.length, level.get(e.source)! + 1)));
  }
  const rows: string[][] = [];
  for (const id of ids) (rows[level.get(id)!] ||= []).push(id);
  const dense = rows.filter(Boolean);
  const rowWidths = dense.map((r) => r.reduce((w, id) => w + labelWidth(titles.get(id)!), 0) + GAP * (r.length - 1));
  const w = Math.max(...rowWidths, 60);
  const pos = new Map<string, { x: number; y: number }>();
  dense.forEach((r, i) => {
    let x = (w - rowWidths[i]) / 2;
    for (const id of r) { const nw = labelWidth(titles.get(id)!); pos.set(id, { x: x + nw / 2, y: i * ROW + POINT_H / 2 }); x += nw + GAP; }
  });
  return { pos, w, h: dense.length * ROW - (ROW - POINT_H) };
}

type Pos = Record<string, { x: number; y: number }>;

/**
 * Positions for the whole-library view, and the title sizes it reserved room
 * for. Titles are sized for the zoom the layout will be shown at, and that zoom
 * depends on the room the titles take, so the two are settled by iterating.
 */
export function libraryPositions(points: PointSummary[], edges: Edge[], s: Structure, o: GraphOptions, canvas: Box): { positions: Pos; titles: TitleSizes } {
  const visible = visibleEdges(edges, o);
  const titles = new Map(points.map((p) => [p.id, p.title]));
  const byTopic = new Map<string, string[]>();
  for (const p of points) { const t = s.topicOf(p); byTopic.set(t, [...(byTopic.get(t) ?? []), p.id]); }
  const rows = new Map([...byTopic].map(([t, ids]) => [t, topicRows(ids, titles, visible)]));

  let zoom = 0.3;
  let result: { positions: Pos; titles: TitleSizes } = { positions: {}, titles: { domain: TITLE.domain.max, topic: TITLE.topic.max } };
  for (let round = 0; round < 4; round++) {
    const sizes = { domain: titleSize(TITLE.domain.px, TITLE.domain.max, zoom), topic: titleSize(TITLE.topic.px, TITLE.topic.max, zoom) };
    const laid = layoutLibrary(s, o, rows, sizes, canvas);
    if (!laid) return result;
    result = { positions: laid.positions, titles: sizes };
    if (Math.abs(laid.zoom - zoom) < 0.005) break;
    zoom = laid.zoom;
  }
  return result;
}

type Rows = ReturnType<typeof topicRows>;

function layoutLibrary(s: Structure, o: GraphOptions, rows: Map<string, Rows>, sizes: TitleSizes, canvas: Box) {
  const fit = (w: number, h: number) => Math.min((canvas.w - 40) / w, (canvas.h - 40) / h);
  const topicBand = band(sizes.topic), domainBand = band(sizes.domain);

  type TopicBlock = { tk: string; inner: Rows | null; w: number; h: number };
  type DomainShape = { blocks: TopicBlock[]; packed: ReturnType<typeof shelfPack>; w: number; h: number };
  const options: DomainShape[][] = [];
  for (const d of s.domains.values()) {
    const blocks: TopicBlock[] = [...s.topics.values()].filter((t) => t.domain === d.id && rows.has(t.id)).map((t) => {
      if (o.collapse) return { tk: t.id, inner: null, w: labelWidth(`${t.title} · 00`) + 10, h: 34 };
      const inner = rows.get(t.id)!;
      // A topic is at least as wide as its title, so titles never run into the next box.
      return { tk: t.id, inner, w: Math.max(inner.w + TOPIC_PAD * 2, titleWidth(t.title, sizes.topic)), h: inner.h + TOPIC_PAD * 2 + topicBand };
    });
    if (!blocks.length) continue;
    blocks.sort((a, b) => b.h - a.h);
    const minW = titleWidth(d.title, sizes.domain);
    const shapes = candidateWidths(blocks, TOPIC_GAP).map((width) => {
      const packed = shelfPack(blocks, width, TOPIC_GAP);
      return { blocks, packed, w: Math.max(packed.w + DOMAIN_PAD * 2, minW), h: packed.h + DOMAIN_PAD * 2 + domainBand };
    });
    // Keep a handful of distinct shapes, spread over the range, so the search stays small.
    const distinct = shapes.filter((sh, i) => i === 0 || sh.w !== shapes[i - 1].w);
    const step = Math.max(1, Math.ceil(distinct.length / 6));
    options.push(distinct.filter((_, i) => i % step === 0 || i === distinct.length - 1));
  }

  let best: { score: number; items: DomainShape[]; packed: ReturnType<typeof shelfPack> } | null = null;
  const combos = options.reduce((n, opts) => n * opts.length, 1);
  const tryItems = (chosen: DomainShape[]) => {
    const items = [...chosen].sort((a, b) => b.h - a.h);
    for (const width of candidateWidths(items, DOMAIN_GAP)) {
      const packed = shelfPack(items, width, DOMAIN_GAP);
      const score = fit(packed.w, packed.h);
      if (!best || score > best.score) best = { score, items, packed };
    }
  };
  if (combos <= 4000) {
    const walk = (i: number, chosen: DomainShape[]) => {
      if (i === options.length) return tryItems(chosen);
      for (const shape of options[i]) walk(i + 1, [...chosen, shape]);
    };
    walk(0, []);
  } else {
    // Too many domains to try every combination: give each its squarest shape.
    tryItems(options.map((opts) => opts.reduce((a, b) => (Math.abs(a.w - a.h) < Math.abs(b.w - b.h) ? a : b))));
  }
  if (!best) return null;

  const positions: Pos = {};
  const { items, packed, score } = best as { items: DomainShape[]; packed: ReturnType<typeof shelfPack>; score: number };
  items.forEach((d, i) => {
    const contentW = d.w - DOMAIN_PAD * 2;
    const ox = packed.at[i].x + DOMAIN_PAD + (contentW - d.packed.w) / 2, oy = packed.at[i].y + DOMAIN_PAD + domainBand;
    d.blocks.forEach((b, j) => {
      const bx = ox + d.packed.at[j].x, by = oy + d.packed.at[j].y;
      if (!b.inner) { positions[`t:${b.tk}`] = { x: bx + b.w / 2, y: by + b.h / 2 }; return; }
      const left = bx + (b.w - b.inner.w) / 2;
      for (const [id, p] of b.inner.pos) positions[id] = { x: left + p.x, y: by + topicBand + TOPIC_PAD + p.y };
    });
  });
  return { positions, zoom: score };
}

/** A page's neighbours, grouped the way the page panel lists them. */
export function neighbours(id: string, edges: Edge[]) {
  const groups = new Map<string, { other: string; edge: Edge }[]>();
  for (const e of edges) {
    if (e.source !== id && e.target !== id) continue;
    const outgoing = e.source === id;
    const name = outgoing ? EDGE_TYPES[e.type].out : EDGE_TYPES[e.type].in;
    groups.set(name, [...(groups.get(name) ?? []), { other: outgoing ? e.target : e.source, edge: e }]);
  }
  const order = ['前置（先懂这些）', '底层机制', '延伸自', '后续（以它为基础）', '被谁用', '对比', '同一种思路', '延伸'];
  return order.filter((g) => groups.has(g)).map((g) => [g, groups.get(g)!] as const);
}
