'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { EdgeType, Point, RelationType } from '@shared/knowledge/model';
import type { Change } from '@shared/knowledge/changes';
import type { KnowledgeIndex } from '@/lib/knowledgeFileSystem';
import { EDGE_TYPES, structure, type EdgeMode, type GraphView, type Structure } from '@/lib/knowledgeGraph';

/** map: browse the graph, with a preview beside it. page: read one page in full. log: what each run changed. */
export type Mode = 'map' | 'page' | 'log';

interface Prefs {
  view: GraphView;
  edgeMode: EdgeMode;
  collapse: boolean;
  hops: 1 | 2;
  hiddenTypes: EdgeType[];
  showInferred: boolean;
}
const PREFS_KEY = 'knowledge-prefs';
const DEFAULT_PREFS: Prefs = { view: 'all', edgeMode: 'topic', collapse: false, hops: 1, hiddenTypes: [], showInferred: true };

interface KnowledgeValue {
  index: KnowledgeIndex | null;
  structure: Structure | null;
  error: string | null;
  isLoading: boolean;
  reload: () => Promise<void>;

  mode: Mode;
  /** The page shown in the preview or the reader. */
  selected: string | null;
  /** The topic shown in the preview (when no page is) and in the topic view. */
  topic: string | null;
  /** Whether the preview shows the selected page or the topic. */
  focus: 'point' | 'topic';
  select: (id: string) => void;
  selectTopic: (topicId: string) => void;
  open: (id: string) => void;
  backToMap: () => void;
  openLog: () => void;
  /** Where the reader's back button goes: the map, or the log it was opened from. */
  back: () => void;
  backTo: 'map' | 'log';

  prefs: Prefs;
  setPrefs: (change: Partial<Prefs>) => void;
  types: Set<EdgeType>;

  /** The full page, loaded when the reader opens it. */
  page: Point | null;
  pageError: string | null;
  changeRelation: (owner: string, type: RelationType, to: string, action: 'confirm' | 'remove') => Promise<void>;

  /** The change log, loaded with the tab and again on every change of mode. */
  changes: Change[] | null;
  changesError: string | null;
  /** The log's filter, kept here so a page's history can open the log filtered to it. */
  logQuery: string;
  setLogQuery: (q: string) => void;
}

const KnowledgeContext = createContext<KnowledgeValue | null>(null);

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15000) });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error ?? `HTTP ${res.status}`);
  return body as T;
}

export function KnowledgeProvider({ children, active }: { children: React.ReactNode; active: boolean }) {
  const [index, setIndex] = useState<KnowledgeIndex | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [mode, setMode] = useState<Mode>('map');
  const [selected, setSelected] = useState<string | null>(null);
  const [topic, setTopic] = useState<string | null>(null);
  const [focus, setFocus] = useState<'point' | 'topic'>('point');
  const [prefs, setPrefsState] = useState<Prefs>(DEFAULT_PREFS);
  const [page, setPage] = useState<Point | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [backTo, setBackTo] = useState<'map' | 'log'>('map');
  const [changes, setChanges] = useState<Change[] | null>(null);
  const [changesError, setChangesError] = useState<string | null>(null);
  const [logQuery, setLogQuery] = useState('');

  useEffect(() => {
    try { setPrefsState({ ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') }); } catch { /* defaults */ }
  }, []);
  const setPrefs = useCallback((change: Partial<Prefs>) => {
    setPrefsState((current) => {
      const next = { ...current, ...change };
      try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* not persisted */ }
      return next;
    });
  }, []);

  const reload = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await request<KnowledgeIndex>('/api/knowledge');
      setIndex(data);
      setError(null);
      // Start on something rather than an empty preview.
      setSelected((cur) => (cur && data.points.some((p) => p.id === cur) ? cur : data.points[0]?.id ?? null));
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { if (active) void reload(); }, [active, reload]);

  const struct = useMemo(() => (index ? structure(index.taxonomy, index.points) : null), [index]);

  const select = useCallback((id: string) => {
    setSelected(id);
    setFocus('point');
    const p = index?.points.find((x) => x.id === id);
    if (p && struct) setTopic(struct.topicOf(p));
  }, [index, struct]);
  const selectTopic = useCallback((topicId: string) => { setTopic(topicId); setFocus('topic'); }, []);
  const open = useCallback((id: string) => {
    select(id);
    if (mode !== 'page') setBackTo(mode);
    setMode('page');
  }, [select, mode]);
  const backToMap = useCallback(() => setMode('map'), []);
  const openLog = useCallback(() => setMode('log'), []);
  const back = useCallback(() => setMode(backTo), [backTo]);

  // Read again on every change of mode: a run may have finished since.
  useEffect(() => {
    if (!active) return;
    let stale = false;
    request<{ changes: Change[] }>('/api/knowledge/changes')
      .then((b) => { if (!stale) { setChanges(b.changes); setChangesError(null); } })
      .catch((e) => { if (!stale) setChangesError(e instanceof Error ? e.message : '加载失败'); });
    return () => { stale = true; };
  }, [active, mode]);

  // The reader needs the page body, which the index leaves out.
  useEffect(() => {
    if (mode !== 'page' || !selected) return;
    let stale = false;
    setPageError(null);
    request<Point>(`/api/knowledge/${encodeURIComponent(selected)}`)
      .then((p) => { if (!stale) setPage(p); })
      .catch((e) => { if (!stale) { setPage(null); setPageError(e instanceof Error ? e.message : '加载失败'); } });
    return () => { stale = true; };
  }, [mode, selected]);

  const changeRelation = useCallback(async (owner: string, type: RelationType, to: string, action: 'confirm' | 'remove') => {
    await request(`/api/knowledge/${encodeURIComponent(owner)}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, type, to }),
    });
    await reload();
  }, [reload]);

  const types = useMemo(() => new Set((Object.keys(EDGE_TYPES) as EdgeType[]).filter((t) => !prefs.hiddenTypes.includes(t))), [prefs.hiddenTypes]);

  const value = useMemo<KnowledgeValue>(() => ({
    index, structure: struct, error, isLoading, reload,
    mode, selected, topic, focus, select, selectTopic, open, backToMap, openLog, back, backTo,
    prefs, setPrefs, types, page, pageError, changeRelation, changes, changesError, logQuery, setLogQuery,
  }), [index, struct, error, isLoading, reload, mode, selected, topic, focus, select, selectTopic, open, backToMap, openLog, back, backTo,
    prefs, setPrefs, types, page, pageError, changeRelation, changes, changesError, logQuery]);

  return <KnowledgeContext.Provider value={value}>{children}</KnowledgeContext.Provider>;
}

export function useKnowledge(): KnowledgeValue {
  const value = useContext(KnowledgeContext);
  if (!value) throw new Error('useKnowledge must be used inside KnowledgeProvider');
  return value;
}

/** RelationType written on the owner page, from the edge type the graph uses. */
export const RELATION_OF: Record<EdgeType, RelationType> = {
  prereq: 'requires', uses: 'builds-on', extends: 'extends', contrast: 'contrasts', tradeoff: 'parallels',
};
