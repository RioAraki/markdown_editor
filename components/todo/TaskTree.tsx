'use client';

import React, { useEffect, useRef, useState } from 'react';
import TextareaAutosize from 'react-textarea-autosize';
import { ArrowLeft, ArrowRight, Check, FileText, GripVertical, Plus, X } from 'lucide-react';
import {
  MAX_DEPTH, addChild, daysBetween, indent, insertAfter, moveBefore, newTask, outdent, removeTask,
  statusOf, taskAt, toggle, updateTask, type Path, type Priority, type Task,
} from '@/lib/todo';

export type PriorityFilter = Priority | 'all';

const PRIORITY: Record<Priority, { label: string; className: string; next: Priority }> = {
  high: { label: 'High', className: 'bg-red-50 text-red-700 border-red-200', next: 'mid' },
  mid: { label: 'Mid', className: 'bg-amber-50 text-amber-700 border-amber-200', next: 'low' },
  low: { label: 'Low', className: 'bg-stone-100 text-stone-500 border-stone-200', next: 'high' },
};

interface TaskTreeProps {
  tasks: Task[];
  /** `removed` is passed when the edit deleted a task. */
  onChange: (tasks: Task[], removed?: Task) => void;
  /** Day lists show carry-over; the long-term list offers "put on the day". */
  variant: 'day' | 'backlog';
  /** The day on screen, to say how long a task has been carried. */
  viewDate?: string;
  onPull?: (path: Path) => void;
  filter?: PriorityFilter;
  emptyHint: string;
  /** Long documents attached to tasks: how to name one, open one, and attach another. */
  notes?: {
    titleOf: (id: string) => string | undefined;
    onOpen: (path: Path, id: string) => void;
    onAttach: (path: Path) => void;
  };
}

const matches = (task: Task, filter: PriorityFilter): boolean =>
  filter === 'all' || task.priority === filter || task.children.some((c) => matches(c, filter));

const leafCount = (task: Task): [number, number] =>
  task.children.length
    ? task.children.map(leafCount).reduce((a, b) => [a[0] + b[0], a[1] + b[1]], [0, 0])
    : [task.mark === 'done' ? 1 : 0, 1];

export function TaskTree({ tasks, onChange, variant, viewDate, onPull, filter = 'all', emptyHint, notes }: TaskTreeProps) {
  const root = useRef<HTMLDivElement>(null);
  const [focusPath, setFocusPath] = useState<string | null>(null);
  const [dragging, setDragging] = useState<Path | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);

  // Move the caret to a row created or moved by the last keystroke.
  useEffect(() => {
    if (focusPath === null) return;
    const field = root.current?.querySelector<HTMLTextAreaElement>(`[data-path="${focusPath}"]`);
    if (field) {
      field.focus();
      field.setSelectionRange(field.value.length, field.value.length);
    }
    setFocusPath(null);
  }, [focusPath, tasks]);

  const focus = (path: Path) => setFocusPath(path.join('.'));
  const canReorder = filter === 'all';

  const remove = (path: Path) => {
    const removed = taskAt(tasks, path);
    onChange(removeTask(tasks, path), removed);
    const index = path[path.length - 1];
    if (index > 0) focus([...path.slice(0, -1), index - 1]);
    else if (path.length > 1) focus(path.slice(0, -1));
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>, path: Path, task: Task) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      onChange(insertAfter(tasks, path, newTask('', task.priority)));
      focus([...path.slice(0, -1), path[path.length - 1] + 1]);
    } else if (event.key === 'Tab') {
      event.preventDefault();
      const moved = event.shiftKey ? outdent(tasks, path) : indent(tasks, path);
      if (moved.tasks !== tasks) { onChange(moved.tasks); focus(moved.path); }
    } else if (event.key === 'Backspace' && !task.text && !task.children.length) {
      event.preventDefault();
      remove(path);
    } else if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown') && canReorder) {
      event.preventDefault();
      const index = path[path.length - 1];
      const parent = path.slice(0, -1);
      const siblings = parent.length ? taskAt(tasks, parent)!.children : tasks;
      const to = event.key === 'ArrowUp' ? index - 1 : index + 2;
      if (to < 0 || to > siblings.length) return;
      onChange(moveBefore(tasks, path, [...parent, to]));
      focus([...parent, event.key === 'ArrowUp' ? index - 1 : index + 1]);
    }
  };

  const drop = (before: Path) => {
    if (dragging) onChange(moveBefore(tasks, dragging, before));
    setDragging(null);
    setDropTarget(null);
  };

  const row = (task: Task, path: Path, parentSince?: string): React.ReactNode => {
    if (!matches(task, filter)) return null;
    const key = path.join('.');
    const status = statusOf(task);
    const [done, total] = leafCount(task);
    // Said once, on the outermost task that carried; repeating it on every
    // subtask that came along with it is noise.
    const carriedDays = variant === 'day' && task.since && task.since !== parentSince && viewDate ? daysBetween(task.since, viewDate) : 0;
    const priority = PRIORITY[task.priority];

    return (
      <div key={key}>
        <div
          className={`group flex items-start gap-1.5 rounded-md py-1 pr-1 hover:bg-stone-100/80 ${dropTarget === key ? 'border-t-2 border-indigo-500' : 'border-t-2 border-transparent'}`}
          style={{ paddingLeft: (path.length - 1) * 22 }}
          onDragOver={(e) => { if (dragging) { e.preventDefault(); setDropTarget(key); } }}
          onDrop={(e) => { e.preventDefault(); drop(path); }}
        >
          <span
            draggable={canReorder}
            onDragStart={(e) => { setDragging(path); e.dataTransfer.effectAllowed = 'move'; }}
            onDragEnd={() => { setDragging(null); setDropTarget(null); }}
            className={`mt-1 shrink-0 text-stone-300 ${canReorder ? 'cursor-grab opacity-0 group-hover:opacity-100' : 'invisible'}`}
            title="拖动调整顺序"
          >
            <GripVertical className="h-4 w-4" />
          </span>

          <button
            type="button"
            role="checkbox"
            aria-checked={status === 'done'}
            aria-label={task.text || '任务'}
            onClick={() => onChange(toggle(tasks, path))}
            title={status === 'forwarded' ? '当天没做完，已顺延到后面的日子' : undefined}
            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
              status === 'done'
                ? 'border-indigo-600 bg-indigo-600 text-white'
                : status === 'forwarded'
                  ? 'border-orange-300 bg-orange-50 text-orange-500'
                  : 'border-stone-400 bg-white hover:border-indigo-500'
            }`}
          >
            {status === 'done' && <Check className="h-3.5 w-3.5" />}
            {status === 'forwarded' && <ArrowRight className="h-3.5 w-3.5" />}
          </button>

          <div className="min-w-0 flex-1">
            <TextareaAutosize
              data-path={key}
              value={task.text}
              placeholder="要做什么？"
              onChange={(e) => onChange(updateTask(tasks, path, (t) => ({ ...t, text: e.target.value.replace(/\n/g, ' ') })))}
              onKeyDown={(e) => onKeyDown(e, path, task)}
              className={`block w-full resize-none bg-transparent text-sm leading-6 outline-none placeholder:text-stone-300 ${
                status === 'done' ? 'text-stone-400 line-through' : status === 'forwarded' ? 'text-stone-500' : 'text-stone-900'
              } ${path.length === 1 ? 'font-medium' : ''}`}
            />
            {(task.children.length > 0 || carriedDays > 0 || task.from || task.active) && (
              <div className="flex flex-wrap gap-x-2 text-[11px] leading-4">
                {task.children.length > 0 && <span className="text-stone-400">{done}/{total}</span>}
                {carriedDays > 0 && status !== 'done' && <span className="text-orange-600">顺延 {carriedDays} 天</span>}
                {task.from && <span className="text-indigo-600">来自远期序列</span>}
                {task.active && status !== 'done' && <span className="text-indigo-600">进行中</span>}
              </div>
            )}
            {notes && (task.notes?.length ?? 0) > 0 && (
              <div className="mt-0.5 flex flex-wrap gap-1">
                {task.notes!.map((id) => {
                  const title = notes.titleOf(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => notes.onOpen(path, id)}
                      title={title ? '打开文档' : '这篇文档在 Archive 里找不到了，可能已被删除'}
                      className={`flex max-w-full items-center gap-1 rounded border px-1.5 py-0.5 text-xs ${
                        title
                          ? 'border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100'
                          : 'border-stone-200 bg-stone-50 text-stone-400 line-through'
                      }`}
                    >
                      <FileText className="h-3 w-3 shrink-0" />
                      <span className="truncate">{title ?? id}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-0.5 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100">
            {variant === 'backlog' && onPull && status !== 'done' && !task.active && (
              <IconButton title="放进左边这一天的清单" onClick={() => onPull(path)} className="text-indigo-600 hover:bg-indigo-100">
                <ArrowLeft className="h-3.5 w-3.5" />
              </IconButton>
            )}
            {notes && (
              <IconButton title="挂一篇文档（新建或选已有的）" onClick={() => notes.onAttach(path)} className="hover:bg-sky-100 hover:text-sky-700">
                <FileText className="h-3.5 w-3.5" />
              </IconButton>
            )}
            {path.length < MAX_DEPTH && (
              <IconButton
                title="添加子任务"
                onClick={() => { onChange(addChild(tasks, path, newTask('', task.priority))); focus([...path, task.children.length]); }}
              >
                <Plus className="h-3.5 w-3.5" />
              </IconButton>
            )}
            <IconButton title="删除" onClick={() => remove(path)} className="hover:bg-red-50 hover:text-red-600">
              <X className="h-3.5 w-3.5" />
            </IconButton>
          </div>

          <button
            type="button"
            onClick={() => onChange(updateTask(tasks, path, (t) => ({ ...t, priority: priority.next })))}
            title="点击切换优先级"
            className={`mt-0.5 shrink-0 rounded border px-1.5 text-[11px] leading-5 ${priority.className}`}
          >
            {priority.label}
          </button>
        </div>
        {task.children.map((child, index) => row(child, [...path, index], task.since))}
      </div>
    );
  };

  const visible = tasks.some((t) => matches(t, filter));

  return (
    <div ref={root}>
      {visible ? tasks.map((task, index) => row(task, [index])) : <p className="px-2 py-6 text-center text-sm text-stone-400">{emptyHint}</p>}
      {/* Dropping below the last row moves a task to the end. */}
      <div
        className={`h-3 ${dropTarget === 'end' ? 'border-t-2 border-indigo-500' : ''}`}
        onDragOver={(e) => { if (dragging) { e.preventDefault(); setDropTarget('end'); } }}
        onDrop={(e) => { e.preventDefault(); drop([tasks.length]); }}
      />
      <button
        type="button"
        onClick={() => { onChange([...tasks, newTask()]); focus([tasks.length]); }}
        className="ml-6 flex items-center gap-1 rounded-md px-2 py-1 text-sm text-stone-500 hover:bg-stone-100 hover:text-indigo-700"
      >
        <Plus className="h-4 w-4" />
        添加任务
      </button>
    </div>
  );
}

function IconButton({ title, onClick, className = '', children }: { title: string; onClick: () => void; className?: string; children: React.ReactNode }) {
  return (
    <button type="button" title={title} aria-label={title} onClick={onClick} className={`rounded p-1 text-stone-400 hover:bg-stone-200 hover:text-stone-700 ${className}`}>
      {children}
    </button>
  );
}
