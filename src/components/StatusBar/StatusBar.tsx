import Icon from '@/components/Icon/Icon';
import type { StatusBarProps } from '@/types/ui/components';
import { statusText } from '@/utils/trust';
import s from './StatusBar.module.css';

/** Always on screen: whether the live feed can be trusted right now. */
export default function StatusBar({ feed, notices, onAbout }: StatusBarProps) {
  const ok = feed.status === 'ok';
  return (
    <header className={s.wrap}>
      <div className={ok ? `${s.bar} ${s.ok}` : `${s.bar} ${s.off}`} role="status" aria-live="polite">
        <Icon name={ok ? 'check' : 'circle'} size={18} />
        <span className={s.text}>{statusText(feed)}</span>
        <button type="button" className={s.about} onClick={onAbout} aria-label="About, glossary and credits">
          <Icon name="info" />
        </button>
      </div>
      {notices.map((n) => (
        <p key={n.id} className={n.tone === 'warn' ? `${s.notice} ${s.warn}` : `${s.notice} ${s.info}`}>
          {n.text}
        </p>
      ))}
    </header>
  );
}
