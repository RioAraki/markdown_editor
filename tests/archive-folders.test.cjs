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
  assert.deepEqual([(await res.json()).moved, exists('Temp'), exists('keep-me.md')], [1, false, true]);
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
  for (const folder of ['..', '../evil', 'a/b']) assert.equal((await put('doc', { folder })).status, 400, folder);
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
