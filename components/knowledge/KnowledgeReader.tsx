'use client';

import React, { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { ArrowLeft, FileText, Loader2, X } from 'lucide-react';
import { useKnowledge } from '@/contexts/KnowledgeContext';
import { KnowledgeGraph } from './KnowledgeGraph';
import { NeighbourList } from './NeighbourList';

/** The middle pane in page mode: one knowledge page, in full. */
export function KnowledgeReader() {
  const k = useKnowledge();
  const [source, setSource] = useState<{ name: string; text: string | null } | null>(null);
  const p = k.page && k.page.id === k.selected ? k.page : null;
  const s = k.structure;

  useEffect(() => {
    if (!source || source.text !== null) return;
    let stale = false;
    fetch(`/api/knowledge/sources/${encodeURIComponent(source.name)}`)
      .then((r) => r.json())
      .then((b) => { if (!stale) setSource({ name: source.name, text: b.text ?? `（${b.error ?? '读取失败'}）` }); })
      .catch(() => { if (!stale) setSource({ name: source.name, text: '（读取失败）' }); });
    return () => { stale = true; };
  }, [source]);

  const topic = p && s ? s.topics.get(s.topicOf(p)) : undefined;
  const domain = topic && s ? s.domains.get(topic.domain) : undefined;

  return (
    <div className="flex h-full flex-col bg-white">
      <div className="flex items-center gap-2 border-b border-stone-200 px-4 py-2 pl-14 md:pl-4">
        <button type="button" onClick={k.backToMap} className="flex items-center rounded px-2 py-1 text-sm text-stone-600 hover:bg-stone-100">
          <ArrowLeft className="mr-1 h-4 w-4" />回到图
        </button>
        {topic && domain && (
          <div className="truncate text-xs text-stone-400">
            <span style={{ color: domain.color }}>{domain.title}</span> ›{' '}
            <button type="button" onClick={() => { k.selectTopic(topic.id); k.setPrefs({ view: 'topic' }); k.backToMap(); }} className="hover:underline">{topic.title}</button>
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {k.pageError ? (
          <p className="p-6 text-sm text-red-600">没能打开这一页：{k.pageError}</p>
        ) : !p ? (
          <div className="flex items-center justify-center py-16 text-stone-400"><Loader2 className="mr-2 h-4 w-4 animate-spin" />加载中…</div>
        ) : (
          <article className="mx-auto max-w-3xl px-6 py-6">
            <h1 className="text-2xl font-bold text-stone-900">{p.title}</h1>
            <div className="mt-3 rounded bg-stone-900 p-3 text-sm text-stone-100">{p.summary}</div>
            <div className="prose prose-sm prose-slate mt-4 max-w-none prose-headings:font-semibold prose-h2:mt-6 prose-h2:border-b prose-h2:border-stone-200 prose-h2:pb-1 prose-h2:text-lg">
              <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]}>{p.body}</ReactMarkdown>
            </div>
            <div className="mt-8 border-t border-stone-200 pt-3 text-xs text-stone-500">
              <div className="font-semibold text-stone-600">出处</div>
              <ul className="mt-1 space-y-0.5">
                {p.sources.map((name) => (
                  <li key={name}>
                    <button type="button" onClick={() => setSource({ name, text: null })} className="flex items-center hover:text-indigo-700 hover:underline">
                      <FileText className="mr-1 h-3 w-3" />{name}
                    </button>
                  </li>
                ))}
              </ul>
              <div className="mt-2">更新于 {p.updated || '—'}</div>
            </div>
          </article>
        )}
      </div>

      {source && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setSource(null)}>
          <div className="flex max-h-[85vh] w-full max-w-3xl flex-col rounded-lg bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center border-b border-stone-200 px-4 py-2">
              <div className="mr-auto truncate text-sm font-semibold">原始对话 · {source.name}</div>
              <button type="button" onClick={() => setSource(null)} aria-label="关闭" className="rounded p-1 text-stone-500 hover:bg-stone-100"><X className="h-4 w-4" /></button>
            </div>
            <div className="prose prose-sm prose-slate max-w-none overflow-y-auto p-5">
              {source.text === null ? <p className="text-stone-400">加载中…</p> : <ReactMarkdown remarkPlugins={[remarkGfm]}>{source.text}</ReactMarkdown>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** The right pane in page mode: the page's neighbourhood, as a small map and as a list. */
export function KnowledgeNeighbours() {
  const k = useKnowledge();
  if (!k.selected) return <div className="h-full bg-white" />;
  return (
    <div className="flex h-full flex-col bg-white">
      <div className="h-[45%] min-h-[220px] border-b border-stone-200"><KnowledgeGraph view="local" /></div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="mb-1 text-sm font-semibold">相邻知识 <span className="font-normal text-stone-400">单击预览，双击翻到那一页</span></div>
        <NeighbourList id={k.selected} />
      </div>
    </div>
  );
}
