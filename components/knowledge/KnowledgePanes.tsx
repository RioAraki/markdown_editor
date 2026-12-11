'use client';

import React from 'react';
import { useKnowledge } from '@/contexts/KnowledgeContext';
import { KnowledgeLog } from './KnowledgeLog';
import { KnowledgeMap } from './KnowledgeMap';
import { KnowledgePreview } from './KnowledgePreview';
import { KnowledgeNeighbours, KnowledgeReader } from './KnowledgeReader';

/**
 * Map mode: the graph in the middle, a preview on the right. Page mode: the
 * page, and its neighbourhood. Log mode: the change log, and a preview of the
 * page picked in it.
 */
export function KnowledgeMiddle() {
  const { mode } = useKnowledge();
  return mode === 'map' ? <KnowledgeMap /> : mode === 'log' ? <KnowledgeLog /> : <KnowledgeReader />;
}

export function KnowledgeRight() {
  return useKnowledge().mode === 'page' ? <KnowledgeNeighbours /> : <KnowledgePreview />;
}
