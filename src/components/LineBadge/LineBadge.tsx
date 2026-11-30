'use client';

import { useCssVars } from '@/hooks/useCssVars';
import type { LineBadgeProps } from '@/types/ui/components';
import s from './LineBadge.module.css';

/** The line's own colours come from the timetable data, so they arrive as CSS variables. */
export default function LineBadge({ route, size = 'md' }: LineBadgeProps) {
  const ref = useCssVars<HTMLSpanElement>({ '--badge-bg': `#${route.color}`, '--badge-fg': `#${route.textColor}` });
  return (
    <span ref={ref} className={size === 'lg' ? `${s.badge} ${s.lg}` : s.badge} aria-label={`Line ${route.short}`}>
      {route.short}
    </span>
  );
}
