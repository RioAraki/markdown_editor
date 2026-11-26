'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getTodayDate } from '@/lib/dateUtils';
import {
  attachNote, detachNote, progress, pullFromBacklog, renameNote, syncBacklog, syncDayFromBacklog, unlinkBacklog,
  type Path, type Progress, type Task, type TodoDoc,
} from '@/lib/todo';

interface DaySummary extends Progress { date: string }

export type ListName = 'day' | 'backlog';

/** The document drawer: which task it was opened from, and which document. */
export interface NoteView {
  list: ListName;
  path: Path;
  /** null while the user is still choosing or creating the document. */
  id: string | null;
}

interface TodoContextValue {
  today: string;
  selectedDate: string;
  selectDate: (date: string) => void;
  days: DaySummary[];
  day: TodoDoc;
  backlog: TodoDoc;
  isLoading: boolean;
  isSaving: boolean;
  error: string | null;
  /** `removed` is a task this edit deleted, so its long-term original can be released. */
  changeDay: (tasks: Task[], removed?: Task) => void;
  changeBacklog: (tasks: Task[]) => void;
  /** Put a long-term task on the day being shown. */
  pull: (path: Path) => void;

  noteView: NoteView | null;
  /** Open a document attached to a task, or with no id, the chooser for attaching one. */
  openNote: (list: ListName, path: Path, id?: string) => void;
  closeNote: () => void;
  /** Attach a document to the task the drawer was opened from, and show it. */
  attachToOpenTask: (id: string) => void;
  /** Take the open document off its task. The document itself stays in the archive. */
  detachOpenNote: () => void;
  /** The open document was renamed, so its id changed. */
  renameOpenNote: (to: string) => void;
}

const EMPTY: TodoDoc = { tasks: [], notes: [] };
const BACKLOG = 'backlog';
const SAVE_DELAY = 500;
const TodoContext = createContext<TodoContextValue | null>(null);

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `HTTP ${res.status}`);
  return res.json();
}

export function TodoProvider({ children, active }: { children: React.ReactNode; active: boolean }) {
  const [today, setToday] = useState(getTodayDate);
  const [selectedDate, setSelectedDate] = useState(today);
  const [days, setDays] = useState<DaySummary[]>([]);
  const [day, setDay] = useState<TodoDoc>(EMPTY);
  const [backlog, setBacklog] = useState<TodoDoc>(EMPTY);
  const [loadedDate, setLoadedDate] = useState<string | null>(null);
  const [pendingSaves, setPendingSaves] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // One pending write per file, each remembering which file it belongs to, so
  // a save scheduled for one day can never land in another.
  const timers = useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; doc: TodoDoc }>());

  const send = useCallback(async (key: string, doc: TodoDoc) => {
    setPendingSaves((n) => n + 1);
    try {
      await request(`/api/todo/${key}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(doc) });
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败');
    } finally {
      setPendingSaves((n) => n - 1);
    }
  }, []);

  const scheduleSave = useCallback((key: string, doc: TodoDoc) => {
    const pending = timers.current.get(key);
    if (pending) clearTimeout(pending.timer);
    const timer = setTimeout(() => { timers.current.delete(key); void send(key, doc); }, SAVE_DELAY);
    timers.current.set(key, { timer, doc });
  }, [send]);

  const flush = useCallback(async () => {
    const waiting = [...timers.current.entries()];
    timers.current.clear();
    await Promise.all(waiting.map(([key, { timer, doc }]) => { clearTimeout(timer); return send(key, doc); }));
  }, [send]);

  // Load when the tab is opened and whenever another day is picked.
  useEffect(() => {
    if (!active) return;
    let stale = false;
    (async () => {
      await flush();
      try {
        // The day first: opening today may carry tasks over, which changes
        // what the calendar should show.
        const dayDoc = await request<TodoDoc>(`/api/todo/${selectedDate}`);
        const [list, backlogDoc] = await Promise.all([
          request<{ today: string; days: DaySummary[] }>('/api/todo'),
          request<TodoDoc>(`/api/todo/${BACKLOG}`),
        ]);
        if (stale) return;
        setToday(list.today);
        setDays(list.days);
        setDay(dayDoc);
        setBacklog(backlogDoc);
        setLoadedDate(selectedDate);
        setError(null);
      } catch (e) {
        if (!stale) setError(e instanceof Error ? e.message : '加载失败');
      }
    })();
    return () => { stale = true; };
  }, [active, selectedDate, flush]);

  // Do not lose the last half second of edits when the page goes away.
  useEffect(() => {
    const onHide = () => { void flush(); };
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, [flush]);

  const applyDay = useCallback((doc: TodoDoc) => {
    setDay(doc);
    scheduleSave(selectedDate, doc);
    setDays((list) => {
      const rest = list.filter((d) => d.date !== selectedDate);
      const counts = progress(doc.tasks);
      const empty = counts.done + counts.open + counts.forwarded === 0;
      return empty ? rest : [...rest, { date: selectedDate, ...counts }].sort((a, b) => a.date.localeCompare(b.date));
    });
  }, [scheduleSave, selectedDate]);

  const applyBacklog = useCallback((doc: TodoDoc) => {
    setBacklog(doc);
    scheduleSave(BACKLOG, doc);
  }, [scheduleSave]);

  const changeDay = useCallback((tasks: Task[], removed?: Task) => {
    applyDay({ ...day, tasks });
    let next = syncBacklog(tasks, backlog.tasks);
    if (removed) next = unlinkBacklog(next, removed);
    if (JSON.stringify(next) !== JSON.stringify(backlog.tasks)) applyBacklog({ ...backlog, tasks: next });
  }, [applyBacklog, applyDay, backlog, day]);

  const changeBacklog = useCallback((tasks: Task[]) => {
    applyBacklog({ ...backlog, tasks });
    const next = syncDayFromBacklog(day.tasks, tasks);
    if (JSON.stringify(next) !== JSON.stringify(day.tasks)) applyDay({ ...day, tasks: next });
  }, [applyBacklog, applyDay, backlog, day]);

  const pull = useCallback((path: Path) => {
    const result = pullFromBacklog(backlog.tasks, path, day.tasks);
    applyBacklog({ ...backlog, tasks: result.backlog });
    applyDay({ ...day, tasks: result.day });
  }, [applyBacklog, applyDay, backlog, day]);

  const [noteView, setNoteView] = useState<NoteView | null>(null);
  const openNote = useCallback((list: ListName, path: Path, id?: string) => setNoteView({ list, path, id: id ?? null }), []);
  const closeNote = useCallback(() => setNoteView(null), []);

  const attachToOpenTask = useCallback((id: string) => {
    if (!noteView) return;
    if (noteView.list === 'day') applyDay({ ...day, tasks: attachNote(day.tasks, noteView.path, id) });
    else applyBacklog({ ...backlog, tasks: attachNote(backlog.tasks, noteView.path, id) });
    setNoteView({ ...noteView, id });
  }, [applyBacklog, applyDay, backlog, day, noteView]);

  const detachOpenNote = useCallback(() => {
    if (!noteView?.id) return;
    if (noteView.list === 'day') applyDay({ ...day, tasks: detachNote(day.tasks, noteView.path, noteView.id) });
    else applyBacklog({ ...backlog, tasks: detachNote(backlog.tasks, noteView.path, noteView.id) });
    setNoteView(null);
  }, [applyBacklog, applyDay, backlog, day, noteView]);

  // The server follows a rename through the files; this keeps what is on
  // screen in step, so the next save does not write the old id back.
  const renameOpenNote = useCallback((to: string) => {
    if (!noteView?.id || noteView.id === to) return;
    const dayTasks = renameNote(day.tasks, noteView.id, to);
    const backlogTasks = renameNote(backlog.tasks, noteView.id, to);
    if (dayTasks !== day.tasks) applyDay({ ...day, tasks: dayTasks });
    if (backlogTasks !== backlog.tasks) applyBacklog({ ...backlog, tasks: backlogTasks });
    setNoteView({ ...noteView, id: to });
  }, [applyBacklog, applyDay, backlog, day, noteView]);

  // A drawer left open would point at a task of the day that was on screen.
  useEffect(() => { setNoteView(null); }, [selectedDate, active]);

  const value = useMemo<TodoContextValue>(() => ({
    today, selectedDate, selectDate: setSelectedDate, days, day, backlog,
    isLoading: loadedDate !== selectedDate, isSaving: pendingSaves > 0, error,
    changeDay, changeBacklog, pull,
    noteView, openNote, closeNote, attachToOpenTask, detachOpenNote, renameOpenNote,
  }), [today, selectedDate, days, day, backlog, loadedDate, pendingSaves, error, changeDay, changeBacklog, pull,
    noteView, openNote, closeNote, attachToOpenTask, detachOpenNote, renameOpenNote]);

  return <TodoContext.Provider value={value}>{children}</TodoContext.Provider>;
}

export function useTodo(): TodoContextValue {
  const value = useContext(TodoContext);
  if (!value) throw new Error('useTodo must be used inside TodoProvider');
  return value;
}
