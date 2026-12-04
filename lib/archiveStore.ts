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
 * Archive documents on disk, with one level of folders.
 *
 *     data/archive/
 *       some-note.md            a document in no folder
 *       字节面试/
 *         字节-jd.md            a document in the folder 字节面试
 *
 * A document's id is its filename without `.md`, and it is unique across the
 * whole archive, not just within its folder. That is deliberate: to-do tasks
 * point at documents by id, so a document can move between folders without
 * any of those links changing. Only renaming a document changes its id.
 */

const ARCHIVE_DIR = resolveServerPaths().archive;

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

/** A folder is a single directory name: no nesting, nothing Windows refuses. */
export function cleanFolderName(name: unknown): string {
  if (typeof name !== 'string') throw new ArchiveError('Folder name is required', 400);
  const clean = name.trim().replace(/\s+/g, ' ');
  if (!clean) return '';
  if (clean.length > 80 || /[\\/:*?"<>|\x00-\x1f]/.test(clean) || /^\.|[. ]$/.test(clean)) {
    throw new ArchiveError('Folder names cannot contain \\ / : * ? " < > | or start or end with a dot', 400);
  }
  return clean;
}

function ensureRoot(): void {
  if (!fs.existsSync(ARCHIVE_DIR)) fs.mkdirSync(ARCHIVE_DIR, { recursive: true });
  // Archives used to be JSON files; convert any that are left, once per process.
  if (!migrated) {
    const result = migrateAllJsonArchives(ARCHIVE_DIR);
    if (result.errors.length) console.error('Migration errors:', result.errors);
    migrated = true;
  }
}

export function listFolders(): string[] {
  ensureRoot();
  return fs.readdirSync(ARCHIVE_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
}

const folderDir = (folder: string) => (folder ? path.join(ARCHIVE_DIR, folder) : ARCHIVE_DIR);

function assertFolderExists(folder: string): void {
  if (folder && !listFolders().includes(folder)) throw new ArchiveError(`Folder not found: ${folder}`, 404);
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
  // The top level wins if the same name was put in two places by hand.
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
  const folder = cleanFolderName(input.folder ?? '');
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

  const folder = change.folder === undefined ? current.folder : cleanFolderName(change.folder);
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

export function createFolder(name: unknown): string {
  ensureRoot();
  const folder = cleanFolderName(name);
  if (!folder) throw new ArchiveError('Folder name is required', 400);
  if (listFolders().some((f) => f.toLowerCase() === folder.toLowerCase())) throw new ArchiveError('A folder with that name already exists', 409);
  fs.mkdirSync(path.join(ARCHIVE_DIR, folder));
  return folder;
}

export function renameFolder(name: unknown, newName: unknown): string {
  const from = cleanFolderName(name);
  const to = cleanFolderName(newName);
  if (!from || !to) throw new ArchiveError('Folder name is required', 400);
  assertFolderExists(from);
  if (from === to) return to;
  // A change of letter case alone is the same directory on Windows.
  if (from.toLowerCase() !== to.toLowerCase() && listFolders().some((f) => f.toLowerCase() === to.toLowerCase())) {
    throw new ArchiveError('A folder with that name already exists', 409);
  }
  fs.renameSync(path.join(ARCHIVE_DIR, from), path.join(ARCHIVE_DIR, to));
  return to;
}

/**
 * Remove a folder without deleting anything in it: its documents go back to
 * the top level. Returns how many were moved.
 */
export function deleteFolder(name: unknown): number {
  const folder = cleanFolderName(name);
  if (!folder) throw new ArchiveError('Folder name is required', 400);
  assertFolderExists(folder);
  const dir = path.join(ARCHIVE_DIR, folder);
  const files = fs.readdirSync(dir);
  const other = files.filter((file) => !file.endsWith('.md'));
  if (other.length) throw new ArchiveError(`The folder holds files that are not documents (${other.slice(0, 3).join(', ')}), so it was left alone`, 409);
  const clash = files.filter((file) => fs.existsSync(path.join(ARCHIVE_DIR, file)));
  if (clash.length) throw new ArchiveError(`A document named ${clash[0]} already exists at the top level`, 409);

  for (const file of files) fs.renameSync(path.join(dir, file), path.join(ARCHIVE_DIR, file));
  fs.rmdirSync(dir);
  return files.length;
}
