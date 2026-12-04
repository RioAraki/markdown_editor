'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';

export interface ArchiveItem {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  originalDate?: string;
  /** The folder the document is filed under; '' is the top level. */
  folder: string;
}

interface ArchiveContextType {
  archives: ArchiveItem[];
  /** Every folder, including empty ones. */
  folders: string[];
  selectedArchive: ArchiveItem | null;
  currentContent: string;
  isLoading: boolean;
  isSaving: boolean;
  error: string | null;
  selectArchive: (id: string) => void;
  updateContent: (content: string) => void;
  updateTitle: (id: string, title: string) => Promise<void>;
  createNewArchive: (title: string, folder?: string) => Promise<void>;
  /** File a document under a folder, or under '' for the top level. Its id does not change. */
  moveArchive: (id: string, folder: string) => Promise<void>;
  /** Make a folder inside `parent`, a folder path such as '求职/字节' ('' for the top level). Returns its path. */
  createFolder: (name: string, parent?: string) => Promise<string>;
  /** Rename the folder at `path` in place. Returns its new path. */
  renameFolder: (path: string, newName: string) => Promise<string>;
  /** Removes the folder; its documents and subfolders move up one level. */
  deleteFolder: (path: string) => Promise<void>;
  deleteArchive: (id: string) => Promise<void>;
  saveNow: () => Promise<void>;
  /** Re-read from disk after documents were created or edited elsewhere, e.g. from a to-do task. */
  reload: () => Promise<void>;
}

const ArchiveContext = createContext<ArchiveContextType | undefined>(undefined);

export function ArchiveProvider({ children }: { children: React.ReactNode }) {
  const [archives, setArchives] = useState<ArchiveItem[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [selectedArchive, setSelectedArchive] = useState<ArchiveItem | null>(null);
  const [currentContent, setCurrentContent] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fetch all archives
  const fetchArchives = useCallback(async () => {
    try {
      setIsLoading(true);
      const response = await fetch('/api/archive');
      if (response.ok) {
        const data = await response.json();
        setArchives(data.archives);
        setFolders(data.folders ?? []);
      }
    } catch (err) {
      console.error('Error fetching archives:', err);
      setError('Failed to load archives');
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Load archives on mount
  useEffect(() => {
    fetchArchives();
  }, [fetchArchives]);

  // Unlike the first load, this also refreshes the document open in the
  // Archive tab, so a stale copy there cannot overwrite the newer text.
  const reload = useCallback(async () => {
    const response = await fetch('/api/archive');
    if (!response.ok) return;
    const data: { archives: ArchiveItem[]; folders?: string[] } = await response.json();
    setArchives(data.archives);
    setFolders(data.folders ?? []);
    if (selectedArchive) {
      const fresh = data.archives.find(a => a.id === selectedArchive.id) ?? null;
      setSelectedArchive(fresh);
      setCurrentContent(fresh?.content ?? '');
    }
  }, [selectedArchive]);

  // Select archive
  const selectArchive = useCallback((id: string) => {
    const archive = archives.find(a => a.id === id);
    if (archive) {
      setSelectedArchive(archive);
      setCurrentContent(archive.content);
    }
  }, [archives]);

  // Update content
  const updateContent = useCallback((content: string) => {
    setCurrentContent(content);
  }, []);

  // Save current archive
  const saveNow = useCallback(async () => {
    if (!selectedArchive || isSaving) return;

    try {
      setIsSaving(true);
      setError(null);

      const response = await fetch(`/api/archive/${selectedArchive.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: selectedArchive.title,
          content: currentContent,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to save archive');
      }

      // Update local state. Only the content is touched, and from the latest
      // state, so a document moved to another folder while this save was in
      // flight keeps its new folder.
      const savedId = selectedArchive.id;
      setArchives(list => list.map(a =>
        a.id === savedId
          ? { ...a, content: currentContent }
          : a
      ));
      setSelectedArchive(current => (current?.id === savedId ? { ...current, content: currentContent } : current));
    } catch (err) {
      console.error('Error saving archive:', err);
      setError('Failed to save archive');
    } finally {
      setIsSaving(false);
    }
  }, [selectedArchive, currentContent, archives, isSaving]);

  // Create new archive
  const createNewArchive = useCallback(async (title: string, folder = '') => {
    try {
      const response = await fetch('/api/archive', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          content: '',
          folder,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to create archive');
      }

      const data = await response.json();
      const newArchive = data.archive;

      setArchives([newArchive, ...archives]);
      setSelectedArchive(newArchive);
      setCurrentContent('');
    } catch (err) {
      console.error('Error creating archive:', err);
      throw err;
    }
  }, [archives]);

  // Update archive title (may also change the ID/filename)
  const updateTitle = useCallback(async (id: string, title: string) => {
    try {
      const response = await fetch(`/api/archive/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title }),
      });

      if (!response.ok) {
        throw new Error('Failed to update title');
      }

      const data = await response.json();
      const updatedArchive = data.archive;

      // Update local state - note that ID may have changed
      setArchives(archives.map(a =>
        a.id === id ? updatedArchive : a
      ));

      // Update selected archive if it's the one being edited
      // The ID may have changed due to filename rename
      if (selectedArchive?.id === id) {
        setSelectedArchive(updatedArchive);
      }
    } catch (err) {
      console.error('Error updating title:', err);
      throw err;
    }
  }, [archives, selectedArchive]);

  // Delete archive
  const deleteArchive = useCallback(async (id: string) => {
    try {
      const response = await fetch(`/api/archive/${id}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        throw new Error('Failed to delete archive');
      }

      setArchives(archives.filter(a => a.id !== id));
      if (selectedArchive?.id === id) {
        setSelectedArchive(null);
        setCurrentContent('');
      }
    } catch (err) {
      console.error('Error deleting archive:', err);
      throw err;
    }
  }, [archives, selectedArchive]);

  // The server's error text says what was wrong with a name, so pass it on.
  const folderRequest = useCallback(async (method: string, body: object) => {
    const response = await fetch('/api/archive/folders', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error ?? 'Folder request failed');
    setFolders(data.folders ?? []);
    return data as { folder?: string };
  }, []);

  // Folder operations move whole subtrees, so every document whose folder
  // starts with the affected path is re-pointed here. Only `folder` changes:
  // the text on screen may be newer than what is on disk.
  const refile = useCallback((remap: (folder: string) => string) => {
    setArchives((list) => list.map((a) => {
      const folder = remap(a.folder);
      return folder === a.folder ? a : { ...a, folder };
    }));
    setSelectedArchive((current) => {
      if (!current) return current;
      const folder = remap(current.folder);
      return folder === current.folder ? current : { ...current, folder };
    });
  }, []);

  const moveArchive = useCallback(async (id: string, folder: string) => {
    const response = await fetch(`/api/archive/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder }),
    });
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? 'Failed to move archive');
    // Only the folder is taken from the answer: the text on screen may be
    // newer than what is on disk, and moving must not roll it back.
    setArchives((list) => list.map((a) => (a.id === id ? { ...a, folder } : a)));
    setSelectedArchive((current) => (current?.id === id ? { ...current, folder } : current));
  }, []);

  const createFolder = useCallback(async (name: string, parent = '') => {
    const data = await folderRequest('POST', { name, parent });
    return data.folder ?? '';
  }, [folderRequest]);

  const renameFolder = useCallback(async (path: string, newName: string) => {
    const data = await folderRequest('PUT', { name: path, newName });
    const to = data.folder ?? path;
    refile((folder) => (folder === path ? to : folder.startsWith(`${path}/`) ? to + folder.slice(path.length) : folder));
    return to;
  }, [folderRequest, refile]);

  const deleteFolder = useCallback(async (path: string) => {
    await folderRequest('DELETE', { name: path });
    // What was in `path` now sits one level up, in its parent.
    const parent = path.split('/').slice(0, -1).join('/');
    refile((folder) => {
      if (folder === path) return parent;
      if (!folder.startsWith(`${path}/`)) return folder;
      const rest = folder.slice(path.length + 1);
      return parent ? `${parent}/${rest}` : rest;
    });
  }, [folderRequest, refile]);

  const value: ArchiveContextType = {
    archives,
    folders,
    selectedArchive,
    currentContent,
    isLoading,
    isSaving,
    error,
    selectArchive,
    updateContent,
    updateTitle,
    createNewArchive,
    moveArchive,
    createFolder,
    renameFolder,
    deleteFolder,
    deleteArchive,
    saveNow,
    reload,
  };

  return (
    <ArchiveContext.Provider value={value}>
      {children}
    </ArchiveContext.Provider>
  );
}

export function useArchive() {
  const context = useContext(ArchiveContext);
  if (context === undefined) {
    throw new Error('useArchive must be used within an ArchiveProvider');
  }
  return context;
}
