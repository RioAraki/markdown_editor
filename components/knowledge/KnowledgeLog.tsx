'use client';

import React, { useMemo, useState } from 'react';
import { AlertCircle, ArrowLeft, FileText, History, Loader2 } from 'lucide-react';
import type { Change, RunChange, SegmentChange } from '@shared/knowledge/changes';
import { useKnowledge } from '@/contexts/KnowledgeContext';
import { SourceDialog } from './SourceDialog';

interface Run { id: string; segments: SegmentChange[]; summary: RunChange | null }

/** Group entries by run, newest run first; segments stay in the order they ran. */
function runsOf(changes: Change[]): Run[] {
  const runs = new Map<string, Run>();
  for (const c of changes) {
    const r = runs.get(c.run) ?? { id: c.run, segments: [], summary: null };
    if (c.kind === 'segment') r.segments.push(c); else r.summary = c;
    runs.set(c.run, r);
  }
  return [...runs.values()].sort((a, b) => b.id.localeCompare(a.id));
}

const time = (at: string) => at.slice(11, 16);

/** What went wrong in the latest run, in one sentence, or null if it went fine. */
export function lastRunTrouble(changes: Change[] | null): string | null {
  const last = changes?.filter((c): c is RunChange => c.kind === 'run').at(-1);
  if (!last) return null;
  const parts = [];
  if (last.failures) parts.push(`${last.failures} 个失败`);
  if (last.pending) parts.push(`还有 ${last.pending} 轮对话没处理，下一次运行会重试`);
  return parts.length ? `最近一次运行（${last.run.slice(0, 16)}）${parts.join('，')}` : null;
}

/** The middle pane in log mode: what each nightly run added and changed, by day. */
export function KnowledgeLog() {
  const k = useKnowledge();
  const [source, setSource] = useState<string | null>(null);
  const [hideIdle, setHideIdle] = useState(false);
  const query = k.logQuery.trim().toLowerCase();
  const trouble = lastRunTrouble(k.changes);
  const titles = useMemo(() => new Map(k.index?.points.map((p) => [p.id, p.title]) ?? []), [k.index]);

  const days = useMemo(() => {
    const matches = (s: SegmentChange) => !query || [s.subject, s.source, s.session, s.note, s.project ?? '',
      ...[...s.created, ...s.updated, ...s.deleted].flatMap((id) => [id, titles.get(id) ?? ''])].some((x) => x.toLowerCase().includes(query));
    const byDay = new Map<string, Run[]>();
    for (const r of runsOf(k.changes ?? [])) {
      const segments = r.segments.filter(matches);
      if ((query || hideIdle) && !segments.length && !(r.summary?.errors.length && !query)) continue;
      const day = r.id.slice(0, 10);
      byDay.set(day, [...(byDay.get(day) ?? []), { ...r, segments }]);
    }
    return [...byDay];
  }, [k.changes, query, hideIdle, titles]);

  return (
    <div className="flex h-full flex-col bg-white">
      <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 px-3 py-2 pl-14 text-sm md:pl-3">
        <button type="button" onClick={k.backToMap} className="flex items-center rounded px-2 py-1 text-stone-600 hover:bg-stone-100">
          <ArrowLeft className="mr-1 h-4 w-4" />回到图
        </button>
        <h1 className="flex items-center font-semibold text-stone-900"><History className="mr-1.5 h-4 w-4 text-teal-600" />更新日志</h1>
        <label className="flex items-center gap-1 text-stone-600"><input type="checkbox" checked={hideIdle} onChange={(e) => setHideIdle(e.target.checked)} /> 隐藏没有新内容的运行</label>
        <input type="search" value={k.logQuery} onChange={(e) => k.setLogQuery(e.target.value)} placeholder="按知识点、主题、会话筛选"
          className="ml-auto w-56 rounded-md border border-stone-300 px-2 py-1" />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {trouble && !query && (
          <p className="mb-3 flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />{trouble}
          </p>
        )}
        {k.changesError && !k.changes ? (
          <p className="flex items-center gap-2 text-sm text-red-600"><AlertCircle className="h-4 w-4" />没能读取更新日志：{k.changesError}</p>
        ) : !k.changes ? (
          <div className="flex items-center justify-center py-16 text-stone-400"><Loader2 className="mr-2 h-4 w-4 animate-spin" />加载中…</div>
        ) : !days.length ? (
          <p className="py-16 text-center text-sm text-stone-400">{query ? '没有匹配的记录' : '还没有更新记录'}</p>
        ) : days.map(([day, runs]) => {
          const segs = runs.flatMap((r) => r.segments);
          const created = segs.reduce((n, s) => n + s.created.length, 0);
          const updated = new Set(segs.flatMap((s) => s.updated)).size;
          const failed = segs.filter((s) => s.status === 'failed').length + runs.reduce((n, r) => n + (r.summary?.errors.length ?? 0), 0);
          return (
            <section key={day} className="mb-6">
              <h2 className="sticky top-0 z-10 -mx-4 flex items-baseline gap-3 border-b border-stone-200 bg-white/95 px-4 py-1.5">
                <span className="text-base font-bold text-stone-900">{day}</span>
                <span className="text-xs text-stone-500">{segs.length} 段对话</span>
                {created > 0 && <span className="text-xs font-medium text-emerald-700">新建 {created}</span>}
                {updated > 0 && <span className="text-xs font-medium text-sky-700">更新 {updated}</span>}
                {failed > 0 && <span className="text-xs font-medium text-red-600">失败 {failed}</span>}
              </h2>
              {runs.map((r) => <RunBlock key={r.id} run={r} titles={titles} onSource={setSource} />)}
            </section>
          );
        })}
      </div>

      {source && <SourceDialog name={source} onClose={() => setSource(null)} />}
    </div>
  );
}

function RunBlock({ run, titles, onSource }: { run: Run; titles: Map<string, string>; onSource: (name: string) => void }) {
  const s = run.summary;
  const bad = !!(s?.failures || s?.errors.length);
  return (
    <div className={`mt-3 ${bad ? '-mx-2 rounded-md border-l-4 border-red-400 bg-red-50/40 px-2 py-1.5' : ''}`}>
      <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-stone-500">
        <span className={`font-semibold ${bad ? 'text-red-700' : 'text-stone-700'}`}>{time(run.id)} 运行</span>
        {s?.attempt && s.attempt > 1 && <span className="rounded bg-amber-100 px-1 text-amber-800">当晚第 {s.attempt} 次（补跑）</span>}
        {s ? (
          <span>{s.segments} 段 · {s.failures ? <span className="text-red-600">{s.failures} 个失败 · </span> : null}{s.pending ? <span className="text-red-600">{s.pending} 轮待重试 · </span> : null}{s.minutes} 分钟 · 结束时共 {s.pages} 页{s.problems ? ` · ${s.problems} 个结构问题` : ''}</span>
        ) : <span className="text-amber-700">没有结束记录（运行中，或中途退出）</span>}
        {(s?.backfilled || run.segments.some((x) => x.backfilled)) && <span title="这次运行早于结构化日志，记录是从 log.md 和各页的出处推出来的，「更新」可能不全" className="rounded bg-stone-100 px-1">由 log.md 回填</span>}
      </div>
      {s?.errors.map((e, i) => <p key={i} className="mt-1 text-xs text-red-600">{e}</p>)}
      {s?.retries?.map((e, i) => <p key={`r${i}`} className="mt-1 text-xs text-amber-700">{e}</p>)}
      <div className="mt-1.5 space-y-2">
        {run.segments.map((seg) => <SegmentCard key={seg.source + seg.at} seg={seg} titles={titles} onSource={onSource} />)}
      </div>
    </div>
  );
}

function SegmentCard({ seg, titles, onSource }: { seg: SegmentChange; titles: Map<string, string>; onSource: (name: string) => void }) {
  const failed = seg.status === 'failed';
  const idle = !failed && !seg.created.length && !seg.updated.length && !seg.deleted.length && !seg.taxonomy;
  return (
    <div className={`rounded-md border px-3 py-2 ${failed ? 'border-red-200 bg-red-50/50' : 'border-stone-200'}`}>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-mono text-xs text-stone-400">{time(seg.at)}</span>
        <span className="text-sm font-semibold text-stone-900">{seg.subject || '（未命名）'}</span>
        {failed && <span className="rounded bg-red-100 px-1.5 text-xs text-red-700">失败</span>}
        {idle && <span className="rounded bg-stone-100 px-1.5 text-xs text-stone-500">没有收录</span>}
        {seg.taxonomy && <span className="rounded bg-violet-50 px-1.5 text-xs text-violet-700">改了目录</span>}
      </div>
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-stone-500">
        <span className="font-mono" title={seg.session}>会话 {seg.session.slice(0, 8)}</span>
        <span>第 {seg.turns[0]}{seg.turns[1] !== seg.turns[0] ? `–${seg.turns[1]}` : ''} 轮</span>
        {seg.project && <span className="truncate">{seg.project}</span>}
        {!failed && (
          <button type="button" onClick={() => onSource(seg.source)} className="flex items-center hover:text-indigo-700 hover:underline">
            <FileText className="mr-0.5 h-3 w-3" />原话
          </button>
        )}
      </div>
      <Chips label="新建" ids={seg.created} titles={titles} tone="created" />
      <Chips label="更新" ids={seg.updated} titles={titles} tone="updated" />
      <Chips label="删除" ids={seg.deleted} titles={titles} tone="deleted" />
      {seg.faults.map((f, i) => <p key={i} className="mt-1 text-xs text-amber-700">头部格式问题：{f}</p>)}
      {seg.note && (
        <details className="mt-1 text-xs text-stone-500">
          <summary className="cursor-pointer select-none hover:text-stone-700">{failed ? '错误信息' : '写入模型的说明'}</summary>
          <p className="mt-1 whitespace-pre-wrap text-stone-600">{seg.note}</p>
        </details>
      )}
    </div>
  );
}

const TONES = {
  created: { label: 'text-emerald-700', chip: 'border-emerald-200 bg-emerald-50 text-emerald-900' },
  updated: { label: 'text-sky-700', chip: 'border-sky-200 bg-sky-50 text-sky-900' },
  deleted: { label: 'text-red-700', chip: 'border-red-200 bg-red-50 text-red-900 line-through' },
};

function Chips({ label, ids, titles, tone }: { label: string; ids: string[]; titles: Map<string, string>; tone: keyof typeof TONES }) {
  const k = useKnowledge();
  if (!ids.length) return null;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1 text-xs">
      <span className={`mr-0.5 font-medium ${TONES[tone].label}`}>{label} {ids.length}</span>
      {ids.map((id) => {
        const title = titles.get(id);
        if (!title) return <span key={id} title="这一页已经不在知识库里" className="rounded border border-dashed border-stone-300 px-1.5 py-0.5 text-stone-400 line-through">{id}</span>;
        const on = k.focus === 'point' && k.selected === id;
        return (
          <button key={id} type="button" title={`${id}（单击预览，双击打开）`} onClick={() => k.select(id)} onDoubleClick={() => k.open(id)}
            className={`rounded border px-1.5 py-0.5 hover:brightness-95 ${TONES[tone].chip} ${on ? 'ring-2 ring-indigo-500' : ''}`}>{title}</button>
        );
      })}
    </div>
  );
}

/** The segments that created or changed one page, newest first; each opens the log filtered to that page. */
export function PageHistory({ id }: { id: string }) {
  const k = useKnowledge();
  if (!k.changes) return null;
  const rows = k.changes.filter((c): c is SegmentChange => c.kind === 'segment'
    && (c.created.includes(id) || c.updated.includes(id) || c.deleted.includes(id))).reverse();
  if (!rows.length) return null;
  return (
    <ul className="mt-1 space-y-0.5">
      {rows.map((c) => (
        <li key={c.source + c.at}>
          <button type="button" onClick={() => { k.setLogQuery(id); k.openLog(); }} className="text-left hover:text-indigo-700 hover:underline">
            <span className="font-mono">{c.at.slice(0, 16)}</span>{' '}
            <span className={c.created.includes(id) ? 'text-emerald-700' : 'text-sky-700'}>{c.created.includes(id) ? '新建' : '更新'}</span>{' '}
            · {c.subject}
          </button>
        </li>
      ))}
    </ul>
  );
}
