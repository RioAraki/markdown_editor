import { atomicWriteFile } from '@/lib/atomicFile';
import { resolveServerPaths } from '@/lib/serverPaths';
import { guardedPromises as fs } from '@/lib/guardedFs';
import path from 'path';
import { carryOver, dayHeading, parseTodo, progress, renameNote, serializeTodo, type Progress, type TodoDoc } from '@/lib/todo';

const TODO_PATH = resolveServerPaths().todo;
const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.md$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const BACKLOG_FILE = 'backlog.md';

export const isDate = (value: string) => DATE.test(value);

async function read(filename: string): Promise<TodoDoc | null> {
  try {
    return parseTodo(await fs.readFile(path.join(TODO_PATH, filename), 'utf-8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

async function write(filename: string, doc: TodoDoc, heading: string): Promise<void> {
  await fs.mkdir(TODO_PATH, { recursive: true });
  await atomicWriteFile(path.join(TODO_PATH, filename), serializeTodo(doc, heading));
}

async function dayDates(): Promise<string[]> {
  try {
    return (await fs.readdir(TODO_PATH)).map((f) => DAY_FILE.exec(f)?.[1]).filter((d): d is string => !!d).sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

export const readDay = (date: string) => read(`${date}.md`);
export const readBacklog = async (): Promise<TodoDoc> => (await read(BACKLOG_FILE)) ?? { tasks: [], notes: [] };
export const writeBacklog = (doc: TodoDoc) => write(BACKLOG_FILE, doc, '远期序列');

/** Save a day. A day nobody has put anything on gets no file. */
export async function writeDay(date: string, doc: TodoDoc): Promise<void> {
  const blank = !doc.tasks.some((t) => t.text.trim() || t.children.length) && !doc.notes.length;
  if (blank && !(await readDay(date))) return;
  await write(`${date}.md`, doc, dayHeading(date));
}

export async function listDays(): Promise<({ date: string } & Progress)[]> {
  const dates = await dayDates();
  return Promise.all(dates.map(async (date) => ({ date, ...progress((await readDay(date))?.tasks ?? []) })));
}

/**
 * The day's list, with the unfinished tasks of the last day before it brought
 * in if that has not happened yet.
 *
 * It looks back to the most recent day that has a file, so a week away loses
 * nothing. That day is settled first, which covers a list that was written
 * ahead of time and never opened on its own day.
 */
export async function openDayWithCarryOver(date: string, depth = 0): Promise<TodoDoc> {
  const doc = (await readDay(date)) ?? { tasks: [], notes: [] };
  if (doc.carriedFrom) return doc;

  const previous = (await dayDates()).filter((d) => d < date).pop();
  if (!previous) return { ...doc, carriedFrom: 'none' };

  const from = depth < 60 ? await openDayWithCarryOver(previous, depth + 1) : ((await readDay(previous)) ?? doc);
  const { carried, source } = carryOver(from.tasks, previous);
  const next: TodoDoc = { ...doc, carriedFrom: previous, tasks: [...carried, ...doc.tasks] };
  if (!carried.length) {
    // Nothing moved, so there is nothing worth creating a file for.
    return next;
  }
  await write(`${previous}.md`, { ...from, carriedFrom: from.carriedFrom ?? 'none', tasks: source }, dayHeading(previous));
  await write(`${date}.md`, next, dayHeading(date));
  return next;
}

/**
 * Renaming an archive document changes its filename, which is the id tasks
 * point at. Follow the rename through every list so the links keep working.
 */
export async function renameNoteLinks(from: string, to: string): Promise<void> {
  const files = [...(await dayDates()).map((date) => ({ filename: `${date}.md`, heading: dayHeading(date) })), { filename: BACKLOG_FILE, heading: '远期序列' }];
  for (const { filename, heading } of files) {
    const doc = await read(filename);
    if (!doc) continue;
    const tasks = renameNote(doc.tasks, from, to);
    if (tasks !== doc.tasks) await write(filename, { ...doc, tasks }, heading);
  }
}
