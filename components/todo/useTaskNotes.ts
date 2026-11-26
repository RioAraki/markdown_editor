'use client';

import { useMemo } from 'react';
import { useArchive } from '@/contexts/ArchiveContext';
import { useTodo, type ListName } from '@/contexts/TodoContext';
import type { Path } from '@/lib/todo';

/** What a task tree needs to show, open and attach archive documents. */
export function useTaskNotes(list: ListName) {
  const { archives } = useArchive();
  const { openNote } = useTodo();

  return useMemo(() => {
    const titles = new Map(archives.map((a) => [a.id, a.title]));
    return {
      titleOf: (id: string) => titles.get(id),
      onOpen: (path: Path, id: string) => openNote(list, path, id),
      onAttach: (path: Path) => openNote(list, path),
    };
  }, [archives, list, openNote]);
}
