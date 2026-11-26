'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getTodayDate } from '@/lib/dateUtils';
import {
  progress, pullFromBacklog, syncBacklog, syncDayFromBacklog, unlinkBacklog,
  type Path, type Progress, type Task, type TodoDoc,
} from '@/lib/todo';

interface DaySummary extends Progress { date: string }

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

  const value = useMemo<TodoContextValue>(() => ({
    today, selectedDate, selectDate: setSelectedDate, days, day, backlog,
    isLoading: loadedDate !== selectedDate, isSaving: pendingSaves > 0, error,
    changeDay, changeBacklog, pull,
  }), [today, selectedDate, days, day, backlog, loadedDate, pendingSaves, error, changeDay, changeBacklog, pull]);

  return <TodoContext.Provider value={value}>{children}</TodoContext.Provider>;
}

export function useTodo(): TodoContextValue {
  const value = useContext(TodoContext);
  if (!value) throw new Error('useTodo must be used inside TodoProvider');
  return value;
}
