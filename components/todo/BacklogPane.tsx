'use client';

import React from 'react';
import { Telescope } from 'lucide-react';
import { useTodo } from '@/contexts/TodoContext';
import { TaskTree } from './TaskTree';
import { useTaskNotes } from './useTaskNotes';

/**
 * The long-term list: things worth doing that belong to no particular day.
 * It sits beside every day's list so it keeps getting seen.
 */
export function BacklogPane({ embedded = false }: { embedded?: boolean }) {
  const { backlog, changeBacklog, pull, isLoading } = useTodo();
  const notes = useTaskNotes('backlog');

  return (
    <div className={embedded ? 'rounded-lg border border-amber-200 bg-amber-50/40' : 'flex h-full flex-col bg-amber-50/30'}>
      <div className={`border-b border-amber-200/70 px-4 ${embedded ? 'py-2' : 'py-3'}`}>
        <h2 className="flex items-center text-base font-semibold text-stone-900">
          <Telescope className="mr-2 h-4 w-4 text-amber-700" />
          远期序列
        </h2>
        <p className="mt-0.5 text-xs text-stone-500">不属于哪一天，想到就记。点 ← 把一条放进当前这天，它会留在这里，直到做完。</p>
      </div>
      <div className={embedded ? 'p-2' : 'flex-1 overflow-y-auto p-3'}>
        {!isLoading && (
          <TaskTree
            tasks={backlog.tasks}
            onChange={changeBacklog}
            variant="backlog"
            onPull={pull}
            notes={notes}
            emptyHint="还没有长期想做的事。"
          />
        )}
      </div>
    </div>
  );
}
