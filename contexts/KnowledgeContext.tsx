'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { EdgeType, Point, RelationType } from '@shared/knowledge/model';
import type { KnowledgeIndex } from '@/lib/knowledgeFileSystem';
import { EDGE_TYPES, structure, type EdgeMode, type GraphView, type Structure } from '@/lib/knowledgeGraph';

/** map: browse the graph, with a preview beside it. page: read one page in full. */
export type Mode = 'map' | 'page';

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

  prefs: Prefs;
  setPrefs: (change: Partial<Prefs>) => void;
  types: Set<EdgeType>;

  /** The full page, loaded when the reader opens it. */
  page: Point | null;
  pageError: string | null;
  changeRelation: (owner: string, type: RelationType, to: string, action: 'confirm' | 'remove') => Promise<void>;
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
  const open = useCallback((id: string) => { select(id); setMode('page'); }, [select]);
  const backToMap = useCallback(() => setMode('map'), []);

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
    mode, selected, topic, focus, select, selectTopic, open, backToMap,
    prefs, setPrefs, types, page, pageError, changeRelation,
  }), [index, struct, error, isLoading, reload, mode, selected, topic, focus, select, selectTopic, open, backToMap, prefs, setPrefs, types, page, pageError, changeRelation]);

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
