'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Loader2 } from 'lucide-react';
import { useKnowledge } from '@/contexts/KnowledgeContext';

const COLLAPSED_KEY = 'knowledge-collapsed';

/** The left pane: the index, domain › topic › page. */
export function KnowledgeList() {
  const k = useKnowledge();
  const [filter, setFilter] = useState('');
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => { try { setCollapsed(JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '[]')); } catch { /* all open */ } }, []);
  const toggle = (id: string) => setCollapsed((c) => {
    const next = c.includes(id) ? c.filter((x) => x !== id) : [...c, id];
    try { localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next)); } catch { /* not persisted */ }
    return next;
  });
  useEffect(() => { list.current?.querySelector('[data-on="true"]')?.scrollIntoView({ block: 'nearest' }); }, [k.selected]);

  if (!k.index || !k.structure) {
    return <div className="flex items-center justify-center p-4 text-sm text-stone-500"><Loader2 className="mr-2 h-4 w-4 animate-spin" />加载中…</div>;
  }
  const s = k.structure;
  const q = filter.trim().toLowerCase();
  const loose = new Set(k.index.problems.filter((p) => p.message.startsWith('not connected')).map((p) => p.page));
  const matches = (title: string, id: string) => !q || title.toLowerCase().includes(q) || id.includes(q);

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-stone-200 p-2">
        <input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="筛选目录"
          className="w-full rounded-md border border-stone-300 px-2 py-1 text-sm" />
        <p className="mt-1 px-0.5 text-[11px] text-stone-400">{k.index.points.length} 个知识点 · {k.index.edges.length} 条关联</p>
      </div>
      <div ref={list} className="min-h-0 flex-1 overflow-y-auto p-1.5 text-sm">
        {[...s.domains.values()].map((d) => {
          const topics = [...s.topics.values()].filter((t) => t.domain === d.id);
          const count = k.index!.points.filter((p) => s.topics.get(s.topicOf(p))?.domain === d.id).length;
          if (!count && !topics.length) return null;
          return (
            <div key={d.id} className="mb-1">
              <div className="px-1.5 py-1 text-xs font-bold" style={{ color: d.color }}>{d.title} <span className="font-normal text-stone-400">{count}</span></div>
              {topics.map((t) => {
                const pts = k.index!.points.filter((p) => s.topicOf(p) === t.id && matches(p.title, p.id));
                if (q && !pts.length) return null;
                const open = !!q || !collapsed.includes(t.id);
                const on = k.focus === 'topic' && k.topic === t.id;
                return (
                  <div key={t.id}>
                    <div className={`flex items-center rounded ${on ? 'bg-indigo-50' : 'hover:bg-stone-100'}`}>
                      <button type="button" onClick={() => toggle(t.id)} aria-label={open ? '收起' : '展开'} className="p-0.5 text-stone-400">
                        {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                      </button>
                      <button type="button" onClick={() => { k.selectTopic(t.id); k.backToMap(); }}
                        onDoubleClick={() => { k.selectTopic(t.id); k.setPrefs({ view: 'topic' }); k.backToMap(); }}
                        className={`min-w-0 flex-1 truncate py-0.5 text-left font-medium ${on ? 'text-indigo-800' : 'text-stone-700'}`}>
                        {t.title} <span className="font-normal text-stone-400">{pts.length}</span>
                      </button>
                    </div>
                    {open && pts.map((p) => {
                      const sel = k.focus === 'point' && k.selected === p.id;
                      return (
                        <button key={p.id} type="button" data-on={sel} onClick={() => k.select(p.id)} onDoubleClick={() => k.open(p.id)}
                          className={`block w-full truncate rounded py-0.5 pl-6 pr-1 text-left ${sel ? 'bg-indigo-50 font-semibold text-indigo-800' : 'text-stone-600 hover:bg-stone-100'}`}
                          title={p.summary}>
                          {p.title}{loose.has(p.id) && <span className="ml-1 rounded bg-amber-100 px-1 text-[10px] text-amber-800">孤立</span>}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
