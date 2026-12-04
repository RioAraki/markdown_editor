'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive, Check, ChevronDown, ChevronRight, Edit2, FileText, Folder, FolderInput, FolderOpen, FolderPlus, Plus, Trash2, X,
} from 'lucide-react';
import { format } from 'date-fns';
import { useArchive, type ArchiveItem } from '@/contexts/ArchiveContext';
import { Button } from './ui/Button';

// Sanitize title to filename (client-side preview, mirrors server logic)
function sanitizeFilename(title: string): string {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9一-鿿぀-ゟ゠-ヿ]+/gi, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    || 'untitled';
}

const COLLAPSED_KEY = 'archive-collapsed-folders';
/** The top level, as a folder path: documents and folders that sit in no folder. */
const TOP_LEVEL = '';
/** Mirrors MAX_FOLDER_DEPTH in lib/archiveStore.ts, which enforces it. */
const MAX_DEPTH = 5;
const INDENT = 16;

const message = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback);
const depthOf = (folder: string) => (folder ? folder.split('/').length : 0);
const leafOf = (folder: string) => folder.split('/').pop() ?? folder;
const parentOf = (folder: string) => folder.split('/').slice(0, -1).join('/');
const within = (folder: string, root: string) => folder === root || folder.startsWith(`${root}/`);

/** A folder picker: the top level, then every folder indented under its parent. */
function FolderOptions({ folders }: { folders: string[] }) {
  return (
    <>
      <option value={TOP_LEVEL}>Top level (no folder)</option>
      {folders.map((f) => (
        <option key={f} value={f} title={f}>{'   '.repeat(depthOf(f) - 1)}{leafOf(f)}</option>
      ))}
    </>
  );
}

export function ArchiveList() {
  const {
    archives,
    folders,
    selectedArchive,
    selectArchive,
    createNewArchive,
    updateTitle,
    deleteArchive,
    moveArchive,
    createFolder,
    renameFolder,
    deleteFolder,
    isLoading,
  } = useArchive();

  // New document dialog. `createIn` is null while it is closed.
  const [createIn, setCreateIn] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');

  // The folder a new subfolder is being named in ('' for the top level), or null.
  const [addingIn, setAddingIn] = useState<string | null>(null);
  const [folderName, setFolderName] = useState('');
  const [renamingFolder, setRenamingFolder] = useState<string | null>(null);
  const [movingId, setMovingId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);

  useEffect(() => {
    try { setCollapsed(JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '[]')); } catch { /* start with everything open */ }
  }, []);

  const saveCollapsed = (next: string[]) => {
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next));
    return next;
  };
  const toggleFolder = (folder: string) =>
    setCollapsed((list) => saveCollapsed(list.includes(folder) ? list.filter((f) => f !== folder) : [...list, folder]));
  const openFolder = (folder: string) =>
    setCollapsed((list) => saveCollapsed(list.filter((f) => !within(folder, f) || f === TOP_LEVEL)));

  /** Folder path -> its direct subfolders, and -> its direct documents. */
  const tree = useMemo(() => {
    const children = new Map<string, string[]>([[TOP_LEVEL, []]]);
    for (const f of folders) {
      children.set(f, children.get(f) ?? []);
      const parent = parentOf(f);
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent)!.push(f);
    }
    const documents = new Map<string, ArchiveItem[]>([...children.keys()].map((f) => [f, []]));
    for (const archive of archives) (documents.get(archive.folder) ?? documents.get(TOP_LEVEL)!).push(archive);
    // How many documents sit anywhere under a folder: what a collapsed folder hides.
    const total = new Map<string, number>();
    const count = (f: string): number => {
      const n = (documents.get(f)?.length ?? 0) + (children.get(f) ?? []).reduce((s, c) => s + count(c), 0);
      total.set(f, n);
      return n;
    };
    count(TOP_LEVEL);
    return { children, documents, total };
  }, [archives, folders]);

  // Preview of generated filename
  const previewFilename = useMemo(() => {
    if (!newTitle.trim()) return '';
    return sanitizeFilename(newTitle) + '.md';
  }, [newTitle]);

  const handleCreate = async () => {
    if (!newTitle.trim() || createIn === null) return;
    try {
      setIsCreating(true);
      await createNewArchive(newTitle, createIn);
      if (createIn) openFolder(createIn);
      setCreateIn(null);
      setNewTitle('');
    } catch (err) {
      alert(message(err, 'Failed to create archive'));
    } finally {
      setIsCreating(false);
    }
  };

  const handleEditSave = async (id: string) => {
    if (!editTitle.trim()) {
      alert('Title cannot be empty');
      return;
    }
    try {
      await updateTitle(id, editTitle);
      setEditingId(null);
      setEditTitle('');
    } catch (err) {
      alert(message(err, 'Failed to update title'));
    }
  };

  const handleDelete = async (id: string, title: string) => {
    if (!confirm(`Delete archive "${title}"?`)) return;
    try {
      await deleteArchive(id);
    } catch (err) {
      alert(message(err, 'Failed to delete archive'));
    }
  };

  const handleMove = async (id: string, folder: string) => {
    setMovingId(null);
    if (archives.find((a) => a.id === id)?.folder === folder) return;
    try {
      await moveArchive(id, folder);
      if (folder) openFolder(folder);
    } catch (err) {
      alert(message(err, 'Failed to move archive'));
    }
  };

  const startAddingFolder = (parent: string) => {
    if (parent) openFolder(parent);
    setAddingIn(parent);
    setFolderName('');
  };

  const handleAddFolder = async () => {
    const parent = addingIn;
    if (parent === null) return;
    if (!folderName.trim()) { setAddingIn(null); return; }
    try {
      await createFolder(folderName, parent);
      setAddingIn(null);
      setFolderName('');
    } catch (err) {
      alert(message(err, 'Failed to create folder'));
    }
  };

  const handleRenameFolder = async (folder: string) => {
    const next = folderName.trim();
    setRenamingFolder(null);
    setFolderName('');
    if (!next || next === leafOf(folder)) return;
    try {
      const to = await renameFolder(folder, next);
      // Keep this folder and everything under it open or closed as before.
      setCollapsed((list) => saveCollapsed(list.map((f) => (within(f, folder) ? to + f.slice(folder.length) : f))));
    } catch (err) {
      alert(message(err, 'Failed to rename folder'));
    }
  };

  const handleDeleteFolder = async (folder: string) => {
    const docs = tree.documents.get(folder)?.length ?? 0;
    const subs = tree.children.get(folder)?.length ?? 0;
    const where = parentOf(folder) ? `"${parentOf(folder)}"` : 'the top level';
    const parts = [
      docs && `${docs} document${docs === 1 ? '' : 's'}`,
      subs && `${subs} subfolder${subs === 1 ? '' : 's'}`,
    ].filter(Boolean);
    const question = parts.length
      ? `Remove the folder "${leafOf(folder)}"? Nothing is deleted: its ${parts.join(' and ')} move up into ${where}.`
      : `Remove the empty folder "${leafOf(folder)}"?`;
    if (!confirm(question)) return;
    try {
      await deleteFolder(folder);
      setCollapsed((list) => saveCollapsed(list.filter((f) => !within(f, folder))));
    } catch (err) {
      alert(message(err, 'Failed to remove folder'));
    }
  };

  const dropHandlers = (target: string) => ({
    onDragOver: (e: React.DragEvent) => { if (draggingId) { e.preventDefault(); e.stopPropagation(); setDropTarget(target); } },
    onDragLeave: () => setDropTarget((current) => (current === target ? null : current)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const id = draggingId;
      setDraggingId(null);
      setDropTarget(null);
      if (id) void handleMove(id, target);
    },
  });

  if (isLoading) {
    return (
      <div className="flex flex-col h-full">
        <div className="p-4 text-center text-gray-500 text-sm">
          Loading archives...
        </div>
      </div>
    );
  }

  const newFolderRow = (parent: string) => (
    <div className="flex items-center gap-1 py-1.5 pr-2 bg-amber-50/60" style={{ paddingLeft: 8 + depthOf(parent) * INDENT + (parent ? INDENT : 0) }}>
      <Folder className="w-4 h-4 text-amber-700 shrink-0" />
      <input
        type="text"
        value={folderName}
        onChange={(e) => setFolderName(e.target.value)}
        placeholder={parent ? `New folder in "${leafOf(parent)}"` : 'Folder name'}
        autoFocus
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) void handleAddFolder();
          else if (e.key === 'Escape') setAddingIn(null);
        }}
        className="flex-1 min-w-0 px-2 py-1 text-sm border border-amber-300 rounded focus:outline-none focus:ring-2 focus:ring-amber-500"
      />
      <button onClick={() => void handleAddFolder()} className="p-1 text-green-600 hover:bg-green-50 rounded" title="Create folder"><Check className="w-4 h-4" /></button>
      <button onClick={() => setAddingIn(null)} className="p-1 text-gray-600 hover:bg-gray-100 rounded" title="Cancel"><X className="w-4 h-4" /></button>
    </div>
  );

  const row = (archive: ArchiveItem, depth: number) => {
    const selected = selectedArchive?.id === archive.id;
    const editing = editingId === archive.id;
    return (
      <div
        key={archive.id}
        draggable={!editing && movingId !== archive.id}
        onDragStart={(e) => { setDraggingId(archive.id); e.dataTransfer.effectAllowed = 'move'; }}
        onDragEnd={() => { setDraggingId(null); setDropTarget(null); }}
        onClick={() => !editing && selectArchive(archive.id)}
        style={{ paddingLeft: 12 + depth * INDENT }}
        className={`py-2.5 pr-3 cursor-pointer transition-colors group relative border-l-4 ${
          selected ? 'bg-amber-50 border-amber-600' : 'border-transparent hover:bg-gray-50'
        } ${draggingId === archive.id ? 'opacity-50' : ''}`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            {editing ? (
              <div className="flex items-center gap-1 mb-1">
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                  className="flex-1 min-w-0 px-2 py-1 text-sm border border-amber-300 rounded focus:outline-none focus:ring-2 focus:ring-amber-500"
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) void handleEditSave(archive.id);
                    else if (e.key === 'Escape') setEditingId(null);
                  }}
                />
                <button onClick={(e) => { e.stopPropagation(); void handleEditSave(archive.id); }} className="p-1 text-green-600 hover:bg-green-50 rounded" title="Save">
                  <Check className="w-4 h-4" />
                </button>
                <button onClick={(e) => { e.stopPropagation(); setEditingId(null); }} className="p-1 text-gray-600 hover:bg-gray-100 rounded" title="Cancel">
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <h4 className={`text-sm font-medium truncate ${selected ? 'text-amber-900' : 'text-gray-900'}`}>
                {archive.title}
              </h4>
            )}
            <p className="text-xs text-gray-500 mt-0.5">
              {format(new Date(archive.createdAt), 'MMM d, yyyy HH:mm')}
            </p>
            {archive.originalDate && (
              <p className="text-xs text-gray-400 mt-0.5">
                From: {archive.originalDate}
              </p>
            )}
            {movingId === archive.id && (
              <select
                autoFocus
                value={archive.folder}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => void handleMove(archive.id, e.target.value)}
                onBlur={() => setMovingId(null)}
                aria-label={`Move "${archive.title}" to`}
                className="mt-1.5 w-full rounded border border-amber-300 bg-white px-1.5 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                <FolderOptions folders={folders} />
              </select>
            )}
          </div>
          {!editing && (
            // On a pointer device the buttons float over the row's corner on
            // hover, so three of them do not cost the title its width.
            <div className="flex gap-0.5 md:absolute md:right-2 md:top-1.5 md:rounded md:bg-white md:shadow-sm md:ring-1 md:ring-gray-200 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100 transition-opacity">
              <button
                onClick={(e) => { e.stopPropagation(); setMovingId(movingId === archive.id ? null : archive.id); }}
                className="p-1 text-amber-700 hover:bg-amber-100 rounded"
                title="Move to a folder"
              >
                <FolderInput className="w-4 h-4" />
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); setEditingId(archive.id); setEditTitle(archive.title); }}
                className="p-1 text-blue-600 hover:bg-blue-50 rounded"
                title="Edit title"
              >
                <Edit2 className="w-4 h-4" />
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); void handleDelete(archive.id, archive.title); }}
                className="p-1 text-red-600 hover:bg-red-50 rounded"
                title="Delete"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  /** One folder: its header, then (while open) its subfolders and its documents. */
  const folderNode = (folder: string): React.ReactNode => {
    const depth = depthOf(folder) - 1;
    const open = !collapsed.includes(folder);
    const subfolders = tree.children.get(folder) ?? [];
    const documents = tree.documents.get(folder) ?? [];
    const renaming = renamingFolder === folder;
    return (
      <div key={folder}>
        <div
          {...dropHandlers(folder)}
          onClick={() => !renaming && toggleFolder(folder)}
          title={folder}
          style={{ paddingLeft: 4 + depth * INDENT }}
          className={`group relative flex items-center gap-1.5 py-2 pr-2 cursor-pointer select-none border-b border-gray-100 ${
            dropTarget === folder ? 'bg-amber-200' : depth === 0 ? 'bg-stone-50 hover:bg-stone-100' : 'hover:bg-stone-50'
          }`}
        >
          {open ? <ChevronDown className="w-4 h-4 text-gray-400 shrink-0" /> : <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />}
          {open ? <FolderOpen className="w-4 h-4 text-amber-700 shrink-0" /> : <Folder className="w-4 h-4 text-amber-700 shrink-0" />}
          {renaming ? (
            <input
              type="text"
              value={folderName}
              onChange={(e) => setFolderName(e.target.value)}
              onClick={(e) => e.stopPropagation()}
              onBlur={() => void handleRenameFolder(folder)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur();
                else if (e.key === 'Escape') { setFolderName(leafOf(folder)); e.currentTarget.blur(); }
              }}
              autoFocus
              aria-label="Folder name"
              className="flex-1 min-w-0 px-2 py-0.5 text-sm border border-amber-300 rounded focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          ) : (
            <span className={`flex-1 min-w-0 truncate text-sm ${depth === 0 ? 'font-semibold text-gray-800' : 'font-medium text-gray-700'}`}>{leafOf(folder)}</span>
          )}
          <span className="text-xs text-gray-400 tabular-nums shrink-0">{tree.total.get(folder) ?? 0}</span>
          {!renaming && (
            <span className="flex gap-0.5 md:absolute md:right-1 md:rounded md:bg-white md:shadow-sm md:ring-1 md:ring-gray-200 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100 transition-opacity">
              <button onClick={(e) => { e.stopPropagation(); setCreateIn(folder); }} className="p-1 text-amber-700 hover:bg-amber-100 rounded" title={`New archive in "${leafOf(folder)}"`}>
                <Plus className="w-4 h-4" />
              </button>
              {depthOf(folder) < MAX_DEPTH && (
                <button onClick={(e) => { e.stopPropagation(); startAddingFolder(folder); }} className="p-1 text-amber-700 hover:bg-amber-100 rounded" title={`New folder in "${leafOf(folder)}"`}>
                  <FolderPlus className="w-4 h-4" />
                </button>
              )}
              <button onClick={(e) => { e.stopPropagation(); setRenamingFolder(folder); setFolderName(leafOf(folder)); }} className="p-1 text-blue-600 hover:bg-blue-50 rounded" title="Rename folder">
                <Edit2 className="w-4 h-4" />
              </button>
              <button onClick={(e) => { e.stopPropagation(); void handleDeleteFolder(folder); }} className="p-1 text-red-600 hover:bg-red-50 rounded" title="Remove folder (its contents move up a level)">
                <Trash2 className="w-4 h-4" />
              </button>
            </span>
          )}
        </div>
        {open && (
          <>
            {addingIn === folder && newFolderRow(folder)}
            {subfolders.map(folderNode)}
            {documents.length > 0 && <div className="divide-y divide-gray-100">{documents.map((a) => row(a, depth + 1))}</div>}
            {subfolders.length === 0 && documents.length === 0 && addingIn !== folder && (
              <p className="py-2 pr-3 text-xs text-gray-400" style={{ paddingLeft: 12 + (depth + 1) * INDENT }}>Empty. Drag a document here, or use its move button.</p>
            )}
          </>
        )}
      </div>
    );
  };

  const topFolders = tree.children.get(TOP_LEVEL) ?? [];
  const topLevel = tree.documents.get(TOP_LEVEL) ?? [];

  return (
    <>
      <div className="flex flex-col h-full">
        <div className="p-4 border-b border-gray-200 flex gap-2">
          <Button onClick={() => setCreateIn(TOP_LEVEL)} className="flex-1">
            <Plus className="w-4 h-4 mr-2" />
            New Archive
          </Button>
          <button
            onClick={() => startAddingFolder(TOP_LEVEL)}
            className="px-3 rounded-md border border-amber-300 text-amber-800 hover:bg-amber-50"
            title="New folder"
            aria-label="New folder"
          >
            <FolderPlus className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {addingIn === TOP_LEVEL && newFolderRow(TOP_LEVEL)}

          {archives.length === 0 && folders.length === 0 ? (
            addingIn === null && (
              <div className="p-4 text-center text-gray-500">
                <Archive className="w-12 h-12 mx-auto mb-2 text-gray-400" />
                <p className="text-sm">No archives yet</p>
                <p className="text-xs mt-1">Click "New Archive" to create one</p>
              </div>
            )
          ) : (
            <>
              {topFolders.map(folderNode)}

              {/* Documents in no folder. The label only appears once there are folders to tell them apart from. */}
              <div {...dropHandlers(TOP_LEVEL)} className={`${topFolders.length ? 'border-t border-gray-200' : ''} ${dropTarget === TOP_LEVEL && draggingId ? 'bg-amber-100' : ''}`}>
                {topFolders.length > 0 && (
                  <div className="px-3 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                    No folder · {topLevel.length}
                  </div>
                )}
                {topLevel.length === 0 && topFolders.length > 0
                  ? <p className="px-3 py-2 text-xs text-gray-400">Drop a document here to take it out of its folder.</p>
                  : <div className="divide-y divide-gray-200">{topLevel.map((a) => row(a, 0))}</div>}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Create Dialog */}
      {createIn !== null && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-md">
            <div className="px-6 py-4 border-b border-gray-200">
              <h2 className="text-lg font-semibold text-gray-900">New Archive</h2>
            </div>
            <div className="p-6">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Title <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Enter archive title"
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-500"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing && newTitle.trim()) void handleCreate();
                }}
              />
              {folders.length > 0 && (
                <>
                  <label className="block text-sm font-medium text-gray-700 mt-4 mb-2">Folder</label>
                  <select
                    value={createIn}
                    onChange={(e) => setCreateIn(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    <FolderOptions folders={folders} />
                  </select>
                </>
              )}
              {previewFilename && (
                <div className="mt-3 flex items-center gap-2 text-sm text-gray-500">
                  <FileText className="w-4 h-4 shrink-0" />
                  <span className="min-w-0 break-all">File: <code className="bg-gray-100 px-1.5 py-0.5 rounded text-amber-700">{createIn ? `${createIn}/` : ''}{previewFilename}</code></span>
                </div>
              )}
            </div>
            <div className="px-6 py-4 border-t border-gray-200 flex justify-end gap-3 bg-gray-50">
              <button
                onClick={() => {
                  setCreateIn(null);
                  setNewTitle('');
                }}
                className="px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50"
                disabled={isCreating}
              >
                Cancel
              </button>
              <button
                onClick={() => void handleCreate()}
                disabled={isCreating || !newTitle.trim()}
                className="px-4 py-2 bg-gradient-to-r from-amber-600 to-orange-600 text-white rounded-md hover:from-amber-700 hover:to-orange-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isCreating ? 'Creating...' : 'Create'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
