import { useLayoutEffect, useRef } from 'react';

/**
 * Data-driven values (a line's own colour, a rotation) reach the stylesheet as CSS variables instead of inline style objects,
 * because a class cannot be written for an arbitrary hex colour.
 */
export function useCssVars<T extends HTMLElement>(vars: Record<string, string>) {
  const ref = useRef<T>(null);
  const key = JSON.stringify(vars);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    for (const [k, v] of Object.entries(JSON.parse(key) as Record<string, string>)) el.style.setProperty(k, v);
  }, [key]);
  return ref;
}
