'use client';

import React from 'react';
import { useKnowledge } from '@/contexts/KnowledgeContext';
import { KnowledgeMap } from './KnowledgeMap';
import { KnowledgePreview } from './KnowledgePreview';
import { KnowledgeNeighbours, KnowledgeReader } from './KnowledgeReader';

/** Map mode: the graph in the middle, a preview on the right. Page mode: the page, and its neighbourhood. */
export function KnowledgeMiddle() {
  return useKnowledge().mode === 'map' ? <KnowledgeMap /> : <KnowledgeReader />;
}

export function KnowledgeRight() {
  return useKnowledge().mode === 'map' ? <KnowledgePreview /> : <KnowledgeNeighbours />;
}
