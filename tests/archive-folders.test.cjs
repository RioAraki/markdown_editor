const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'archive-folders-'));
const archiveDir = path.join(root, 'archive');
const todoDir = path.join(root, 'todo');
process.env.ARCHIVE_PATH = archiveDir;
process.env.TODO_PATH = todoDir;
const load = require('./helpers/load-typescript.cjs')();
const list = load(path.resolve('app/api/archive/route.ts'));
const item = load(path.resolve('app/api/archive/[id]/route.ts'));
const folders = load(path.resolve('app/api/archive/folders/route.ts'));

const req = (method, body) => new Request('http://localhost', { method, body: body === undefined ? undefined : JSON.stringify(body) });
const ctx = (id) => ({ params: Promise.resolve({ id }) });
const create = async (body) => (await list.POST(req('POST', body))).json();
const all = async () => (await list.GET()).json();
const put = (id, body) => item.PUT(req('PUT', body), ctx(id));
const get = (id) => item.GET(req('GET'), ctx(id));
const exists = (...parts) => fs.existsSync(path.join(archiveDir, ...parts));

test.after(() => { assert.equal(path.dirname(root), path.resolve(os.tmpdir())); fs.rmSync(root, { recursive: true }); delete process.env.ARCHIVE_PATH; delete process.env.TODO_PATH; });
test.beforeEach(() => { fs.rmSync(root, { recursive: true, force: true }); fs.mkdirSync(archiveDir, { recursive: true }); fs.mkdirSync(todoDir, { recursive: true }); });

test('a flat archive reads as before, every document at the top level', async () => {
  fs.writeFileSync(path.join(archiveDir, 'old-note.md'), '---\ntitle: "Old note"\ncreatedAt: "2026-01-01T00:00:00.000Z"\n---\nbody');
  const { archives, folders: names } = await all();
  assert.deepEqual(names, []);
  assert.deepEqual(archives.map((a) => [a.id, a.title, a.folder, a.content]), [['old-note', 'Old note', '', 'body']]);
});

test('folders can be created empty, and documents created inside them', async () => {
  assert.equal((await folders.POST(req('POST', { name: '  字节面试 ' }))).status, 200);
  assert.ok(fs.statSync(path.join(archiveDir, '字节面试')).isDirectory());
  assert.equal((await folders.POST(req('POST', { name: '字节面试' }))).status, 409);

  const made = await create({ title: '字节 JD', content: 'text', folder: '字节面试' });
  assert.deepEqual([made.archive.id, made.archive.folder], ['字节-jd', '字节面试']);
  assert.ok(exists('字节面试', '字节-jd.md'));
  assert.equal((await list.POST(req('POST', { title: 'x', folder: 'no-such-folder' }))).status, 404);
  assert.deepEqual((await all()).folders, ['字节面试']);
});

test('moving a document changes its folder and nothing else', async () => {
  await folders.POST(req('POST', { name: 'Interviews' }));
  const { archive } = await create({ title: '字节 JD', content: 'the text' });
  fs.writeFileSync(path.join(todoDir, '2026-12-04.md'), '# x\n\n- [ ] Read it <!-- note:字节-jd -->\n');

  const moved = await (await put(archive.id, { folder: 'Interviews' })).json();
  assert.deepEqual([moved.archive.id, moved.archive.folder, moved.archive.title, moved.archive.content, moved.archive.createdAt],
    ['字节-jd', 'Interviews', '字节 JD', 'the text', archive.createdAt]);
  assert.ok(exists('Interviews', '字节-jd.md'));
  assert.equal(exists('字节-jd.md'), false);

  // The to-do task still finds it under the same id, and its file was not touched.
  assert.equal((await (await get('字节-jd')).json()).archive.content, 'the text');
  assert.match(fs.readFileSync(path.join(todoDir, '2026-12-04.md'), 'utf8'), /note:字节-jd -->/);

  const back = await (await put(archive.id, { folder: '' })).json();
  assert.equal(back.archive.folder, '');
  assert.ok(exists('字节-jd.md'));
  assert.equal((await put(archive.id, { folder: 'Nope' })).status, 404);
});

test('saving content or a title leaves a document in its folder, and a rename still follows into to-do lists', async () => {
  await folders.POST(req('POST', { name: 'Interviews' }));
  await create({ title: '字节 JD', content: 'v1', folder: 'Interviews' });
  fs.writeFileSync(path.join(todoDir, 'backlog.md'), '# x\n\n- [ ] Someday <!-- note:字节-jd -->\n');

  // What the editor sends on every autosave: the unchanged title plus new content.
  const saved = await (await put('字节-jd', { title: '字节 JD', content: 'v2' })).json();
  assert.deepEqual([saved.archive.id, saved.archive.folder, saved.archive.content], ['字节-jd', 'Interviews', 'v2']);

  const renamed = await (await put('字节-jd', { title: '字节 评测岗 JD' })).json();
  assert.deepEqual([renamed.archive.id, renamed.archive.folder, renamed.archive.content], ['字节-评测岗-jd', 'Interviews', 'v2']);
  assert.ok(exists('Interviews', '字节-评测岗-jd.md'));
  assert.equal(exists('Interviews', '字节-jd.md'), false);
  assert.match(fs.readFileSync(path.join(todoDir, 'backlog.md'), 'utf8'), /note:字节-评测岗-jd -->/);
});

test('ids are unique across folders, so a link can never mean two documents', async () => {
  await folders.POST(req('POST', { name: 'A' }));
  await folders.POST(req('POST', { name: 'B' }));
  const first = await create({ title: 'Notes', folder: 'A' });
  const second = await create({ title: 'Notes', folder: 'B' });
  const third = await create({ title: 'Notes' });
  assert.deepEqual([first.archive.id, second.archive.id, third.archive.id], ['notes', 'notes-2', 'notes-3']);
  const renamed = await (await put('notes-3', { title: 'Notes' })).json();
  assert.equal(renamed.archive.id, 'notes-3', 'renaming to a taken name keeps the suffix');
  assert.equal((await create({ title: 'Folders' })).archive.id, 'folders-2', 'the folders route keeps its address');
});

test('renaming a folder keeps its documents and their ids', async () => {
  await folders.POST(req('POST', { name: 'Old' }));
  await folders.POST(req('POST', { name: 'Taken' }));
  await create({ title: 'Doc', content: 'c', folder: 'Old' });
  assert.equal((await folders.PUT(req('PUT', { name: 'Old', newName: 'Taken' }))).status, 409);
  assert.equal((await folders.PUT(req('PUT', { name: 'Missing', newName: 'X' }))).status, 404);
  assert.equal((await folders.PUT(req('PUT', { name: 'Old', newName: 'New' }))).status, 200);
  const { archives, folders: names } = await all();
  assert.deepEqual(names, ['New', 'Taken']);
  assert.deepEqual(archives.map((a) => [a.id, a.folder]), [['doc', 'New']]);
});

test('deleting a folder moves its documents to the top level instead of deleting them', async () => {
  await folders.POST(req('POST', { name: 'Temp' }));
  await create({ title: 'Keep me', content: 'precious', folder: 'Temp' });
  const res = await folders.DELETE(req('DELETE', { name: 'Temp' }));
  assert.deepEqual([(await res.json()).moved, exists('Temp'), exists('keep-me.md')], [{ documents: 1, folders: 0 }, false, true]);
  assert.equal((await (await get('keep-me')).json()).archive.content, 'precious');

  // A folder holding something that is not a document is left alone.
  await folders.POST(req('POST', { name: 'Mixed' }));
  fs.writeFileSync(path.join(archiveDir, 'Mixed', 'picture.png'), 'x');
  assert.equal((await folders.DELETE(req('DELETE', { name: 'Mixed' }))).status, 409);
  assert.ok(exists('Mixed', 'picture.png'));
});

test('folder names cannot reach outside the archive', async () => {
  for (const name of ['..', '../evil', 'a/b', 'a\\b', '.hidden', 'trailing.', 'bad:name', '', '   ']) {
    assert.equal((await folders.POST(req('POST', { name }))).status, 400, JSON.stringify(name));
  }
  await create({ title: 'Doc' });
  // 'a/b' is a well-formed path to a folder that does not exist; the others are malformed.
  for (const folder of ['..', '../evil', 'a/b']) assert.ok([400, 404].includes((await put('doc', { folder })).status), folder);
  assert.equal((await get('../doc')).status, 400);
  assert.deepEqual(fs.readdirSync(root).sort(), ['archive', 'todo']);
  assert.deepEqual(fs.readdirSync(archiveDir), ['doc.md']);
});

test('deleting a document works wherever it is filed', async () => {
  await folders.POST(req('POST', { name: 'F' }));
  await create({ title: 'Gone', folder: 'F' });
  assert.equal((await item.DELETE(req('DELETE'), ctx('gone'))).status, 200);
  assert.equal(exists('F', 'gone.md'), false);
  assert.equal((await item.DELETE(req('DELETE'), ctx('gone'))).status, 404);
});

// ------------------------------------------------------------ nested folders

const mkdir = (name, parent) => folders.POST(req('POST', { name, parent }));

test('folders nest up to five levels, each made inside an existing parent', async () => {
  assert.equal((await mkdir('求职')).status, 200);
  assert.equal((await mkdir('字节', '求职')).status, 200);
  assert.equal((await mkdir('二面', '求职/字节')).status, 200);
  assert.equal((await mkdir('d4', '求职/字节/二面')).status, 200);
  assert.equal((await mkdir('d5', '求职/字节/二面/d4')).status, 200);
  assert.equal((await mkdir('d6', '求职/字节/二面/d4/d5')).status, 400, 'a sixth level is refused');
  assert.equal((await mkdir('x', 'no/such')).status, 404);
  assert.equal((await mkdir('字节', '求职')).status, 409, 'siblings cannot share a name');
  assert.equal((await mkdir('字节')).status, 200, 'the same name is fine under another parent');

  // Parents come before their children; siblings sort by pinyin, so 求职 (qiu) precedes 字节 (zi).
  assert.deepEqual((await all()).folders, ['求职', '求职/字节', '求职/字节/二面', '求职/字节/二面/d4', '求职/字节/二面/d4/d5', '字节']);
  assert.ok(exists('求职', '字节', '二面', 'd4', 'd5'));

  const deep = await create({ title: 'Deep note', content: 'x', folder: '求职/字节/二面/d4/d5' });
  assert.deepEqual([deep.archive.id, deep.archive.folder], ['deep-note', '求职/字节/二面/d4/d5']);
  assert.ok(exists('求职', '字节', '二面', 'd4', 'd5', 'deep-note.md'));
});

test('a document moves between levels and keeps its id and its to-do links', async () => {
  await mkdir('求职');
  await mkdir('字节', '求职');
  const { archive } = await create({ title: '字节 JD', content: 'jd text' });
  fs.writeFileSync(path.join(todoDir, '2026-12-04.md'), '# x\n\n- [ ] Read <!-- note:字节-jd -->\n');
  const before = fs.readFileSync(path.join(todoDir, '2026-12-04.md'), 'utf8');

  for (const folder of ['求职/字节', '求职', '', '求职/字节']) {
    const moved = await (await put(archive.id, { folder })).json();
    assert.deepEqual([moved.archive.id, moved.archive.folder, moved.archive.content], ['字节-jd', folder, 'jd text']);
  }
  assert.ok(exists('求职', '字节', '字节-jd.md'));
  assert.equal(fs.readFileSync(path.join(todoDir, '2026-12-04.md'), 'utf8'), before);
  assert.equal((await (await get('字节-jd')).json()).archive.folder, '求职/字节');
});

test('renaming a folder in the middle carries everything below it along', async () => {
  await mkdir('求职');
  await mkdir('字节', '求职');
  await mkdir('二面', '求职/字节');
  await create({ title: 'A', folder: '求职/字节' });
  await create({ title: 'B', folder: '求职/字节/二面' });

  const res = await folders.PUT(req('PUT', { name: '求职/字节', newName: 'ByteDance' }));
  assert.equal((await res.json()).folder, '求职/ByteDance');
  const { archives, folders: names } = await all();
  assert.deepEqual(names, ['求职', '求职/ByteDance', '求职/ByteDance/二面']);
  assert.deepEqual(Object.fromEntries(archives.map((a) => [a.id, a.folder])), { a: '求职/ByteDance', b: '求职/ByteDance/二面' });
  assert.equal((await folders.PUT(req('PUT', { name: '求职/ByteDance', newName: 'x/y' }))).status, 400, 'a rename cannot move the folder');
});

test('removing a folder in the middle moves its documents and subfolders up one level', async () => {
  await mkdir('求职');
  await mkdir('字节', '求职');
  await mkdir('二面', '求职/字节');
  await create({ title: 'In 字节', content: 'keep', folder: '求职/字节' });
  await create({ title: 'In 二面', folder: '求职/字节/二面' });

  const res = await (await folders.DELETE(req('DELETE', { name: '求职/字节' }))).json();
  assert.deepEqual(res.moved, { documents: 1, folders: 1 });
  const { archives, folders: names } = await all();
  assert.deepEqual(names, ['求职', '求职/二面']);
  assert.deepEqual(Object.fromEntries(archives.map((a) => [a.id, a.folder])), { 'in-字节': '求职', 'in-二面': '求职/二面' });
  assert.equal((await (await get('in-字节')).json()).archive.content, 'keep');
});

test('removing a folder is refused, with nothing moved, when the level above has a same-named folder', async () => {
  await mkdir('A');
  await mkdir('Shared', 'A');
  await mkdir('B', 'A');
  await mkdir('Shared', 'A/B');
  await create({ title: 'Doc', folder: 'A/B' });
  assert.equal((await folders.DELETE(req('DELETE', { name: 'A/B' }))).status, 409);
  assert.ok(exists('A', 'B', 'doc.md'));
  assert.ok(exists('A', 'B', 'Shared'));

  // A child named like the folder itself is fine: it takes the folder's place.
  await mkdir('Same', 'A');
  await mkdir('Same', 'A/Same');
  await create({ title: 'Inner', folder: 'A/Same/Same' });
  assert.equal((await folders.DELETE(req('DELETE', { name: 'A/Same' }))).status, 200);
  assert.equal((await (await get('inner')).json()).archive.folder, 'A/Same');
});

test('folder paths cannot escape the archive at any level', async () => {
  await mkdir('A');
  await create({ title: 'Doc' });
  for (const parent of ['../x', 'A/..', 'A/../A', '/A', 'A//B', 'A\\B', 'C:']) {
    assert.ok([400, 404].includes((await mkdir('x', parent)).status), JSON.stringify(parent));
  }
  for (const folder of ['A/..', '../A', 'A/./x', 'A/']) assert.equal((await put('doc', { folder })).status, 400, folder);
  for (const name of ['A/..', '..', 'A/../..']) assert.ok([400, 404].includes((await folders.DELETE(req('DELETE', { name }))).status), name);
  assert.deepEqual(fs.readdirSync(root).sort(), ['archive', 'todo']);
  assert.deepEqual(fs.readdirSync(archiveDir).sort(), ['A', 'doc.md']);
});
