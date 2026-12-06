const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'knowledge-'));
process.env.KNOWLEDGE_PATH = root;
const load = require('./helpers/load-typescript.cjs')();
const list = load(path.resolve('app/api/knowledge/route.ts'));
const item = load(path.resolve('app/api/knowledge/[id]/route.ts'));
const source = load(path.resolve('app/api/knowledge/sources/[name]/route.ts'));
const graph = load(path.resolve('lib/knowledgeGraph.ts'));

const ctx = (id) => ({ params: Promise.resolve({ id }) });
const page = (id, topic, relations = [], body = '\n## 机制\n\n正文。\n') => fs.writeFileSync(path.join(root, 'points', `${id}.md`),
  ['---', `id: ${id}`, `title: ${id.toUpperCase()}`, `topic: ${topic}`, `summary: about ${id}`,
    ...(relations.length ? ['relations:', ...relations.map((r) => `  - ${r}`)] : []), 'sources:', '  - s1', 'updated: 2026-12-04', '---'].join('\n') + '\n' + body);
const patch = (id, body) => item.PATCH(new Request('http://localhost', { method: 'PATCH', body: JSON.stringify(body) }), ctx(id));

test.after(() => { assert.equal(path.dirname(root), path.resolve(os.tmpdir())); fs.rmSync(root, { recursive: true }); delete process.env.KNOWLEDGE_PATH; });
test.beforeEach(() => {
  for (const d of ['points', 'sources']) { fs.rmSync(path.join(root, d), { recursive: true, force: true }); fs.mkdirSync(path.join(root, d)); }
  fs.writeFileSync(path.join(root, 'taxonomy.json'), JSON.stringify({ domains: [{ id: 'os', title: 'OS', intro: '', topics: [{ id: 'net', title: 'Net', intro: '' }] }] }));
});

test('an empty or missing knowledge base reads as empty, not as an error', async () => {
  fs.rmSync(path.join(root, 'points'), { recursive: true });
  const res = await list.GET();
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).points, []);
});

test('the index has every page without its body, the edges, and the problems', async () => {
  page('socket', 'net');
  page('epoll', 'net', ['requires socket', 'contrasts select ?']);
  page('select', 'net');
  page('lonely', 'nowhere');
  const idx = await (await list.GET()).json();
  assert.deepEqual(idx.points.map((p) => p.id).sort(), ['epoll', 'lonely', 'select', 'socket']);
  assert.equal(idx.points.find((p) => p.id === 'epoll').body, undefined);
  assert.deepEqual(idx.edges.map((e) => `${e.source}>${e.target}:${e.type}${e.inferred ? '?' : ''}`), ['socket>epoll:prereq', 'select>epoll:contrast?']);
  assert.deepEqual(idx.problems.filter((p) => p.page === 'lonely').map((p) => p.message), ['topic "nowhere" is not in taxonomy.json', 'not connected to any other page']);

  const full = await (await item.GET(new Request('http://localhost'), ctx('epoll'))).json();
  assert.match(full.body, /## 机制/);
  assert.equal((await item.GET(new Request('http://localhost'), ctx('../taxonomy'))).status, 404);
});

test('confirming or removing a relation edits only the page it is written on', async () => {
  page('socket', 'net');
  page('select', 'net');
  page('epoll', 'net', ['requires socket', 'contrasts select ?'], '\n## 机制\n\nBody stays.\n');
  const before = fs.readFileSync(path.join(root, 'points', 'socket.md'), 'utf8');

  assert.equal((await patch('epoll', { action: 'confirm', type: 'contrasts', to: 'select' })).status, 200);
  let text = fs.readFileSync(path.join(root, 'points', 'epoll.md'), 'utf8');
  assert.match(text, /  - contrasts select\nsources:/);
  assert.ok(text.endsWith('## 机制\n\nBody stays.\n'));

  assert.equal((await patch('epoll', { action: 'remove', type: 'requires', to: 'socket' })).status, 200);
  text = fs.readFileSync(path.join(root, 'points', 'epoll.md'), 'utf8');
  assert.doesNotMatch(text, /requires socket/);
  assert.equal(fs.readFileSync(path.join(root, 'points', 'socket.md'), 'utf8'), before);

  assert.equal((await patch('epoll', { action: 'remove', type: 'requires', to: 'socket' })).status, 404);
  assert.equal((await patch('epoll', { action: 'delete', type: 'requires', to: 'socket' })).status, 400);
  assert.equal((await patch('../x', { action: 'confirm', type: 'requires', to: 'socket' })).status, 400);
});

test('sources are served by name and cannot reach outside sources/', async () => {
  fs.writeFileSync(path.join(root, 'sources', '2026-12-03-ab-1-2.md'), '# excerpt');
  assert.equal((await (await source.GET(new Request('http://localhost'), { params: Promise.resolve({ name: '2026-12-03-ab-1-2' }) })).json()).text, '# excerpt');
  assert.equal((await source.GET(new Request('http://localhost'), { params: Promise.resolve({ name: '../taxonomy' }) })).status, 404);
});

test('the reading order inside a topic follows "read first" relations', () => {
  const edges = [
    { source: 'closure', target: 'latebind', type: 'extends', inferred: false, owner: 'latebind' },
    { source: 'codeobj', target: 'closure', type: 'prereq', inferred: false, owner: 'closure' },
    { source: 'closure', target: 'partial', type: 'contrast', inferred: false, owner: 'partial' },
  ];
  assert.deepEqual(graph.readingOrder(['latebind', 'partial', 'closure', 'codeobj'], edges), ['partial', 'codeobj', 'closure', 'latebind']);
});

test('the overview bundles lines between topics and draws the selected page\'s own lines', () => {
  const points = [
    { id: 'a', title: 'A', topic: 't1' }, { id: 'b', title: 'B', topic: 't1' }, { id: 'c', title: 'C', topic: 't2' }, { id: 'd', title: 'D', topic: 't2' },
  ].map((p) => ({ ...p, summary: '', relations: [], sources: [], updated: '' }));
  const tax = { domains: [{ id: 'x', title: 'X', intro: '', topics: [{ id: 't1', title: 'T1', intro: '' }, { id: 't2', title: 'T2', intro: '' }] }] };
  const edges = [
    { source: 'a', target: 'b', type: 'prereq', inferred: false, owner: 'b' },
    { source: 'a', target: 'c', type: 'uses', inferred: false, owner: 'c' },
    { source: 'b', target: 'd', type: 'uses', inferred: false, owner: 'd' },
  ];
  const s = graph.structure(tax, points);
  const opts = { view: 'all', selected: 'a', topic: 't1', collapse: false, edgeMode: 'topic', hops: 1, types: new Set(['prereq', 'uses', 'extends', 'contrast', 'tradeoff']), showInferred: true };
  const els = graph.libraryEdges(points, edges, s, opts);
  assert.deepEqual(els.map((e) => e.data.id), ['prereq:a>b', 'uses:a>c', 'bundle:t1|t2']);
  assert.equal(els[2].data.n, 1, 'the selected page\'s own line is not counted in the bundle');
  assert.equal(graph.libraryEdges(points, edges, s, { ...opts, edgeMode: 'all' }).length, 3);
  assert.equal(graph.libraryEdges(points, edges, s, { ...opts, edgeMode: 'selected' }).length, 2);

  const { positions: pos, titles } = graph.libraryPositions(points, edges, s, opts, { w: 900, h: 600 });
  assert.ok(titles.domain > 0 && titles.topic > 0);
  assert.deepEqual(Object.keys(pos).sort(), ['a', 'b', 'c', 'd']);
  assert.ok(pos.a.y < pos.b.y, 'a is read before b, so it sits in a higher row');
});
