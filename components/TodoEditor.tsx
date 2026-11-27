'use client';

import React, { useState } from 'react';
import { AlertCircle, Check, ChevronLeft, ChevronRight, ListTodo, Loader2 } from 'lucide-react';
import { useTodo } from '@/contexts/TodoContext';
import { dayHeading, daysBetween, progress } from '@/lib/todo';
import { TaskTree, type PriorityFilter } from './todo/TaskTree';
import { BacklogPane } from './todo/BacklogPane';
import { useTaskNotes } from './todo/useTaskNotes';

const FILTERS: { key: PriorityFilter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'high', label: 'High' },
  { key: 'mid', label: 'Mid' },
  { key: 'low', label: 'Low' },
];

function shiftDate(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const next = new Date(y, m - 1, d + days);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`;
}

/** One day's to-do list. */
export function TodoEditor() {
  const { today, selectedDate, selectDate, day, changeDay, isLoading, isSaving, error, loadError, retryLoad } = useTodo();
  const [filter, setFilter] = useState<PriorityFilter>('all');
  const notes = useTaskNotes('day');

  const counts = progress(day.tasks);
  const total = counts.done + counts.open + counts.forwarded;
  const offset = daysBetween(today, selectedDate);
  const relative = offset === 0 ? '今天' : offset === -1 ? '昨天' : offset === 1 ? '明天' : offset < 0 ? `${-offset} 天前` : `${offset} 天后`;
  const carried = day.carriedFrom && day.carriedFrom !== 'none' && day.tasks.some((t) => t.since);

  return (
    <div className="flex h-full flex-col bg-white">
      <div className="border-b border-stone-200 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="mr-auto flex items-center text-xl font-semibold text-stone-900">
            <ListTodo className="mr-2 h-5 w-5 text-indigo-600" />
            {dayHeading(selectedDate)}
            <span className={`ml-2 rounded px-1.5 py-0.5 text-xs font-medium ${offset === 0 ? 'bg-indigo-100 text-indigo-700' : 'bg-stone-100 text-stone-500'}`}>{relative}</span>
          </h1>
          <span className="flex items-center text-xs text-stone-500">
            {error ? (
              <span className="flex items-center text-red-600"><AlertCircle className="mr-1 h-4 w-4" />{error}</span>
            ) : isSaving ? (
              <><Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />保存中</>
            ) : (
              <><Check className="mr-1 h-3.5 w-3.5 text-emerald-600" />已保存</>
            )}
          </span>
          <div className="flex items-center">
            <button type="button" onClick={() => selectDate(shiftDate(selectedDate, -1))} className="rounded p-1 text-stone-500 hover:bg-stone-100" title="前一天"><ChevronLeft className="h-4 w-4" /></button>
            <button type="button" onClick={() => selectDate(today)} disabled={offset === 0} className="rounded px-2 py-1 text-xs text-indigo-700 hover:bg-indigo-50 disabled:text-stone-300">今天</button>
            <button type="button" onClick={() => selectDate(shiftDate(selectedDate, 1))} className="rounded p-1 text-stone-500 hover:bg-stone-100" title="后一天"><ChevronRight className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-stone-500">
          <span>
            完成 <b className="text-stone-800">{counts.done}</b> / {total}
            {counts.forwarded > 0 && <span className="ml-2 text-orange-600">{counts.forwarded} 项已顺延</span>}
          </span>
          {total > 0 && (
            <span className="h-1.5 w-28 overflow-hidden rounded-full bg-stone-200">
              <span className="block h-full bg-indigo-600" style={{ width: `${(counts.done / total) * 100}%` }} />
            </span>
          )}
          <span className="ml-auto flex overflow-hidden rounded-md border border-stone-200">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setFilter(f.key)}
                aria-pressed={filter === f.key}
                className={`px-2 py-0.5 ${filter === f.key ? 'bg-indigo-600 text-white' : 'bg-white text-stone-600 hover:bg-stone-100'}`}
              >
                {f.label}
              </button>
            ))}
          </span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-3">
        {isLoading && loadError ? (
          <div className="flex flex-col items-center gap-3 py-10 text-sm text-stone-600">
            <p className="flex items-center text-red-600"><AlertCircle className="mr-1 h-4 w-4" />没能加载这一天的清单：{loadError}</p>
            <button type="button" onClick={retryLoad} className="rounded-md bg-indigo-600 px-3 py-1.5 text-white hover:bg-indigo-700">重试</button>
          </div>
        ) : isLoading ? (
          <div className="flex items-center justify-center py-10 text-stone-400"><Loader2 className="mr-2 h-4 w-4 animate-spin" />加载中…</div>
        ) : (
          <>
            {carried && offset === 0 && (
              <p className="mb-2 rounded-md bg-orange-50 px-3 py-1.5 text-xs text-orange-700">
                带「顺延」标记的任务来自 {day.carriedFrom} 没做完的部分。
              </p>
            )}
            <TaskTree
              tasks={day.tasks}
              onChange={changeDay}
              variant="day"
              viewDate={selectedDate}
              filter={filter}
              notes={notes}
              emptyHint={filter === 'all' ? '这一天还没有任务。' : '没有这个优先级的任务。'}
            />
            {/* The right-hand pane is hidden below the lg breakpoint, so the long-term list moves here. */}
            <div className="mt-6 lg:hidden">
              <BacklogPane embedded />
            </div>
          </>
        )}
      </div>

      <div className="border-t border-stone-200 bg-stone-50 px-4 py-1.5 text-xs text-stone-400">
        回车新建 · Tab 缩进为子任务 · Shift+Tab 提级 · Alt+↑↓ 移动 · 最多 {4} 级 · 文档图标可挂长文
      </div>
    </div>
  );
}
