const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'todo-'));
process.env.TODO_PATH = root;
const load = require('./helpers/load-typescript.cjs')();
const route = load(path.resolve('app/api/todo/[date]/route.ts'));
const list = load(path.resolve('app/api/todo/route.ts'));
const { getTodayDate } = load(path.resolve('lib/dateUtils.ts'));

const today = getTodayDate();
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const file = (date) => path.join(root, `${date}.md`);
const get = async (date) => (await route.GET(new Request('http://localhost'), { params: Promise.resolve({ date }) })).json();
const put = async (date, doc) => route.PUT(new Request('http://localhost', { method: 'PUT', body: JSON.stringify(doc) }), { params: Promise.resolve({ date }) });
const names = (tasks) => tasks.map((t) => t.text);

test.after(() => { assert.equal(path.dirname(root), path.resolve(os.tmpdir())); fs.rmSync(root, { recursive: true }); delete process.env.TODO_PATH; });
test.beforeEach(() => { for (const f of fs.readdirSync(root)) fs.rmSync(path.join(root, f)); });

test('opening today brings in what the last day left, even after days away', async () => {
  fs.writeFileSync(file(daysAgo(4)), '# x\n\n- [ ] Report\n  - [x] Outline\n  - [ ] Draft !high\n- [x] Call\n');
  const doc = await get(today);

  assert.deepEqual(names(doc.tasks), ['Report']);
  assert.deepEqual(names(doc.tasks[0].children), ['Draft']);
  assert.equal(doc.tasks[0].children[0].priority, 'high');
  assert.equal(doc.tasks[0].since, daysAgo(4));
  assert.equal(doc.carriedFrom, daysAgo(4));
  assert.match(fs.readFileSync(file(daysAgo(4)), 'utf8'), /- \[>\] Report\n {2}- \[x\] Outline\n {2}- \[>\] Draft !high/);
  assert.ok(fs.existsSync(file(today)));

  const again = await get(today);
  assert.deepEqual(names(again.tasks), ['Report'], 'opening twice does not carry twice');
});

test('a list written ahead of time still receives the days before it', async () => {
  fs.writeFileSync(file(daysAgo(3)), '# x\n\n- [ ] Old thing\n');
  fs.writeFileSync(file(daysAgo(1)), '# x\n\n- [ ] Planned ahead\n');
  const doc = await get(today);
  assert.deepEqual(names(doc.tasks), ['Old thing', 'Planned ahead']);
  assert.equal(doc.tasks[0].since, daysAgo(3));
  assert.match(fs.readFileSync(file(daysAgo(1)), 'utf8'), /- \[>\] Old thing[^\n]*\n- \[>\] Planned ahead/);
});

test('looking at a past or future day carries nothing, and a blank day leaves no file', async () => {
  fs.writeFileSync(file(daysAgo(5)), '# x\n\n- [ ] Left open\n');
  assert.deepEqual((await get(daysAgo(2))).tasks, []);
  assert.deepEqual((await get(daysAgo(-1))).tasks, []);
  assert.match(fs.readFileSync(file(daysAgo(5)), 'utf8'), /- \[ \] Left open/);

  await put(daysAgo(2), { tasks: [{ text: ' ', mark: 'open', priority: 'mid', children: [] }], notes: [] });
  assert.equal(fs.existsSync(file(daysAgo(2))), false);
});

test('a finished day hands nothing on and today gets no file for it', async () => {
  fs.writeFileSync(file(daysAgo(1)), '# x\n\n- [x] Done\n');
  const doc = await get(today);
  assert.deepEqual(doc.tasks, []);
  assert.equal(fs.existsSync(file(today)), false);
});

test('saving stores Markdown, derives parent ticks, and the list reports counts', async () => {
  const res = await put(today, { tasks: [{ text: 'Parent', mark: 'open', priority: 'low', children: [
    { text: 'a', mark: 'done', priority: 'mid', children: [] }, { text: 'b', mark: 'done', priority: 'mid', children: [] }] }], notes: [] });
  assert.equal(res.status, 200);
  assert.match(fs.readFileSync(file(today), 'utf8'), /^# \d{4}-\d{2}-\d{2} 周.\n\n- \[x\] Parent !low\n {2}- \[x\] a\n {2}- \[x\] b\n$/);

  await put('backlog', { tasks: [{ text: 'Someday', mark: 'open', priority: 'mid', children: [], id: 'ab12', active: true }], notes: [] });
  assert.match(fs.readFileSync(path.join(root, 'backlog.md'), 'utf8'), /- \[ \] Someday <!-- id:ab12 active -->/);
  assert.equal((await get('backlog')).tasks[0].id, 'ab12');

  const { days } = await (await list.GET()).json();
  assert.deepEqual(days, [{ date: today, done: 2, open: 0, forwarded: 0 }], 'the long-term list is not a day');
  assert.equal((await put('../evil', { tasks: [] })).status, 400);
});

test('renaming an archive document keeps the tasks that point at it', async () => {
  const archiveRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'todo-archive-'));
  process.env.ARCHIVE_PATH = archiveRoot;
  const archive = require('./helpers/load-typescript.cjs')();
  process.env.TODO_PATH = root;
  const create = archive(path.resolve('app/api/archive/route.ts'));
  const item = archive(path.resolve('app/api/archive/[id]/route.ts'));
  try {
    const made = await (await create.POST(new Request('http://localhost', { method: 'POST', body: JSON.stringify({ title: '字节 JD', content: 'text' }) }))).json();
    assert.equal(made.archive.id, '字节-jd');
    fs.writeFileSync(file(daysAgo(2)), '# x\n\n- [ ] Prepare <!-- note:字节-jd -->\n');
    fs.writeFileSync(path.join(root, 'backlog.md'), '# x\n\n- [ ] Someday <!-- id:ab12 note:字节-jd -->\n- [ ] Other\n');

    const res = await item.PUT(new Request('http://localhost', { method: 'PUT', body: JSON.stringify({ title: '字节 评测岗 JD' }) }), { params: Promise.resolve({ id: '字节-jd' }) });
    assert.equal((await res.json()).archive.id, '字节-评测岗-jd');
    assert.match(fs.readFileSync(file(daysAgo(2)), 'utf8'), /note:字节-评测岗-jd -->/);
    assert.match(fs.readFileSync(path.join(root, 'backlog.md'), 'utf8'), /id:ab12 note:字节-评测岗-jd -->\n- \[ \] Other/);
  } finally {
    assert.equal(path.dirname(archiveRoot), path.resolve(os.tmpdir()));
    fs.rmSync(archiveRoot, { recursive: true });
    delete process.env.ARCHIVE_PATH;
  }
});
