import type { StopPinProps } from '@/types/ui/components';
import s from './StopPin.module.css';

/** The letter on the map pin and in the lists. It is the app's own label, not a number from a sign. */
export default function StopPin({ letter, approx = false }: StopPinProps) {
  return (
    <span className={approx ? `${s.pin} ${s.approx}` : s.pin} aria-label={`Stop ${letter}${approx ? ', position approximate' : ''}`}>
      {letter}
    </span>
  );
}
