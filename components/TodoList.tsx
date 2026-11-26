'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTodo } from '@/contexts/TodoContext';

/**
 * Month calendar of to-do days, shaded by how much of each got done. Unlike a
 * log, any day can be opened, including ones still to come: planning ahead is
 * the point.
 */

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

const monthOf = (date: string) => { const [y, m] = date.split('-').map(Number); return new Date(y, m - 1, 1); };
const keyOf = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

export function TodoList() {
  const { days, today, selectedDate, selectDate } = useTodo();
  const [month, setMonth] = useState(() => monthOf(selectedDate));

  // Follow the selection when it leaves the month on screen; browsing months
  // with the arrows must not snap back.
  useEffect(() => {
    const target = monthOf(selectedDate);
    setMonth((prev) => (prev.getTime() === target.getTime() ? prev : target));
  }, [selectedDate]);

  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);

  const year = month.getFullYear();
  const mon = month.getMonth();
  const daysInMonth = new Date(year, mon + 1, 0).getDate();
  const lead = (new Date(year, mon, 1).getDay() + 6) % 7;
  const cells: (number | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];

  const inMonth = days.filter((d) => d.date.startsWith(keyOf(year, mon, 1).slice(0, 7)));
  const monthDone = inMonth.reduce((sum, d) => sum + d.done, 0);
  const monthTotal = inMonth.reduce((sum, d) => sum + d.done + d.open + d.forwarded, 0);

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-stone-200 p-3">
        <button
          onClick={() => selectDate(today)}
          disabled={selectedDate === today}
          className="w-full rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-indigo-700 disabled:opacity-40 disabled:hover:bg-indigo-600"
        >
          {selectedDate === today ? '正在看今天' : '回到今天'}
        </button>
      </div>

      <div className="flex items-center justify-between border-b border-stone-200 px-3 py-2">
        <button onClick={() => setMonth(new Date(year, mon - 1, 1))} className="rounded p-1 text-stone-500 hover:bg-stone-100" aria-label="上个月">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <div className="text-center">
          <div className="text-sm font-semibold text-stone-800">{year} 年 {mon + 1} 月</div>
          <div className="font-mono text-[10px] text-stone-400">{inMonth.length} 天 · {monthDone}/{monthTotal} 项</div>
        </div>
        <button onClick={() => setMonth(new Date(year, mon + 1, 1))} className="rounded p-1 text-stone-500 hover:bg-stone-100" aria-label="下个月">
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="p-2.5">
        <div className="mb-1 grid grid-cols-7 gap-1">
          {WEEKDAYS.map((d) => <div key={d} className="py-0.5 text-center text-[10px] text-stone-400">{d}</div>)}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {cells.map((dayNumber, i) => {
            if (dayNumber === null) return <div key={`e${i}`} className="aspect-square" />;
            const key = keyOf(year, mon, dayNumber);
            const p = byDate.get(key);
            const total = p ? p.done + p.open + p.forwarded : 0;

            let tone = key > today ? 'text-stone-300' : 'text-stone-400';
            if (p && total > 0) {
              tone = p.done === total
                ? 'bg-emerald-500 text-white font-semibold'
                : p.done > 0
                  ? 'bg-emerald-200 text-emerald-900 font-medium'
                  : 'bg-stone-200 text-stone-600';
            }

            return (
              <button
                key={key}
                onClick={() => selectDate(key)}
                title={p ? `${key} · 完成 ${p.done}/${total}${p.forwarded ? ` · ${p.forwarded} 项已顺延` : ''}` : key}
                className={`flex aspect-square items-center justify-center rounded-md text-xs transition-all hover:ring-2 hover:ring-indigo-300 ${tone} ${
                  key === selectedDate ? 'ring-2 ring-indigo-600 ring-offset-1' : key === today ? 'ring-1 ring-indigo-400' : ''
                }`}
              >
                {dayNumber}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 px-3 pb-2 text-[10px] text-stone-400">
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded bg-emerald-500" />全做完</span>
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded bg-emerald-200" />做了一部分</span>
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded bg-stone-200" />没动</span>
      </div>
    </div>
  );
}
