import { resolveServerPaths } from '@/lib/serverPaths';
import { guardedFs as fs } from '@/lib/guardedFs';
import path from 'path';
import {
  parseMarkdownWithFrontmatter,
  serializeMarkdownWithFrontmatter,
  sanitizeFilename,
  migrateAllJsonArchives,
  type ArchiveFrontmatter,
} from '@/lib/archiveUtils';
import { renameNoteLinks } from '@/lib/todoFileSystem';

/**
 * Archive documents on disk, in folders up to five levels deep.
 *
 *     data/archive/
 *       some-note.md                 a document in no folder
 *       求职/
 *         字节/
 *           字节-jd.md               a document in the folder 求职/字节
 *
 * A folder is named by its path from the archive root, segments joined with
 * `/` whatever the operating system: '求职/字节'. '' is the top level.
 *
 * A document's id is its filename without `.md`, and it is unique across the
 * whole archive, not just within its folder. That is deliberate: to-do tasks
 * point at documents by id, so a document can move between folders, and
 * folders can be renamed, without any of those links changing. Only renaming
 * a document changes its id.
 */

const ARCHIVE_DIR = resolveServerPaths().archive;
export const MAX_FOLDER_DEPTH = 5;

/** '' is the top level: a document that sits in no folder. */
export interface ArchiveItem {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  originalDate?: string;
  folder: string;
}

export class ArchiveError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

// `/api/archive/folders` is a route of its own, so no document may take that id.
const RESERVED_IDS = new Set(['folders']);
let migrated = false;

export function assertId(id: string): void {
  if (!id || /[\\/:\x00]/.test(id) || id === '.' || id === '..') throw new ArchiveError('Invalid archive id', 400);
}

/** One segment of a folder path: a single directory name that Windows accepts. */
export function cleanFolderName(name: unknown): string {
  if (typeof name !== 'string') throw new ArchiveError('Folder name is required', 400);
  const clean = name.trim().replace(/\s+/g, ' ');
  if (!clean) return '';
  if (clean.length > 80 || /[\\/:*?"<>|\x00-\x1f]/.test(clean) || /^\.|[. ]$/.test(clean)) {
    throw new ArchiveError('Folder names cannot contain \\ / : * ? " < > | or start or end with a dot', 400);
  }
  return clean;
}

/**
 * A folder path such as '求职/字节', or '' for the top level. Every segment is
 * checked on its own, so '..' or an absolute path can never get through.
 */
export function cleanFolderPath(value: unknown): string {
  if (typeof value !== 'string') throw new ArchiveError('Folder is required', 400);
  if (!value.trim()) return '';
  const segments = value.split('/').map((segment) => {
    const clean = cleanFolderName(segment);
    if (!clean) throw new ArchiveError('A folder path cannot have an empty segment', 400);
    return clean;
  });
  if (segments.length > MAX_FOLDER_DEPTH) throw new ArchiveError(`Folders can be at most ${MAX_FOLDER_DEPTH} levels deep`, 400);
  return segments.join('/');
}

const parentOf = (folder: string) => folder.split('/').slice(0, -1).join('/');
const leafOf = (folder: string) => folder.split('/').pop()!;
const joinFolder = (parent: string, name: string) => (parent ? `${parent}/${name}` : name);
const depthOf = (folder: string) => (folder ? folder.split('/').length : 0);
const folderDir = (folder: string) => (folder ? path.join(ARCHIVE_DIR, ...folder.split('/')) : ARCHIVE_DIR);

function ensureRoot(): void {
  if (!fs.existsSync(ARCHIVE_DIR)) fs.mkdirSync(ARCHIVE_DIR, { recursive: true });
  // Archives used to be JSON files; convert any that are left, once per process.
  if (!migrated) {
    const result = migrateAllJsonArchives(ARCHIVE_DIR);
    if (result.errors.length) console.error('Migration errors:', result.errors);
    migrated = true;
  }
}

function subfolders(folder: string): string[] {
  return fs.readdirSync(folderDir(folder), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name);
}

/** Every folder path, parents before their children, siblings in name order. */
export function listFolders(): string[] {
  ensureRoot();
  const out: string[] = [];
  const walk = (folder: string) => {
    if (depthOf(folder) >= MAX_FOLDER_DEPTH) return;
    for (const name of subfolders(folder).sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'))) {
      const child = joinFolder(folder, name);
      out.push(child);
      walk(child);
    }
  };
  walk('');
  return out;
}

function assertFolderExists(folder: string): void {
  if (folder && !listFolders().includes(folder)) throw new ArchiveError(`Folder not found: ${folder}`, 404);
}

/** Folder names differ only in letter case on Windows, so compare them that way. */
function siblingTaken(parent: string, name: string, except?: string): boolean {
  const lower = name.toLowerCase();
  return subfolders(parent).some((existing) => existing.toLowerCase() === lower && existing !== except);
}

/** Every document as (id, folder), without reading the files. */
function index(): { id: string; folder: string }[] {
  const entries: { id: string; folder: string }[] = [];
  for (const folder of ['', ...listFolders()]) {
    for (const file of fs.readdirSync(folderDir(folder))) {
      if (file.endsWith('.md')) entries.push({ id: file.slice(0, -3), folder });
    }
  }
  return entries;
}

function locate(id: string): { id: string; folder: string; filePath: string } {
  assertId(id);
  // The shallowest copy wins if the same name was put in two places by hand.
  const found = index().find((entry) => entry.id === id);
  if (!found) throw new ArchiveError('Archive not found', 404);
  return { ...found, filePath: path.join(folderDir(found.folder), `${id}.md`) };
}

function read(entry: { id: string; folder: string }): ArchiveItem {
  const parsed = parseMarkdownWithFrontmatter(fs.readFileSync(path.join(folderDir(entry.folder), `${entry.id}.md`), 'utf-8'));
  return {
    id: entry.id,
    title: parsed.frontmatter.title,
    content: parsed.content,
    createdAt: parsed.frontmatter.createdAt,
    ...(parsed.frontmatter.originalDate && { originalDate: parsed.frontmatter.originalDate }),
    folder: entry.folder,
  };
}

/** An id for this title that no document anywhere in the archive has. */
function uniqueId(title: string, keep?: string): string {
  const base = sanitizeFilename(title);
  const taken = new Set(index().map((entry) => entry.id));
  let id = base;
  for (let n = 2; (taken.has(id) && id !== keep) || RESERVED_IDS.has(id); n++) id = `${base}-${n}`;
  return id;
}

export function listArchives(): { archives: ArchiveItem[]; folders: string[] } {
  const seen = new Set<string>();
  const archives = index()
    .filter((entry) => !seen.has(entry.id) && seen.add(entry.id))
    .map(read)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return { archives, folders: listFolders() };
}

export function getArchive(id: string): ArchiveItem {
  return read(locate(id));
}

export function createArchive(input: { title: string; content?: string; originalDate?: string; folder?: unknown }): ArchiveItem {
  ensureRoot();
  const folder = cleanFolderPath(input.folder ?? '');
  assertFolderExists(folder);
  const frontmatter: ArchiveFrontmatter = { title: input.title, createdAt: new Date().toISOString() };
  if (input.originalDate) frontmatter.originalDate = input.originalDate;
  const id = uniqueId(input.title);
  fs.writeFileSync(path.join(folderDir(folder), `${id}.md`), serializeMarkdownWithFrontmatter(frontmatter, input.content || ''), 'utf-8');
  return read({ id, folder });
}

/**
 * Change a document's title, content, folder, or any mix of them. A new title
 * renames the file, and with it the id; to-do lists are updated to follow.
 */
export async function updateArchive(id: string, change: { title?: string; content?: string; folder?: unknown }): Promise<ArchiveItem> {
  const current = locate(id);
  const parsed = parseMarkdownWithFrontmatter(fs.readFileSync(current.filePath, 'utf-8'));

  const folder = change.folder === undefined ? current.folder : cleanFolderPath(change.folder);
  assertFolderExists(folder);
  const renamed = change.title !== undefined && change.title !== parsed.frontmatter.title;
  const nextId = renamed ? uniqueId(change.title!, id) : id;
  const frontmatter: ArchiveFrontmatter = { ...parsed.frontmatter, ...(change.title !== undefined && { title: change.title }) };
  const content = change.content !== undefined ? change.content : parsed.content;

  const nextPath = path.join(folderDir(folder), `${nextId}.md`);
  fs.writeFileSync(nextPath, serializeMarkdownWithFrontmatter(frontmatter, content), 'utf-8');
  if (nextPath !== current.filePath) fs.unlinkSync(current.filePath);
  if (nextId !== id) await renameNoteLinks(id, nextId);

  return read({ id: nextId, folder });
}

export function deleteArchive(id: string): void {
  fs.unlinkSync(locate(id).filePath);
}

/** Make a folder named `name` inside `parent` ('' for the top level). Returns its path. */
export function createFolder(name: unknown, parent: unknown = ''): string {
  ensureRoot();
  const leaf = cleanFolderName(name);
  if (!leaf) throw new ArchiveError('Folder name is required', 400);
  const parentPath = cleanFolderPath(parent);
  assertFolderExists(parentPath);
  if (depthOf(parentPath) + 1 > MAX_FOLDER_DEPTH) throw new ArchiveError(`Folders can be at most ${MAX_FOLDER_DEPTH} levels deep`, 400);
  if (siblingTaken(parentPath, leaf)) throw new ArchiveError('A folder with that name already exists here', 409);
  const folder = joinFolder(parentPath, leaf);
  fs.mkdirSync(folderDir(folder));
  return folder;
}

/**
 * Give a folder a new name, in place. Everything inside, subfolders included,
 * comes along and every document keeps its id. Returns the new path.
 */
export function renameFolder(folderPath: unknown, newName: unknown): string {
  const from = cleanFolderPath(folderPath);
  const leaf = cleanFolderName(newName);
  if (!from || !leaf) throw new ArchiveError('Folder name is required', 400);
  assertFolderExists(from);
  const to = joinFolder(parentOf(from), leaf);
  if (from === to) return to;
  // A change of letter case alone is the same directory on Windows.
  if (siblingTaken(parentOf(from), leaf, leafOf(from))) throw new ArchiveError('A folder with that name already exists here', 409);
  fs.renameSync(folderDir(from), folderDir(to));
  return to;
}

/**
 * Remove a folder without deleting anything in it: its documents and its
 * subfolders move up into the folder that contained it. Returns how many
 * documents and folders were moved.
 */
export function deleteFolder(folderPath: unknown): { documents: number; folders: number } {
  const folder = cleanFolderPath(folderPath);
  if (!folder) throw new ArchiveError('Folder name is required', 400);
  assertFolderExists(folder);
  const parent = parentOf(folder);
  const dir = folderDir(folder);
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  const documents = entries.filter((e) => e.isFile() && e.name.endsWith('.md')).map((e) => e.name);
  const children = entries.filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => e.name);
  const other = entries.filter((e) => !documents.includes(e.name) && !children.includes(e.name)).map((e) => e.name);
  if (other.length) throw new ArchiveError(`The folder holds files that are not documents (${other.slice(0, 3).join(', ')}), so it was left alone`, 409);

  // Check everything before moving anything, so a refusal leaves no half-done move.
  const target = folderDir(parent);
  const clash = documents.find((name) => fs.existsSync(path.join(target, name)));
  if (clash) throw new ArchiveError(`A document named ${clash} already exists in the folder above`, 409);
  const clashFolder = children.find((name) => name.toLowerCase() !== leafOf(folder).toLowerCase() && siblingTaken(parent, name));
  if (clashFolder) throw new ArchiveError(`A folder named ${clashFolder} already exists in the folder above`, 409);
  // A child with the folder's own name would collide with the folder while it still exists: park it first.
  const sameName = children.find((name) => name.toLowerCase() === leafOf(folder).toLowerCase());
  if (sameName && siblingTaken(parent, sameName, leafOf(folder))) throw new ArchiveError(`A folder named ${sameName} already exists in the folder above`, 409);

  for (const name of documents) fs.renameSync(path.join(dir, name), path.join(target, name));
  for (const name of children.filter((n) => n !== sameName)) fs.renameSync(path.join(dir, name), path.join(target, name));
  if (sameName) {
    const parked = path.join(target, `.moving-${Date.now()}`);
    fs.renameSync(path.join(dir, sameName), parked);
    fs.rmdirSync(dir);
    fs.renameSync(parked, path.join(target, sameName));
  } else {
    fs.rmdirSync(dir);
  }
  return { documents: documents.length, folders: children.length };
}
