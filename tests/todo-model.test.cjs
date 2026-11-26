const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./helpers/load-typescript.cjs')();
const todo = load(path.resolve('lib/todo.ts'));
const { parseTodo, serializeTodo, statusOf, toggle, progress, carryOver, pullFromBacklog, syncBacklog, unlinkBacklog } = todo;

const DAY = `# 2026-11-26 周四

- [ ] Prepare round two !high
  - [x] Review market making
  - [ ] Walk through the resume !high
    - [ ] news-service follow-ups
    - [x] research-agent evaluation
  - [ ] Three questions to ask !low
- [ ] Two problems
- [x] Reply to the recruiter !high
`;
const texts = (tasks) => tasks.map((t) => (t.children.length ? [t.text, texts(t.children)] : t.text));

test('a day survives a round trip through Markdown unchanged', () => {
  const doc = parseTodo(DAY);
  assert.equal(serializeTodo(doc, '2026-11-26 周四'), DAY);
  assert.equal(doc.tasks[0].priority, 'high');
  assert.equal(doc.tasks[1].priority, 'mid');
  assert.equal(doc.tasks[0].children[2].priority, 'low');
});

test('nesting stops at four levels and never skips one', () => {
  const doc = parseTodo('- [ ] a\n      - [ ] jumped\n  - [ ] b\n    - [ ] c\n      - [ ] d\n        - [ ] e\n');
  assert.deepEqual(texts(doc.tasks), [['a', ['jumped', ['b', [['c', ['d', 'e']]]]]]]);
  let tasks = parseTodo('- [ ] a\n  - [ ] b\n    - [ ] c\n      - [ ] d\n- [ ] x\n').tasks;
  assert.equal(todo.addChild(tasks, [0, 0, 0, 0], todo.newTask('too deep')), tasks);
  assert.equal(todo.indent(tasks, [1]).tasks[0].children.length, 2);
  tasks = parseTodo('- [ ] a\n- [ ] x\n  - [ ] y\n    - [ ] z\n').tasks;
  assert.equal(todo.heightOf(todo.indent(tasks, [1]).tasks[0]), 4, 'three levels fit under a top-level task');
  tasks = parseTodo('- [ ] a\n- [ ] x\n  - [ ] y\n    - [ ] z\n      - [ ] w\n').tasks;
  assert.equal(todo.indent(tasks, [1]).tasks, tasks, 'four levels cannot go under another task');
});

test('finishing the last subtask finishes every parent above it', () => {
  let { tasks } = parseTodo(DAY);
  tasks = toggle(tasks, [0, 1, 0]);
  assert.equal(statusOf(tasks[0].children[1]), 'done');
  assert.equal(statusOf(tasks[0]), 'open');
  tasks = toggle(tasks, [0, 2]);
  assert.equal(statusOf(tasks[0]), 'done');
  assert.match(serializeTodo({ tasks, notes: [] }, 'x'), /- \[x\] Prepare round two !high/);
});

test('unticking a subtask reopens its parents, and ticking a parent ticks everything below', () => {
  let { tasks } = parseTodo(DAY);
  tasks = toggle(tasks, [0]);
  assert.deepEqual(progress(tasks), { done: 5, open: 1, forwarded: 0 });
  tasks = toggle(tasks, [0, 1, 1]);
  assert.equal(statusOf(tasks[0]), 'open');
  assert.equal(statusOf(tasks[0].children[1]), 'open');
  assert.equal(statusOf(tasks[0].children[0]), 'done');
  tasks = toggle(toggle(tasks, [0]), [0]);
  assert.equal(progress(tasks).open, 5, 'unticking a finished parent reopens all of it');
});

test('carry-over copies only what is unfinished and leaves a trace behind', () => {
  const { carried, source } = carryOver(parseTodo(DAY).tasks, '2026-11-26');
  assert.deepEqual(texts(carried), [
    ['Prepare round two', [['Walk through the resume', ['news-service follow-ups']], 'Three questions to ask']],
    'Two problems',
  ]);
  assert.ok(carried.every((t) => t.since === '2026-11-26'));
  assert.equal(carried[0].priority, 'high');
  assert.deepEqual(progress(source), { done: 3, open: 0, forwarded: 3 });
  assert.equal(statusOf(source[0]), 'forwarded');
  assert.equal(statusOf(source[2]), 'done');
  assert.match(serializeTodo({ tasks: source, notes: [] }, 'x'), /- \[>\] Two problems/);
});

test('a task carried twice keeps its first day and is not carried again from the old one', () => {
  const first = carryOver(parseTodo(DAY).tasks, '2026-11-26');
  const second = carryOver(first.carried, '2026-11-27');
  assert.ok(second.carried.every((t) => t.since === '2026-11-26'));
  assert.equal(todo.daysBetween(second.carried[0].since, '2026-11-28'), 2);
  assert.deepEqual(carryOver(first.source, '2026-11-26').carried, []);
});

test('metadata, notes and odd input survive', () => {
  const md = '# x\n<!-- carried-from: 2026-11-25 -->\n\n- [ ] Read the book <!-- id:ab12 active -->\n- [>] Old !low <!-- from:ab12 since:2026-11-20 -->\n\nA note I typed by hand.\n';
  const doc = parseTodo(md);
  assert.equal(doc.carriedFrom, '2026-11-25');
  assert.deepEqual([doc.tasks[0].id, doc.tasks[0].active, doc.tasks[1].from, doc.tasks[1].since, doc.tasks[1].mark], ['ab12', true, 'ab12', '2026-11-20', 'forwarded']);
  assert.equal(serializeTodo(doc, 'x'), md);
  assert.equal(serializeTodo({ tasks: [todo.newTask(''), todo.newTask('a --> b')], notes: [] }, 'x'), '# x\n\n- [ ] a  b\n'.replace('a  b', 'a b'));
});

test('a long-term task put on a day stays on the long-term list and finishes with it', () => {
  let backlog = parseTodo('- [ ] Read the book\n  - [x] Chapter 1\n  - [ ] Chapter 2\n  - [ ] Chapter 3\n- [ ] Learn Rust\n').tasks;
  let day = parseTodo('- [ ] Two problems\n').tasks;
  ({ backlog, day } = pullFromBacklog(backlog, [0], day));

  assert.equal(backlog[0].active, true);
  assert.equal(backlog.length, 2);
  assert.deepEqual(texts(day), ['Two problems', ['Read the book', ['Chapter 2', 'Chapter 3']]]);
  assert.equal(day[1].from, backlog[0].id);
  assert.equal(day[1].children[0].from, backlog[0].children[1].id);

  day = toggle(day, [1, 0]);
  backlog = syncBacklog(day, backlog);
  assert.equal(statusOf(backlog[0].children[1]), 'done');
  assert.equal(statusOf(backlog[0]), 'open');
  assert.equal(backlog[0].active, true);

  day = toggle(day, [1, 1]);
  backlog = syncBacklog(day, backlog);
  assert.equal(statusOf(backlog[0]), 'done');
  assert.equal(backlog[0].active, false);

  day = toggle(day, [1, 1]);
  backlog = syncBacklog(day, backlog);
  assert.equal(statusOf(backlog[0]), 'open', 'unticking on the day reopens the long-term task');
});

test('a forwarded copy does not reopen a long-term task, and deleting a copy clears "in progress"', () => {
  let backlog = parseTodo('- [ ] Move the site\n').tasks;
  let day = [];
  ({ backlog, day } = pullFromBacklog(backlog, [0], day));
  const { carried, source } = carryOver(day, '2026-11-26');
  const finished = syncBacklog(toggle(carried, [0]), backlog);
  assert.equal(statusOf(finished[0]), 'done');
  assert.equal(statusOf(syncBacklog(source, finished)[0]), 'done');
  assert.equal(unlinkBacklog(backlog, day[0])[0].active, false);
});

test('dragging reorders and respects the depth limit', () => {
  const { tasks } = parseTodo('- [ ] a\n- [ ] b\n  - [ ] b1\n- [ ] c\n');
  assert.deepEqual(texts(todo.moveBefore(tasks, [2], [0])), ['c', 'a', ['b', ['b1']]]);
  assert.deepEqual(texts(todo.moveBefore(tasks, [0], [1, 0])), [['b', ['a', 'b1']], 'c']);
  assert.deepEqual(texts(todo.moveBefore(tasks, [0], [2])), [['b', ['b1']], 'a', 'c']);
  assert.equal(todo.moveBefore(tasks, [1], [1, 0]), tasks, 'a task cannot move inside itself');
  assert.deepEqual(texts(todo.outdent(tasks, [1, 0]).tasks), ['a', 'b', 'b1', 'c']);
});

test('documents attached to a task are stored on its line and travel with it', () => {
  let tasks = parseTodo('- [ ] Prepare the interview\n  - [ ] Read the JD\n').tasks;
  tasks = todo.attachNote(tasks, [0], '字节-jd');
  tasks = todo.attachNote(tasks, [0], 'questions for alex');
  tasks = todo.attachNote(tasks, [0], '字节-jd');
  assert.deepEqual(tasks[0].notes, ['字节-jd', 'questions for alex']);

  const md = serializeTodo({ tasks, notes: [] }, 'x');
  assert.match(md, /- \[ \] Prepare the interview <!-- note:字节-jd note:questions%20for%20alex -->/);
  assert.deepEqual(parseTodo(md).tasks[0].notes, ['字节-jd', 'questions for alex']);

  assert.deepEqual(carryOver(tasks, '2026-11-26').carried[0].notes, ['字节-jd', 'questions for alex']);
  const pulled = pullFromBacklog(tasks, [0], []);
  assert.deepEqual(pulled.day[0].notes, ['字节-jd', 'questions for alex']);

  const renamed = todo.renameNote(tasks, '字节-jd', '字节-jd-v2');
  assert.deepEqual(renamed[0].notes, ['字节-jd-v2', 'questions for alex']);
  assert.equal(todo.renameNote(tasks, 'absent', 'x'), tasks);
  assert.equal(todo.detachNote(todo.detachNote(tasks, [0], '字节-jd'), [0], 'questions for alex')[0].notes, undefined);
});
