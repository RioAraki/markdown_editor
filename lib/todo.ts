/**
 * The to-do model: a tree of tasks per day, plus one long-term list.
 *
 * Pure functions over plain data, no filesystem and no React, so the same
 * rules run in the browser (every click) and on the server (carry-over).
 *
 * A day is stored as Markdown that reads fine without the editor:
 *
 *     # 2026-11-26 周四
 *     <!-- carried-from: 2026-11-25 -->
 *
 *     - [ ] Prepare the second round !high
 *       - [x] Review market making
 *       - [>] Rehearse the resume walk-through <!-- since:2026-11-24 -->
 *
 * `[>]` is a task that was not finished that day and moved on to a later one.
 * Everything a line needs beyond its text sits in the trailing comment,
 * including `note:<archive id>` for each long document attached to the task.
 */

export type Priority = 'high' | 'mid' | 'low';
export type Mark = 'open' | 'done' | 'forwarded';
export type Path = number[];

export interface Task {
  text: string;
  /** For a task with children this is derived from them; see `statusOf`. */
  mark: Mark;
  priority: Priority;
  children: Task[];
  /** Long-term list only: lets a day's copy point back at this task. */
  id?: string;
  /** Day only: id of the long-term task this was taken from. */
  from?: string;
  /** Day only: the first day this task was planned for, once it has carried over. */
  since?: string;
  /** Long-term list only: a copy is on a day's list and not finished yet. */
  active?: boolean;
  /** Ids of archive documents attached to this task, e.g. a job description. */
  notes?: string[];
}

export interface TodoDoc {
  /** The day whose unfinished tasks were already brought in, or 'none'. */
  carriedFrom?: string;
  tasks: Task[];
  /** Lines that are not tasks, kept so hand-written notes survive a save. */
  notes: string[];
}

export const MAX_DEPTH = 4;

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
const MARK_CHAR: Record<Mark, string> = { open: ' ', done: 'x', forwarded: '>' };
const LINE = /^(\s*)[-*]\s+\[([ xX>])\]\s?(.*)$/;
const META = /\s*<!--(.*?)-->\s*$/;
const PRIORITY = /(?:^|\s)!(high|mid|low)\s*$/i;

// An archive id is a filename. It goes into the comment as it is unless it
// holds something that would break the comment apart.
const encodeNoteId = (id: string) => (/[\s<>%]|--/.test(id) ? encodeURIComponent(id).replace(/-/g, '%2D') : id);
const decodeNoteId = (raw: string) => { try { return decodeURIComponent(raw); } catch { return raw; } };

export const newTask = (text = '', priority: Priority = 'mid'): Task => ({ text, mark: 'open', priority, children: [] });

// ---------------------------------------------------------------- Markdown

export function parseTodo(markdown: string): TodoDoc {
  const doc: TodoDoc = { tasks: [], notes: [] };
  // stack[d] is the list that a task at depth d is appended to.
  let stack: Task[][] = [doc.tasks];

  for (const line of markdown.split(/\r?\n/)) {
    const carried = line.match(/^<!--\s*carried-from:\s*(\S+)\s*-->$/);
    if (carried) { doc.carriedFrom = carried[1]; continue; }

    const match = line.match(LINE);
    if (!match) {
      if (line.trim() && !/^#\s/.test(line)) doc.notes.push(line);
      continue;
    }

    let rest = match[3];
    const task = newTask();
    task.mark = match[2] === '>' ? 'forwarded' : match[2] === ' ' ? 'open' : 'done';

    const meta = rest.match(META);
    if (meta) {
      rest = rest.slice(0, meta.index);
      for (const word of meta[1].trim().split(/\s+/)) {
        const [key, value] = word.split(':');
        if (key === 'active') task.active = true;
        else if (key === 'note' && value) task.notes = [...(task.notes ?? []), decodeNoteId(word.slice(5))];
        else if (value && (key === 'id' || key === 'from' || key === 'since')) task[key] = value;
      }
    }
    const priority = rest.match(PRIORITY);
    if (priority) {
      task.priority = priority[1].toLowerCase() as Priority;
      rest = rest.slice(0, priority.index);
    }
    task.text = rest.trim();

    // Two spaces per level, but never deeper than one below the line above.
    const indent = match[1].replace(/\t/g, '  ').length;
    const depth = Math.min(Math.floor(indent / 2), stack.length - 1, MAX_DEPTH - 1);
    stack = stack.slice(0, depth + 1);
    stack[depth].push(task);
    stack.push(task.children);
  }

  doc.tasks = normalize(doc.tasks);
  return doc;
}

export function serializeTodo(doc: TodoDoc, heading: string): string {
  const lines: string[] = [`# ${heading}`];
  if (doc.carriedFrom) lines.push(`<!-- carried-from: ${doc.carriedFrom} -->`);
  lines.push('');

  const write = (task: Task, depth: number) => {
    // A row left blank in the editor is not a task.
    if (!task.text.trim() && !task.children.length) return;
    const meta = [
      task.id && `id:${task.id}`,
      task.from && `from:${task.from}`,
      task.since && `since:${task.since}`,
      task.active && 'active',
      ...(task.notes ?? []).map((id) => `note:${encodeNoteId(id)}`),
    ].filter(Boolean);
    const text = task.text.replace(/<!--|-->/g, '').replace(/\s+/g, ' ').trim();
    lines.push(
      `${'  '.repeat(depth)}- [${MARK_CHAR[statusOf(task)]}] ${text}` +
        (task.priority === 'mid' ? '' : ` !${task.priority}`) +
        (meta.length ? ` <!-- ${meta.join(' ')} -->` : ''),
    );
    task.children.forEach((child) => write(child, depth + 1));
  };
  doc.tasks.forEach((task) => write(task, 0));

  if (doc.notes.length) lines.push('', ...doc.notes);
  return lines.join('\n') + '\n';
}

export function dayHeading(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return `${date} 周${WEEKDAYS[new Date(y, m - 1, d).getDay()]}`;
}

/** Whole days from `from` to `to`; both are YYYY-MM-DD. */
export function daysBetween(from: string, to: string): number {
  const at = (date: string) => { const [y, m, d] = date.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((at(to) - at(from)) / 86400000);
}

// ------------------------------------------------------------------ Status

/**
 * A task with children has no state of its own. It is done when all of them
 * are, forwarded when nothing under it is still open but something moved on,
 * and open otherwise.
 */
export function statusOf(task: Task): Mark {
  if (!task.children.length) return task.mark;
  const below = task.children.map(statusOf);
  if (below.every((s) => s === 'done')) return 'done';
  return below.includes('open') ? 'open' : 'forwarded';
}

export function normalize(tasks: Task[]): Task[] {
  return tasks.map((task) => {
    const children = normalize(task.children);
    return { ...task, children, mark: statusOf({ ...task, children }) };
  });
}

export interface Progress { done: number; open: number; forwarded: number }

/** Counts the tasks that can actually be ticked: the leaves. */
export function progress(tasks: Task[]): Progress {
  const total: Progress = { done: 0, open: 0, forwarded: 0 };
  const walk = (task: Task) => {
    if (task.children.length) task.children.forEach(walk);
    else if (task.text.trim()) total[task.mark] += 1;
  };
  tasks.forEach(walk);
  return total;
}

export function heightOf(task: Task): number {
  return 1 + Math.max(0, ...task.children.map(heightOf));
}

// ------------------------------------------------------------------- Edits

export function taskAt(tasks: Task[], path: Path): Task | undefined {
  let list = tasks;
  let found: Task | undefined;
  for (const index of path) {
    found = list[index];
    if (!found) return undefined;
    list = found.children;
  }
  return found;
}

/** Replace the sibling list that holds `path` and return the new root. */
function editSiblings(tasks: Task[], parent: Path, edit: (siblings: Task[]) => Task[]): Task[] {
  if (!parent.length) return edit(tasks);
  const [head, ...rest] = parent;
  return tasks.map((task, index) =>
    index === head ? { ...task, children: editSiblings(task.children, rest, edit) } : task,
  );
}

export function updateTask(tasks: Task[], path: Path, change: (task: Task) => Task): Task[] {
  const index = path[path.length - 1];
  return normalize(editSiblings(tasks, path.slice(0, -1), (list) => list.map((t, i) => (i === index ? change(t) : t))));
}

/**
 * Tick or untick. On a task with children this ticks everything below it, and
 * finishing the last child is what completes a parent (through `statusOf`).
 */
export function toggle(tasks: Task[], path: Path): Task[] {
  const target = taskAt(tasks, path);
  if (!target) return tasks;
  const mark: Mark = statusOf(target) === 'done' ? 'open' : 'done';
  const setAll = (task: Task): Task => ({ ...task, mark, children: task.children.map(setAll) });
  return updateTask(tasks, path, setAll);
}

export function insertAfter(tasks: Task[], path: Path, task: Task): Task[] {
  const index = path[path.length - 1];
  return normalize(editSiblings(tasks, path.slice(0, -1), (list) => [...list.slice(0, index + 1), task, ...list.slice(index + 1)]));
}

export function addChild(tasks: Task[], path: Path, task: Task): Task[] {
  if (path.length >= MAX_DEPTH) return tasks;
  return updateTask(tasks, path, (parent) => ({ ...parent, children: [...parent.children, task] }));
}

export function removeTask(tasks: Task[], path: Path): Task[] {
  const index = path[path.length - 1];
  return normalize(editSiblings(tasks, path.slice(0, -1), (list) => list.filter((_, i) => i !== index)));
}

/** Tab: become the last child of the task above, if the depth limit allows. */
export function indent(tasks: Task[], path: Path): { tasks: Task[]; path: Path } {
  const index = path[path.length - 1];
  const task = taskAt(tasks, path);
  const above = taskAt(tasks, [...path.slice(0, -1), index - 1]);
  if (!task || !above || index === 0 || path.length + heightOf(task) > MAX_DEPTH) return { tasks, path };
  const next = editSiblings(tasks, path.slice(0, -1), (list) =>
    list.flatMap((t, i) => (i === index ? [] : i === index - 1 ? [{ ...t, children: [...t.children, task] }] : [t])),
  );
  return { tasks: normalize(next), path: [...path.slice(0, -1), index - 1, above.children.length] };
}

/** Shift+Tab: become the next sibling of the parent. */
export function outdent(tasks: Task[], path: Path): { tasks: Task[]; path: Path } {
  const task = taskAt(tasks, path);
  if (!task || path.length < 2) return { tasks, path };
  const parentPath = path.slice(0, -1);
  return { tasks: insertAfter(removeTask(tasks, path), parentPath, task), path: [...parentPath.slice(0, -1), parentPath[parentPath.length - 1] + 1] };
}

/** Drag: put the task at `from` just before the task at `before`. */
export function moveBefore(tasks: Task[], from: Path, before: Path): Task[] {
  const task = taskAt(tasks, from);
  const intoItself = before.length >= from.length && from.every((v, i) => before[i] === v);
  if (!task || intoItself || before.length - 1 + heightOf(task) > MAX_DEPTH) return tasks;

  // Removing `from` shifts the target left when both sit in the same list.
  const target = [...before];
  const depth = from.length - 1;
  if (target.length > depth && from.slice(0, depth).every((v, i) => target[i] === v) && target[depth] > from[depth]) target[depth] -= 1;

  const index = target[target.length - 1];
  return normalize(editSiblings(removeTask(tasks, from), target.slice(0, -1), (list) => [...list.slice(0, index), task, ...list.slice(index)]));
}

// -------------------------------------------------------------- Carry-over

/**
 * What an unfinished day hands to the next one.
 *
 * `carried` is a copy of every task that still has something open, holding
 * only the open parts: finished subtasks stay where they were done. `source`
 * is the old day with those parts marked as forwarded, so it still shows what
 * was planned without counting it as either done or dropped.
 */
export function carryOver(tasks: Task[], date: string): { carried: Task[]; source: Task[] } {
  const copy = (task: Task): Task => ({
    ...task,
    mark: 'open',
    since: task.since ?? date,
    children: task.children.filter((c) => statusOf(c) === 'open').map(copy),
  });
  const forward = (task: Task): Task =>
    task.children.length
      ? { ...task, children: task.children.map(forward) }
      : { ...task, mark: task.mark === 'open' ? 'forwarded' : task.mark };

  const open = tasks.filter((t) => statusOf(t) === 'open' && (t.text.trim() || t.children.length));
  return { carried: normalize(open.map(copy)), source: normalize(tasks.map(forward)) };
}

// ----------------------------------------------------------- Long-term list

function allIds(tasks: Task[], into = new Set<string>()): Set<string> {
  for (const task of tasks) { if (task.id) into.add(task.id); allIds(task.children, into); }
  return into;
}

function freshId(taken: Set<string>): string {
  for (;;) {
    const id = Math.random().toString(36).slice(2, 6).padEnd(4, '0');
    if (!taken.has(id)) { taken.add(id); return id; }
  }
}

/**
 * Put a long-term task on a day's list without taking it off the long-term
 * one. The day gets a linked copy of the task and whatever under it is not
 * finished; the original is flagged as in progress.
 */
export function pullFromBacklog(backlog: Task[], path: Path, day: Task[]): { backlog: Task[]; day: Task[] } {
  const taken = allIds(backlog);
  let copy: Task | undefined;
  const link = (task: Task, top: boolean): Task => {
    const id = task.id ?? freshId(taken);
    const children = task.children.map((c) => (statusOf(c) === 'done' ? c : link(c, false)));
    return { ...task, id, children, active: top ? true : task.active };
  };
  const toDay = (task: Task): Task => ({
    text: task.text, priority: task.priority, mark: 'open', from: task.id, notes: task.notes,
    children: task.children.filter((c) => statusOf(c) !== 'done').map(toDay),
  });

  const next = updateTask(backlog, path, (task) => {
    const linked = link(task, true);
    copy = toDay(linked);
    return linked;
  });
  return copy ? { backlog: next, day: normalize([...day, copy]) } : { backlog, day };
}

/**
 * Carry ticks made on a day over to the long-term tasks they came from.
 * Forwarded copies are skipped: the live copy is on a later day.
 */
export function syncBacklog(day: Task[], backlog: Task[]): Task[] {
  const done = new Map<string, boolean>();
  const collect = (task: Task) => {
    const status = statusOf(task);
    if (task.from && status !== 'forwarded') done.set(task.from, status === 'done');
    task.children.forEach(collect);
  };
  day.forEach(collect);
  if (!done.size) return backlog;

  const apply = (task: Task): Task => {
    const children = task.children.map(apply);
    if (!task.id || !done.has(task.id)) return { ...task, children };
    const finished = done.get(task.id)!;
    const mark: Mark = children.length ? task.mark : finished ? 'done' : 'open';
    return { ...task, children, mark, active: task.active === undefined ? undefined : !finished };
  };
  return normalize(backlog.map(apply)).map(function settle(task): Task {
    // A parent finished through its children is no longer in progress.
    const children = task.children.map(settle);
    return task.active && statusOf({ ...task, children }) === 'done' ? { ...task, children, active: false } : { ...task, children };
  });
}

/** The other direction: a long-term task ticked on its own list ticks its copy on the day. */
export function syncDayFromBacklog(day: Task[], backlog: Task[]): Task[] {
  const done = new Map<string, boolean>();
  const collect = (task: Task) => { if (task.id) done.set(task.id, statusOf(task) === 'done'); task.children.forEach(collect); };
  backlog.forEach(collect);

  const apply = (task: Task): Task => {
    const children = task.children.map(apply);
    if (children.length || !task.from || !done.has(task.from) || task.mark === 'forwarded') return { ...task, children };
    return { ...task, mark: done.get(task.from) ? 'done' : 'open' };
  };
  return normalize(day.map(apply));
}

/** A day's copy was deleted: the long-term task is no longer in progress. */
export function unlinkBacklog(backlog: Task[], removed: Task): Task[] {
  const ids = new Set<string>();
  const collect = (task: Task) => { if (task.from) ids.add(task.from); task.children.forEach(collect); };
  collect(removed);
  if (!ids.size) return backlog;
  const clear = (task: Task): Task => ({ ...task, active: task.id && ids.has(task.id) ? false : task.active, children: task.children.map(clear) });
  return backlog.map(clear);
}

// ---------------------------------------------------------------- Documents

export function attachNote(tasks: Task[], path: Path, id: string): Task[] {
  return updateTask(tasks, path, (task) => ((task.notes ?? []).includes(id) ? task : { ...task, notes: [...(task.notes ?? []), id] }));
}

export function detachNote(tasks: Task[], path: Path, id: string): Task[] {
  return updateTask(tasks, path, (task) => {
    const notes = (task.notes ?? []).filter((n) => n !== id);
    return { ...task, notes: notes.length ? notes : undefined };
  });
}

/** An archive document was renamed, which changes its id everywhere it is attached. */
export function renameNote(tasks: Task[], from: string, to: string): Task[] {
  let changed = false;
  const walk = (task: Task): Task => {
    const children = task.children.map(walk);
    if (!task.notes?.includes(from)) return children === task.children ? task : { ...task, children };
    changed = true;
    return { ...task, children, notes: [...new Set(task.notes.map((n) => (n === from ? to : n)))] };
  };
  const next = tasks.map(walk);
  return changed ? next : tasks;
}
