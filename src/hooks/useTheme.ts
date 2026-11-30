import { useCallback, useEffect, useState } from 'react';
import { loadTheme, saveTheme } from '@/services/storage';
import type { Theme } from '@/types/ui/components';

export function useTheme() {
  const [theme, setThemeState] = useState<Theme>('auto');
  const [systemDark, setSystemDark] = useState(false);
  useEffect(() => {
    setThemeState(loadTheme());
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemDark(mq.matches);
    const on = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const setTheme = useCallback((t: Theme) => {
    setThemeState(t);
    saveTheme(t);
    if (t === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = t;
  }, []);
  return { theme, setTheme, dark: theme === 'dark' || (theme === 'auto' && systemDark) };
}
