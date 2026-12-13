'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Menu } from 'lucide-react';
import { useMediaQuery } from '@/hooks/useMediaQuery';

const SPLIT_MIN = 0.25;
const SPLIT_MAX = 0.85;

interface ThreeColumnLayoutProps {
  left: React.ReactNode;
  middle: React.ReactNode;
  right?: React.ReactNode;
  leftCollapsed?: boolean;
  onToggleLeft?: () => void;
  /**
   * When set, the middle and right panes are split by a draggable divider and
   * the middle pane's share of the width is remembered under this key.
   */
  splitKey?: string;
  defaultSplit?: number;
}

/** The middle pane's share of the middle + right width, remembered per key. */
function useSplit(key: string | undefined, fallback: number) {
  const [split, setSplit] = useState(fallback);
  useEffect(() => {
    if (!key) return;
    const saved = Number(localStorage.getItem(key));
    setSplit(saved >= SPLIT_MIN && saved <= SPLIT_MAX ? saved : fallback);
  }, [key, fallback]);
  const save = useCallback((v: number) => { if (key) localStorage.setItem(key, String(v)); }, [key]);
  return [split, setSplit, save] as const;
}

export function ThreeColumnLayout({
  left,
  middle,
  right,
  leftCollapsed = false,
  onToggleLeft,
  splitKey,
  defaultSplit = 0.5,
}: ThreeColumnLayoutProps) {
  const showRight = right !== undefined && right !== null;
  const splittable = showRight && !!splitKey;
  const [split, setSplit, saveSplit] = useSplit(splitKey, defaultSplit);
  const middleRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  // Render the panes once, in the layout for this width. Hiding the other
  // layout with CSS would still mount, and run, every pane twice.
  const wide = useMediaQuery('(min-width: 768px)', true);

  // Drag the divider: the middle pane's left edge stays put, the pointer sets its right edge.
  const startDrag = (e: React.PointerEvent) => {
    const mid = middleRef.current;
    const total = mid && mid.parentElement ? mid.parentElement.getBoundingClientRect().right - mid.getBoundingClientRect().left : 0;
    if (!mid || total <= 0) return;
    e.preventDefault();
    const left = mid.getBoundingClientRect().left;
    let last = split;
    setDragging(true);
    const move = (ev: PointerEvent) => {
      last = Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, (ev.clientX - left) / total));
      setSplit(last);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setDragging(false);
      saveSplit(last);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  // Desktop (lg+) supports 3-column with optional right pane
  const lgCols = splittable
    ? leftCollapsed ? 'lg:grid-cols-[60px_var(--split-cols)]' : 'lg:grid-cols-[300px_var(--split-cols)]'
    : leftCollapsed
    ? showRight ? 'lg:grid-cols-[60px_1fr_1fr]' : 'lg:grid-cols-[60px_1fr]'
    : showRight ? 'lg:grid-cols-[300px_1fr_1fr]' : 'lg:grid-cols-[300px_1fr]';
  const splitStyle = splittable
    ? ({ '--split-cols': `minmax(0,${split}fr) minmax(0,${1 - split}fr)` } as React.CSSProperties)
    : undefined;
  // Tablet (md..<lg): always 2-column (sidebar + editor). Right pane hidden.
  const mdCols = leftCollapsed
    ? 'md:grid-cols-[60px_1fr]'
    : 'md:grid-cols-[260px_1fr]';

  return (
    <div className="h-screen overflow-hidden flex flex-col">
      {/* Tablet + desktop (md+): sidebar is a persistent column */}
      {wide ? (
      <div
        className={`grid h-full overflow-hidden ${dragging ? 'select-none' : 'transition-all duration-300'} ${mdCols} ${lgCols}`}
        style={splitStyle}
      >
        <div className="border-r border-gray-200 h-full overflow-y-auto">
          {left}
        </div>
        <div ref={middleRef} className={`${showRight ? 'lg:border-r lg:border-gray-200' : ''} relative h-full overflow-hidden`}>
          {middle}
          {splittable && (
            <div
              role="separator"
              aria-orientation="vertical"
              title="拖动调整左右宽度，双击恢复默认"
              onPointerDown={startDrag}
              onDoubleClick={() => { setSplit(defaultSplit); saveSplit(defaultSplit); }}
              className={`absolute right-0 top-0 z-20 hidden h-full w-1.5 cursor-col-resize lg:block ${dragging ? 'bg-teal-400' : 'hover:bg-teal-300'}`}
            />
          )}
        </div>
        {showRight && (
          <div className="hidden lg:block h-full overflow-y-auto">
            {right}
          </div>
        )}
      </div>
      ) : (
      /* Phone (<md): editor is full-width; sidebar is an overlay drawer when expanded */
      <div className="h-full overflow-hidden relative">
        <div className="h-full">{middle}</div>

        {/* Hamburger button (visible when sidebar is collapsed/hidden) */}
        {leftCollapsed && (
          <button
            onClick={onToggleLeft}
            className="fixed left-2 top-2 z-30 w-10 h-10 flex items-center justify-center bg-white/95 backdrop-blur-sm border border-gray-200 rounded-md shadow-md text-gray-700 hover:bg-gray-100 active:bg-gray-200 transition-colors"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}

        {/* Backdrop + sidebar overlay (visible when sidebar is expanded) */}
        {!leftCollapsed && (
          <>
            <div
              onClick={onToggleLeft}
              className="fixed inset-0 z-40 bg-black/40"
              aria-label="Close menu"
            />
            <div className="fixed left-0 top-0 bottom-0 z-50 w-[85vw] max-w-[320px] bg-white shadow-2xl overflow-y-auto">
              {left}
            </div>
          </>
        )}
      </div>
      )}
    </div>
  );
}
