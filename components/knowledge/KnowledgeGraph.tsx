'use client';

import React, { useEffect, useRef } from 'react';
import cytoscape, { type Core, type StylesheetJson } from 'cytoscape';
import fcose from 'cytoscape-fcose';
import { useKnowledge } from '@/contexts/KnowledgeContext';
import { elementsFor, libraryEdges, libraryPositions, TITLE, titleSize, type GraphOptions, type GraphView, type TitleSizes } from '@/lib/knowledgeGraph';

cytoscape.use(fcose);

const STYLE: StylesheetJson = [
  { selector: 'node[kind="point"]', style: {
    shape: 'round-rectangle', width: 'data(w)', height: 30, label: 'data(label)', 'font-size': 13, color: '#1c1917',
    'text-valign': 'center', 'text-halign': 'center', 'background-color': 'data(tint)', 'border-width': 1.5,
    'border-color': 'data(color)', 'min-zoomed-font-size': 7 } },
  { selector: 'node[kind="topic"]', style: {
    shape: 'round-rectangle', label: 'data(label)', 'text-valign': 'top', 'text-halign': 'center', 'font-size': 'data(tfs)', 'font-weight': 600,
    color: 'data(color)', 'background-color': '#ffffff', 'background-opacity': 0.85, 'border-width': 1, 'border-style': 'dashed',
    'border-color': 'data(color)', padding: '10px', 'text-margin-y': -2 } },
  { selector: 'node[kind="domain"]', style: {
    shape: 'round-rectangle', label: 'data(label)', 'text-valign': 'top', 'text-halign': 'center', 'font-size': 'data(dfs)', 'font-weight': 700,
    color: 'data(color)', 'background-color': 'data(tint)', 'background-opacity': 0.45, 'border-width': 0, padding: '14px', 'text-margin-y': -4 } },
  { selector: 'node[kind="topicnode"]', style: {
    shape: 'round-rectangle', width: 'data(w)', height: 34, label: 'data(label)', 'font-size': 13, 'font-weight': 600, 'text-valign': 'center',
    'text-halign': 'center', color: 'data(color)', 'background-color': '#fff', 'border-width': 2, 'border-color': 'data(color)' } },
  { selector: 'edge', style: {
    width: 1.6, 'curve-style': 'bezier', 'line-color': 'data(color)', 'target-arrow-color': 'data(color)', 'arrow-scale': 0.9, opacity: 0.8,
    'font-size': 10, color: '#57534e', 'text-background-color': '#fff', 'text-background-opacity': 1, 'text-background-padding': '2px' } },
  { selector: 'edge.arrow', style: { 'target-arrow-shape': 'triangle' } },
  { selector: 'edge.extends', style: { width: 1.2 } },
  { selector: 'edge.inferred', style: { 'line-style': 'dashed', 'line-dash-pattern': [6, 4], opacity: 0.65 } },
  { selector: 'edge.agg', style: { width: 'mapData(n, 1, 6, 1.5, 7)', 'line-color': '#78716c', opacity: 0.6, label: 'data(label)', 'curve-style': 'straight' } },
  { selector: 'edge.bundle', style: { width: 'mapData(n, 1, 5, 2, 9)', 'line-color': '#a8a29e', opacity: 0.35, 'curve-style': 'straight' } },
  { selector: 'edge.bundle.hl', style: { opacity: 0.8, label: 'data(label)', 'line-color': '#78716c' } },
  { selector: 'edge.focus', style: { width: 2.6, opacity: 1, label: 'data(label)', 'z-index': 20 } },
  { selector: '.faded', style: { opacity: 0.45 } },
  { selector: '.dim', style: { opacity: 0.12 } },
  { selector: 'edge.hl', style: { label: 'data(label)', opacity: 1, width: 2.4, 'z-index': 10 } },
  { selector: 'node.sel', style: { 'border-width': 3.5, 'background-color': '#fff', 'font-weight': 700 } },
  { selector: 'node.match', style: { 'border-width': 3.5, 'border-color': '#e11d48', 'border-style': 'solid' } },
];

const MAX_ZOOM_ON_FIT = 1.3;
/** Title caps for the force-laid views, which reserve no room for titles. */
const SMALL_TITLES: TitleSizes = { domain: 18, topic: 16 };
/** Zoom per wheel pixel: a 100px mouse notch zooms about 20%, small trackpad deltas proportionally less. */
const ZOOM_PER_PIXEL = Math.log(1.2) / 100;

/**
 * The knowledge graph. `view` is fixed for embedded use (the reader's
 * neighbourhood map); otherwise it follows the toolbar.
 */
export function KnowledgeGraph({ view: fixedView, search = '' }: { view?: GraphView; search?: string }) {
  const k = useKnowledge();
  const host = useRef<HTMLDivElement>(null);
  const cyRef = useRef<Core | null>(null);
  // The largest title sizes the current layout has room for.
  const titleCaps = useRef<TitleSizes>(SMALL_TITLES);
  // Latest values for the event handlers, which are bound once.
  const live = useRef(k);
  live.current = k;

  const view = fixedView ?? k.prefs.view;
  const options: GraphOptions = {
    view, selected: k.selected, topic: k.topic, collapse: k.prefs.collapse, edgeMode: k.prefs.edgeMode,
    hops: k.prefs.hops, types: k.types, showInferred: k.prefs.showInferred,
  };
  const optionsRef = useRef(options);
  optionsRef.current = options;

  // Create once.
  useEffect(() => {
    if (!host.current) return;
    const cy = cytoscape({ container: host.current, style: STYLE, minZoom: 0.1, maxZoom: 2.5 });
    cyRef.current = cy;

    // Cytoscape guesses whether a wheel event is a mouse notch and then zooms
    // under 3% per notch, so crossing the overview took hundreds of notches.
    // Handle the wheel here instead, before it reaches Cytoscape.
    const outer = host.current.parentElement!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const px = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
      const step = Math.max(-300, Math.min(300, px));
      const box = host.current!.getBoundingClientRect();
      cy.zoom({ level: cy.zoom() * Math.exp(-step * ZOOM_PER_PIXEL), renderedPosition: { x: e.clientX - box.left, y: e.clientY - box.top } });
    };
    outer.addEventListener('wheel', onWheel, { capture: true, passive: false });
    cy.on('zoom', () => sizeTitles(cy, titleCaps.current));

    cy.on('mouseover', 'node[kind="point"]', (evt) => {
      const hood = evt.target.closedNeighborhood();
      cy.elements('node[kind="point"], edge').not(hood).addClass('dim');
      hood.edges().addClass('hl');
    });
    cy.on('mouseover', 'node[kind="topic"]', (evt) => evt.target.connectedEdges('.bundle').addClass('hl'));
    cy.on('mouseover', 'edge.bundle', (evt) => evt.target.addClass('hl'));
    cy.on('mouseout', 'edge.bundle', (evt) => evt.target.removeClass('hl'));
    cy.on('mouseout', 'node', () => cy.elements().removeClass('dim hl'));
    cy.on('tap', 'node[kind="point"]', (evt) => live.current.select(evt.target.id()));
    cy.on('dbltap', 'node[kind="point"]', (evt) => live.current.open(evt.target.id()));
    cy.on('tap', 'node[kind="topic"], node[kind="topicnode"]', (evt) => live.current.selectTopic(evt.target.id().slice(2)));
    cy.on('dbltap', 'node[kind="topic"], node[kind="topicnode"]', (evt) => {
      live.current.selectTopic(evt.target.id().slice(2));
      live.current.setPrefs({ view: 'topic' });
    });

    const resize = new ResizeObserver(() => { cy.resize(); });
    resize.observe(host.current);
    return () => { resize.disconnect(); outer.removeEventListener('wheel', onWheel, { capture: true }); cy.destroy(); cyRef.current = null; };
  }, []);

  // Full redraw: anything that changes which elements exist or where they go.
  const layoutKey = JSON.stringify([
    view, options.collapse, options.hops, [...options.types].sort(), options.showInferred,
    view === 'topic' ? options.topic : null, view === 'local' ? options.selected : null,
    k.index?.points.length, k.index?.edges.length, k.index?.edges.map((e) => +e.inferred).join(''),
  ]);
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy || !k.index || !k.structure) return;
    const o = optionsRef.current;
    // A pan still animating from the last click would land after this fit.
    cy.stop(true, false);
    cy.elements().remove();
    cy.add(elementsFor(k.index.points, k.index.edges, k.structure, o) as cytoscape.ElementDefinition[]);
    if (o.view === 'all') {
      const { positions, titles } = libraryPositions(k.index.points, k.index.edges, k.structure, o, { w: cy.width(), h: cy.height() });
      titleCaps.current = titles;
      cy.layout({ name: 'preset', positions: (n: cytoscape.NodeSingular) => positions[n.id()], fit: true, padding: 20, animate: false } as cytoscape.LayoutOptions).run();
    } else if (cy.nodes().length) {
      titleCaps.current = SMALL_TITLES;
      cy.layout({
        name: 'fcose', quality: 'proof', randomize: true, animate: false, nodeRepulsion: () => 6000,
        idealEdgeLength: () => (o.view === 'local' ? 110 : 70), edgeElasticity: () => 0.4, nestingFactor: 0.1, gravity: 0.6,
        numIter: 3000, nodeSeparation: 40, packComponents: true, fit: true, padding: 30,
      } as cytoscape.LayoutOptions).run();
    }
    sizeTitles(cy, titleCaps.current);
    // Box sizes change with the titles, so fit again now that they are final.
    cy.fit(undefined, o.view === 'all' ? 20 : 30);
    sizeTitles(cy, titleCaps.current);
    if (cy.zoom() > MAX_ZOOM_ON_FIT) { cy.zoom(MAX_ZOOM_ON_FIT); cy.center(); }
    markSelected(cy, o);
  }, [layoutKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Selecting in the overview swaps the lines only, keeping the user's zoom and pan.
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy || !k.index || !k.structure) return;
    const o = optionsRef.current;
    if (o.view === 'all' && !o.collapse) {
      cy.edges().remove();
      cy.add(libraryEdges(k.index.points, k.index.edges, k.structure, o) as cytoscape.ElementDefinition[]);
    }
    markSelected(cy, o);
  }, [k.selected, k.topic, k.prefs.edgeMode]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.nodes().removeClass('match');
    const q = search.trim().toLowerCase();
    if (!q) return;
    const hits = cy.nodes('[kind="point"]').filter((n) => String(n.data('label')).toLowerCase().includes(q) || n.id().includes(q));
    hits.addClass('match');
    if (hits.length) cy.animate({ fit: { eles: hits, padding: 120 }, duration: 300 });
  }, [search, layoutKey]);

  return (
    <div className="relative h-full w-full">
      <div ref={host} className="h-full w-full" />
      <button
        type="button"
        onClick={() => { const cy = cyRef.current; if (cy) { cy.fit(undefined, 24); if (cy.zoom() > MAX_ZOOM_ON_FIT) { cy.zoom(MAX_ZOOM_ON_FIT); cy.center(); } } }}
        className="absolute right-2 top-2 rounded bg-white/90 px-2 py-0.5 text-xs text-stone-600 ring-1 ring-stone-300 hover:bg-stone-50"
      >
        适应窗口
      </button>
    </div>
  );
}

/** Titles keep a constant size on screen, up to the room the layout left for them. */
function sizeTitles(cy: Core, caps: TitleSizes) {
  const z = cy.zoom();
  const dfs = titleSize(TITLE.domain.px, caps.domain, z), tfs = titleSize(TITLE.topic.px, caps.topic, z);
  cy.batch(() => {
    cy.nodes('[kind="domain"]').data('dfs', dfs);
    cy.nodes('[kind="topic"]').data('tfs', tfs);
  });
}

function markSelected(cy: Core, o: GraphOptions) {
  cy.nodes().removeClass('sel');
  if (o.view === 'all' && o.collapse && o.topic) cy.getElementById(`t:${o.topic}`).addClass('sel');
  if (o.selected) cy.getElementById(o.selected).addClass('sel');
}
