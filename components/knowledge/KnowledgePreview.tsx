'use client';

import React from 'react';
import { BookOpen } from 'lucide-react';
import { useKnowledge } from '@/contexts/KnowledgeContext';
import { readingOrder } from '@/lib/knowledgeGraph';
import { NeighbourList } from './NeighbourList';
import { PageHistory } from './KnowledgeLog';

/** The right pane in map mode: a quick look at the selected page or topic. */
export function KnowledgePreview() {
  const k = useKnowledge();
  if (!k.index || !k.structure) return <div className="h-full bg-white" />;
  const s = k.structure;

  if (k.focus === 'topic' && k.topic && s.topics.has(k.topic)) {
    const t = s.topics.get(k.topic)!;
    const d = s.domains.get(t.domain)!;
    const ids = k.index.points.filter((p) => s.topicOf(p) === t.id).map((p) => p.id);
    const titles = new Map(k.index.points.map((p) => [p.id, p.title]));
    const byId = new Map(k.index.points.map((p) => [p.id, p]));
    const outside = new Map<string, number>();
    for (const e of k.index.edges) {
      const a = s.topicOf(byId.get(e.source)!), b = s.topicOf(byId.get(e.target)!);
      if (a === b || (a !== t.id && b !== t.id)) continue;
      const other = a === t.id ? b : a;
      outside.set(other, (outside.get(other) ?? 0) + 1);
    }
    return (
      <div className="h-full overflow-y-auto bg-white p-4">
        <div className="text-xs" style={{ color: d.color }}>{d.title}</div>
        <h2 className="mt-1 text-xl font-bold text-stone-900">{t.title} <span className="text-sm font-normal text-stone-400">主题 · {ids.length} 个知识点</span></h2>
        {t.intro && <p className="mt-2 text-sm text-stone-700">{t.intro}</p>}
        <div className="mt-4 text-sm font-semibold">建议的阅读顺序</div>
        <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-sm">
          {readingOrder(ids, k.index.edges).map((id) => (
            <li key={id}><button type="button" onClick={() => k.select(id)} onDoubleClick={() => k.open(id)} className="text-left hover:text-indigo-700 hover:underline">{titles.get(id)}</button></li>
          ))}
        </ol>
        <div className="mt-4 text-sm font-semibold">和其他主题的联系</div>
        <ul className="mt-1 space-y-0.5 text-sm">
          {[...outside].sort((a, b) => b[1] - a[1]).map(([other, n]) => (
            <li key={other}><button type="button" onClick={() => k.selectTopic(other)} className="hover:text-indigo-700 hover:underline">{s.topics.get(other)!.title}</button> <span className="text-stone-400">· {n} 条</span></li>
          ))}
          {!outside.size && <li className="text-stone-400">暂无</li>}
        </ul>
      </div>
    );
  }

  const p = k.index.points.find((x) => x.id === k.selected);
  if (!p) return <div className="flex h-full items-center justify-center bg-white text-sm text-stone-400">在图上点一个知识点</div>;
  const t = s.topics.get(s.topicOf(p))!;
  const d = s.domains.get(t.domain)!;
  return (
    <div className="h-full overflow-y-auto bg-white p-4">
      <div className="text-xs text-stone-400">
        <span style={{ color: d.color }}>{d.title}</span> ›{' '}
        <button type="button" onClick={() => k.selectTopic(t.id)} className="hover:underline">{t.title}</button>
      </div>
      <h2 className="mt-1 text-xl font-bold text-stone-900">{p.title}</h2>
      <div className="mt-2 rounded bg-stone-900 p-3 text-sm text-stone-100">{p.summary || '（还没有一句话摘要）'}</div>
      <button type="button" onClick={() => k.open(p.id)} className="mt-3 flex items-center rounded-md bg-indigo-600 px-3 py-1.5 text-sm text-white hover:bg-indigo-700">
        <BookOpen className="mr-1.5 h-4 w-4" />打开完整页面
      </button>
      <div className="mt-5 text-sm font-semibold">相邻知识</div>
      <div className="mt-1"><NeighbourList id={p.id} /></div>
      <p className="mt-5 text-xs text-stone-400">更新于 {p.updated || '—'} · 来自 {p.sources.length} 段对话</p>
      {k.changes && (
        <div className="mt-3 text-xs text-stone-500">
          <div className="font-semibold text-stone-600">变更记录</div>
          <PageHistory id={p.id} />
        </div>
      )}
    </div>
  );
}
