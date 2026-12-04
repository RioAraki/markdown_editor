'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { AlertCircle, Check, Eye, FilePlus, FileText, Loader2, Pencil, Unlink, X } from 'lucide-react';
import { useArchive } from '@/contexts/ArchiveContext';
import { useTodo } from '@/contexts/TodoContext';
import { taskAt } from '@/lib/todo';

const SAVE_DELAY = 800;

/**
 * A long document attached to a task, opened beside the list.
 *
 * The document lives in the archive like any other; a task only points at it.
 * So it can also be found and edited from the Archive tab, and taking it off
 * a task never deletes it.
 */
export function NoteDrawer() {
  const { noteView, closeNote, day, backlog } = useTodo();
  const { reload } = useArchive();

  const close = useCallback(() => {
    closeNote();
    // The Archive tab keeps its own copy of every document.
    void reload();
  }, [closeNote, reload]);

  useEffect(() => {
    if (!noteView) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [noteView, close]);

  if (!noteView) return null;
  const task = taskAt(noteView.list === 'day' ? day.tasks : backlog.tasks, noteView.path);

  return (
    // On desktop it covers exactly the right-hand pane (the layout is 300px + two
    // equal columns), so the list it was opened from stays fully visible.
    <aside className="fixed inset-y-0 right-0 z-40 flex w-full flex-col border-l border-stone-300 bg-white shadow-2xl lg:w-[calc((100vw-300px)/2)]">
      {noteView.id
        ? <NoteDocument key={noteView.id} id={noteView.id} taskText={task?.text ?? ''} onClose={close} />
        : <NotePicker taskText={task?.text ?? ''} attached={task?.notes ?? []} onClose={close} />}
    </aside>
  );
}

function Header({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="flex items-center gap-2 border-b border-stone-200 px-4 py-3">
      {children}
      <button type="button" onClick={onClose} title="关闭（Esc）" aria-label="关闭" className="rounded p-1.5 text-stone-500 hover:bg-stone-100">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

/** Choose an existing archive document for the task, or start a new one. */
function NotePicker({ taskText, attached, onClose }: { taskText: string; attached: string[]; onClose: () => void }) {
  const { archives, reload } = useArchive();
  const { attachToOpenTask } = useTodo();
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return archives.filter((a) => !attached.includes(a.id) && (!q || a.title.toLowerCase().includes(q) || a.folder.toLowerCase().includes(q))).slice(0, 50);
  }, [archives, attached, query]);

  const title = query.trim() || taskText.trim();

  const create = async () => {
    if (!title || busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/archive', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, content: '' }) });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? '创建失败');
      const { archive } = await res.json();
      await reload();
      attachToOpenTask(archive.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : '创建失败');
      setBusy(false);
    }
  };

  return (
    <>
      <Header onClose={onClose}>
        <div className="mr-auto min-w-0">
          <h2 className="flex items-center text-base font-semibold text-stone-900"><FileText className="mr-2 h-4 w-4 text-sky-700" />挂一篇文档</h2>
          <p className="truncate text-xs text-stone-500">任务：{taskText || '（未命名）'}</p>
        </div>
      </Header>
      <div className="space-y-3 overflow-y-auto p-4">
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) void create(); }}
          placeholder="输入新文档的标题，或搜索 Archive 里已有的文档"
          className="w-full rounded-md border border-stone-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
        />
        <button
          type="button"
          onClick={create}
          disabled={!title || busy}
          className="flex w-full items-center rounded-md border border-sky-300 bg-sky-50 px-3 py-2 text-left text-sm text-sky-900 hover:bg-sky-100 disabled:opacity-50"
        >
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FilePlus className="mr-2 h-4 w-4 shrink-0" />}
          <span className="truncate">新建文档「{title || '…'}」</span>
        </button>
        {error && <p className="flex items-center text-sm text-red-600"><AlertCircle className="mr-1 h-4 w-4" />{error}</p>}

        <div>
          <p className="mb-1 text-xs text-stone-500">或者挂上已有的文档</p>
          {matches.length === 0 ? (
            <p className="py-4 text-center text-sm text-stone-400">没有匹配的文档。</p>
          ) : (
            <ul className="divide-y divide-stone-100 rounded-md border border-stone-200">
              {matches.map((a) => (
                <li key={a.id}>
                  <button type="button" onClick={() => attachToOpenTask(a.id)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-stone-50">
                    <FileText className="h-3.5 w-3.5 shrink-0 text-stone-400" />
                    <span className="min-w-0 flex-1 truncate">{a.title}</span>
                    {a.folder && <span className="shrink-0 truncate rounded bg-stone-100 px-1.5 text-xs text-stone-500">{a.folder}</span>}
                    <span className="shrink-0 text-xs text-stone-400">{a.createdAt.slice(0, 10)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}

/** Read and edit one archive document. */
function NoteDocument({ id, taskText, onClose }: { id: string; taskText: string; onClose: () => void }) {
  const { detachOpenNote, renameOpenNote } = useTodo();
  const { reload } = useArchive();
  const [state, setState] = useState<'loading' | 'ready' | 'missing'>('loading');
  const [title, setTitle] = useState('');
  const [savedTitle, setSavedTitle] = useState('');
  const [content, setContent] = useState('');
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The text not yet on disk, if any, and the timer that will send it.
  const pending = useRef<{ content: string; timer: ReturnType<typeof setTimeout> } | null>(null);

  const put = useCallback(async (body: { title?: string; content?: string }, keepalive = false) => {
    const res = await fetch(`/api/archive/${encodeURIComponent(id)}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive,
    });
    if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? '保存失败');
    return (await res.json()).archive as { id: string; title: string };
  }, [id]);

  const flush = useCallback(async (keepalive = false) => {
    const waiting = pending.current;
    if (!waiting) return;
    clearTimeout(waiting.timer);
    pending.current = null;
    setSaving(true);
    try { await put({ content: waiting.content }, keepalive); setError(null); }
    catch (e) { setError(e instanceof Error ? e.message : '保存失败'); }
    finally { setSaving(false); }
  }, [put]);

  useEffect(() => {
    let stale = false;
    (async () => {
      const res = await fetch(`/api/archive/${encodeURIComponent(id)}`);
      if (stale) return;
      if (!res.ok) { setState('missing'); return; }
      const { archive } = await res.json();
      if (stale) return;
      setTitle(archive.title);
      setSavedTitle(archive.title);
      setContent(archive.content);
      // An empty document is opened to be written; one with text, to be read.
      setMode(archive.content.trim() ? 'preview' : 'edit');
      setState('ready');
    })();
    // Closing the drawer must not drop the last keystrokes.
    return () => { stale = true; void flush(true); };
  }, [id, flush]);

  const edit = (next: string) => {
    setContent(next);
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = { content: next, timer: setTimeout(() => void flush(), SAVE_DELAY) };
  };

  const rename = async () => {
    const next = title.trim();
    if (!next || next === savedTitle) { setTitle(savedTitle); return; }
    await flush();
    setSaving(true);
    try {
      const archive = await put({ title: next });
      setSavedTitle(archive.title);
      await reload();
      // Renaming changes the id, which every task pointing here must follow.
      renameOpenNote(archive.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : '改名失败');
    } finally {
      setSaving(false);
    }
  };

  if (state === 'missing') {
    return (
      <>
        <Header onClose={onClose}><h2 className="mr-auto text-base font-semibold text-stone-900">找不到这篇文档</h2></Header>
        <div className="space-y-3 p-4 text-sm text-stone-600">
          <p>Archive 里没有 <code className="rounded bg-stone-100 px-1">{id}</code>，它可能已被删除。</p>
          <button type="button" onClick={detachOpenNote} className="flex items-center rounded-md border border-stone-300 px-3 py-1.5 hover:bg-stone-50">
            <Unlink className="mr-2 h-4 w-4" />从任务上取下这个链接
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <Header onClose={onClose}>
        <div className="mr-auto min-w-0 flex-1">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={rename}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); }}
            disabled={state !== 'ready'}
            aria-label="文档标题"
            className="w-full truncate rounded bg-transparent text-base font-semibold text-stone-900 outline-none focus:bg-stone-50 focus:ring-1 focus:ring-sky-400"
          />
          <p className="truncate text-xs text-stone-500">挂在任务「{taskText || '未命名'}」上 · 保存在 Archive</p>
        </div>
        <span className="flex shrink-0 items-center text-xs text-stone-500">
          {error ? <span className="flex items-center text-red-600"><AlertCircle className="mr-1 h-3.5 w-3.5" />{error}</span>
            : saving ? <><Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />保存中</>
            : state === 'ready' ? <><Check className="mr-1 h-3.5 w-3.5 text-emerald-600" />已保存</> : null}
        </span>
        <div className="flex shrink-0 overflow-hidden rounded-md border border-stone-200 text-xs">
          <button type="button" onClick={() => setMode('edit')} aria-pressed={mode === 'edit'} className={`flex items-center px-2 py-1 ${mode === 'edit' ? 'bg-sky-600 text-white' : 'text-stone-600 hover:bg-stone-100'}`}><Pencil className="mr-1 h-3 w-3" />编辑</button>
          <button type="button" onClick={() => setMode('preview')} aria-pressed={mode === 'preview'} className={`flex items-center px-2 py-1 ${mode === 'preview' ? 'bg-sky-600 text-white' : 'text-stone-600 hover:bg-stone-100'}`}><Eye className="mr-1 h-3 w-3" />预览</button>
        </div>
        <button type="button" onClick={detachOpenNote} title="从任务上取下（文档仍留在 Archive）" aria-label="从任务上取下" className="shrink-0 rounded p-1.5 text-stone-500 hover:bg-stone-100">
          <Unlink className="h-4 w-4" />
        </button>
      </Header>

      {state === 'loading' ? (
        <div className="flex flex-1 items-center justify-center text-stone-400"><Loader2 className="mr-2 h-4 w-4 animate-spin" />加载中…</div>
      ) : mode === 'edit' ? (
        <textarea
          autoFocus
          value={content}
          onChange={(e) => edit(e.target.value)}
          placeholder="用 Markdown 写。比如贴上 JD，或者列出想问的问题。"
          className="min-h-0 flex-1 resize-none p-4 font-mono text-sm leading-relaxed outline-none"
        />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto p-4" onDoubleClick={() => setMode('edit')}>
          {content.trim() ? (
            <article className="prose prose-sm prose-slate max-w-none prose-headings:font-semibold">
              <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]}>{content}</ReactMarkdown>
            </article>
          ) : (
            <p className="text-sm italic text-stone-400">还是空的。点「编辑」开始写。</p>
          )}
        </div>
      )}
    </>
  );
}
