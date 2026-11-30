'use client';

import { useRef } from 'react';
import type { Snap, SheetProps } from '@/types/ui/components';
import s from './Sheet.module.css';

const PEEK_PX = 148;
const snapHeights = (vh: number): [Snap, number][] => [
  ['peek', PEEK_PX],
  ['half', vh * 0.52],
  ['full', vh * 0.9],
];

/** Bottom sheet over the map. Drag the handle, or tap it to step between sizes. */
export default function Sheet({ snap, onSnap, label, children }: SheetProps) {
  const el = useRef<HTMLElement>(null);
  const drag = useRef<{ y: number; h: number; moved: boolean } | null>(null);
  const clamp = (h: number) => Math.max(120, Math.min(window.innerHeight * 0.92, h));

  const down = (e: React.PointerEvent<HTMLButtonElement>) => {
    drag.current = { y: e.clientY, h: el.current!.getBoundingClientRect().height, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d || !el.current) return;
    const dy = d.y - e.clientY;
    if (Math.abs(dy) > 6) d.moved = true;
    if (!d.moved) return;
    el.current.dataset.dragging = 'true';
    el.current.style.setProperty('--drag-h', `${clamp(d.h + dy)}px`);
  };
  const up = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d || !el.current) return;
    const final = clamp(d.h + (d.y - e.clientY));
    delete el.current.dataset.dragging;
    el.current.style.removeProperty('--drag-h');
    if (d.moved) onSnap(snapHeights(window.innerHeight).reduce((best, cur) => (Math.abs(cur[1] - final) < Math.abs(best[1] - final) ? cur : best))[0]);
    else onSnap(snap === 'half' ? 'full' : 'half');
  };
  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSnap(snap === 'half' ? 'full' : 'half');
    }
  };

  return (
    <section ref={el} id="panel" tabIndex={-1} className={`${s.sheet} ${s[snap]}`} aria-label={label}>
      <button type="button" className={s.handle} onPointerDown={down} onPointerMove={move} onPointerUp={up} onKeyDown={key} aria-label="Resize panel">
        <span className={s.grip} />
      </button>
      <p className={s.credit}>© OpenStreetMap contributors · OpenFreeMap</p>
      <div className={s.body}>{children}</div>
    </section>
  );
}
