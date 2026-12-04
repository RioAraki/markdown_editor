'use client';

import React, { useState } from 'react';
import { RELATION_OF, useKnowledge } from '@/contexts/KnowledgeContext';
import { neighbours } from '@/lib/knowledgeGraph';

/** A page's neighbours grouped by relationship, each one a link to that page. */
export function NeighbourList({ id }: { id: string }) {
  const k = useKnowledge();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!k.index || !k.structure) return null;
  const byId = new Map(k.index.points.map((p) => [p.id, p]));
  const here = byId.get(id);
  const groups = neighbours(id, k.index.edges);

  if (!groups.length) {
    return <p className="mt-2 text-sm text-amber-700">这一页还没有和任何知识点连上。</p>;
  }

  const act = async (owner: string, type: Parameters<typeof k.changeRelation>[1], to: string, action: 'confirm' | 'remove', key: string) => {
    setBusy(key);
    setError(null);
    try { await k.changeRelation(owner, type, to, action); }
    catch (e) { setError(e instanceof Error ? e.message : '操作失败'); }
    finally { setBusy(null); }
  };

  return (
    <div className="space-y-2">
      {error && <p className="text-xs text-red-600">{error}</p>}
      {groups.map(([name, items]) => (
        <div key={name}>
          <div className="mb-1 text-xs font-semibold text-stone-500">{name}</div>
          {items.map(({ other, edge }) => {
            const o = byId.get(other);
            if (!o) return null;
            const topic = k.structure!.topics.get(k.structure!.topicOf(o))!;
            const color = k.structure!.domains.get(topic.domain)!.color;
            const foreign = here && k.structure!.topicOf(here) !== k.structure!.topicOf(o);
            const key = `${edge.type}:${edge.source}>${edge.target}`;
            // The relation is written on the dependent page; that is the file to change.
            const to = edge.owner === edge.source ? edge.target : edge.source;
            return (
              <div key={key} className="group flex items-start gap-2 rounded px-1.5 py-1 hover:bg-stone-50">
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />
                <div className="min-w-0 flex-1 text-sm">
                  <button type="button" onClick={() => k.select(other)} onDoubleClick={() => k.open(other)} className="text-left hover:text-indigo-700 hover:underline">
                    {o.title}
                  </button>
                  {foreign && <span className="ml-1 text-[11px] text-stone-400">· {topic.title}</span>}
                  {edge.inferred && (
                    <span className="ml-1 whitespace-nowrap text-[11px]">
                      <span className="rounded bg-violet-50 px-1 text-violet-700 ring-1 ring-violet-200">推断</span>
                      <button type="button" disabled={busy === key} onClick={() => act(edge.owner, RELATION_OF[edge.type], to, 'confirm', key)} className="ml-1 text-emerald-700 hover:underline disabled:opacity-50">确认</button>
                      <span className="text-stone-300"> · </span>
                      <button type="button" disabled={busy === key} onClick={() => act(edge.owner, RELATION_OF[edge.type], to, 'remove', key)} className="text-red-700 hover:underline disabled:opacity-50">删掉</button>
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
