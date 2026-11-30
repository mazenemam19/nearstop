import Icon from '@/components/Icon/Icon';
import type { TrustLabelProps } from '@/types/ui/components';
import { trustText } from '@/utils/trust';
import s from './TrustLabel.module.css';

/** Icon and words together, so the meaning never rests on colour alone. */
export default function TrustLabel({ trust }: TrustLabelProps) {
  const icon = trust.kind === 'live' ? 'check' : trust.kind === 'timetable' ? 'circle' : 'cross';
  return (
    <span className={`${s.label} ${s[trust.kind]}`}>
      <Icon name={icon} size={16} />
      {trustText(trust)}
    </span>
  );
}
