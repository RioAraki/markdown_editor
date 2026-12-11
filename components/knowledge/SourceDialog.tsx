'use client';

import React, { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { X } from 'lucide-react';

/** A conversation excerpt from sources/, over the page. */
export function SourceDialog({ name, onClose }: { name: string; onClose: () => void }) {
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    setText(null);
    fetch(`/api/knowledge/sources/${encodeURIComponent(name)}`)
      .then((r) => r.json())
      .then((b) => { if (!stale) setText(b.text ?? `（${b.error ?? '读取失败'}）`); })
      .catch(() => { if (!stale) setText('（读取失败）'); });
    return () => { stale = true; };
  }, [name]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="flex max-h-[85vh] w-full max-w-3xl flex-col rounded-lg bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center border-b border-stone-200 px-4 py-2">
          <div className="mr-auto truncate text-sm font-semibold">原始对话 · {name}</div>
          <button type="button" onClick={onClose} aria-label="关闭" className="rounded p-1 text-stone-500 hover:bg-stone-100"><X className="h-4 w-4" /></button>
        </div>
        <div className="prose prose-sm prose-slate max-w-none overflow-y-auto p-5">
          {text === null ? <p className="text-stone-400">加载中…</p> : <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>}
        </div>
      </div>
    </div>
  );
}
