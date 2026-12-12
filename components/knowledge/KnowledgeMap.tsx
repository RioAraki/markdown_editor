'use client';

import React, { useState } from 'react';
import { AlertCircle, History, Loader2, Network } from 'lucide-react';
import type { EdgeType } from '@shared/knowledge/model';
import { useKnowledge } from '@/contexts/KnowledgeContext';
import { EDGE_TYPES, type EdgeMode, type GraphView } from '@/lib/knowledgeGraph';
import { KnowledgeGraph } from './KnowledgeGraph';
import { lastRunTrouble } from './KnowledgeLog';

const VIEWS: [GraphView, string][] = [['all', '全库'], ['topic', '主题'], ['local', '本页']];
const EDGE_MODES: [EdgeMode, string][] = [['selected', '选中'], ['topic', '跨主题'], ['all', '全部']];

/** The middle pane in map mode: the toolbar and the graph. */
export function KnowledgeMap() {
  const k = useKnowledge();
  const [search, setSearch] = useState('');
  const { prefs } = k;
  const trouble = lastRunTrouble(k.changes);
  const segmented = (on: boolean, first: boolean) =>
    `px-2.5 py-1 ${first ? '' : 'border-l border-stone-300'} ${on ? 'bg-indigo-600 text-white' : 'hover:bg-stone-50'}`;

  const caption = (() => {
    if (!k.index) return '';
    const n = k.index.points.length;
    if (prefs.view === 'all') return prefs.collapse ? '全库 · 按主题折叠：线上的数字是两个主题之间的关联条数' : `全库 · ${n} 个知识点 · 双击打开 · 滚轮缩放`;
    if (prefs.view === 'topic') return k.topic ? `主题：${k.structure?.topics.get(k.topic)?.title ?? ''} · 半透明的是其他主题里与它相连的知识点` : '在左边选一个主题';
    const p = k.index.points.find((x) => x.id === k.selected);
    return p ? `本页：${p.title} 的${prefs.hops === 2 ? '两跳' : '一跳'}邻居` : '先选一个知识点';
  })();

  return (
    <div className="flex h-full flex-col bg-white">
      <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 px-3 py-2 pl-14 text-sm md:pl-3">
        <h1 className="mr-1 flex items-center font-semibold text-stone-900"><Network className="mr-1.5 h-4 w-4 text-teal-600" />Knowledge</h1>
        <div className="flex overflow-hidden rounded-md border border-stone-300">
          {VIEWS.map(([v, label], i) => (
            <button key={v} type="button" onClick={() => k.setPrefs({ view: v })} aria-pressed={prefs.view === v} className={segmented(prefs.view === v, i === 0)}>{label}</button>
          ))}
        </div>
        {prefs.view === 'all' && (
          <label className="flex items-center gap-1 text-stone-600"><input type="checkbox" checked={prefs.collapse} onChange={(e) => k.setPrefs({ collapse: e.target.checked })} /> 按主题折叠</label>
        )}
        {prefs.view === 'all' && !prefs.collapse && (
          <div className="flex items-center gap-1 text-stone-600">线条
            <div className="flex overflow-hidden rounded-md border border-stone-300 text-xs">
              {EDGE_MODES.map(([m, label], i) => (
                <button key={m} type="button" onClick={() => k.setPrefs({ edgeMode: m })} aria-pressed={prefs.edgeMode === m}
                  className={`px-2 py-0.5 ${i ? 'border-l border-stone-300' : ''} ${prefs.edgeMode === m ? 'bg-stone-800 text-white' : 'hover:bg-stone-50'}`}>{label}</button>
              ))}
            </div>
          </div>
        )}
        {prefs.view === 'local' && (
          <label className="flex items-center gap-1 text-stone-600"><input type="checkbox" checked={prefs.hops === 2} onChange={(e) => k.setPrefs({ hops: e.target.checked ? 2 : 1 })} /> 两跳</label>
        )}
        <span className="mx-1 hidden h-5 w-px bg-stone-200 lg:block" />
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(EDGE_TYPES) as EdgeType[]).map((t) => {
            const on = k.types.has(t);
            return (
              <button key={t} type="button" aria-pressed={on}
                onClick={() => k.setPrefs({ hiddenTypes: on ? [...prefs.hiddenTypes, t] : prefs.hiddenTypes.filter((x) => x !== t) })}
                className={`rounded-full border border-stone-300 bg-white px-2 text-xs ${on ? '' : 'opacity-40'}`}>
                <span style={{ color: EDGE_TYPES[t].color }}>{EDGE_TYPES[t].arrow ? '→' : '—'}</span> {EDGE_TYPES[t].label}
              </button>
            );
          })}
        </div>
        <label className="flex items-center gap-1 text-stone-600"><input type="checkbox" checked={prefs.showInferred} onChange={(e) => k.setPrefs({ showInferred: e.target.checked })} /> 显示推断</label>
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="搜索知识点"
          className="ml-auto w-40 rounded-md border border-stone-300 px-2 py-1" />
        <button type="button" onClick={k.openLog} title={trouble ?? '每次自动提取新建和更新了哪些知识点'}
          className="relative flex items-center rounded-md border border-stone-300 px-2 py-1 text-stone-700 hover:bg-stone-50">
          <History className="mr-1 h-4 w-4" />更新日志
          {trouble && <span aria-label={trouble} className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-white" />}
        </button>
      </div>

      <div className="relative min-h-0 flex-1">
        {k.error && !k.index ? (
          <div className="flex h-full items-center justify-center gap-2 text-sm text-red-600">
            <AlertCircle className="h-4 w-4" />没能加载知识库：{k.error}
            <button type="button" onClick={() => void k.reload()} className="rounded bg-indigo-600 px-2 py-1 text-white">重试</button>
          </div>
        ) : !k.index ? (
          <div className="flex h-full items-center justify-center text-stone-400"><Loader2 className="mr-2 h-4 w-4 animate-spin" />加载中…</div>
        ) : k.index.points.length === 0 ? (
          <div className="mx-auto max-w-md p-10 text-sm text-stone-600">
            <p className="font-semibold text-stone-800">知识库还是空的。</p>
            <p className="mt-2">每晚会自动从当天的 Claude Code 会话里提取学到的知识。也可以手动运行：</p>
            <pre className="mt-2 rounded bg-stone-100 p-2 text-xs">node scripts/knowledge/run.mjs</pre>
          </div>
        ) : (
          <>
            <KnowledgeGraph search={search} />
            <div className="pointer-events-none absolute left-3 top-2 max-w-[70%] rounded bg-white/90 px-2 py-0.5 text-xs text-stone-500 ring-1 ring-stone-200">{caption}</div>
          </>
        )}
      </div>
    </div>
  );
}
