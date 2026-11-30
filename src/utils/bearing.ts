const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const norm = (d: number) => ((d % 360) + 360) % 360;

/** Initial compass bearing from a to b in degrees clockwise from north. */
export function bearingDeg(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const dLon = rad(bLon - aLon);
  const y = Math.sin(dLon) * Math.cos(rad(bLat));
  const x = Math.cos(rad(aLat)) * Math.sin(rad(bLat)) - Math.sin(rad(aLat)) * Math.cos(rad(bLat)) * Math.cos(dLon);
  return norm(deg(Math.atan2(y, x)));
}

const CARDINALS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const cardinal = (bearing: number): string => CARDINALS[Math.round(norm(bearing) / 45) % 8] as string;

/** Where a bearing lies relative to the way you face: "ahead", "to your right", ... */
export function relativeWord(bearing: number, heading: number): string {
  const d = ((norm(bearing - heading) + 180) % 360) - 180;
  const a = Math.abs(d);
  const side = d < 0 ? 'left' : 'right';
  if (a < 22.5) return 'straight ahead';
  if (a < 67.5) return `ahead to your ${side}`;
  if (a < 112.5) return `to your ${side}`;
  if (a < 157.5) return `behind you to the ${side}`;
  return 'behind you';
}

/**
 * Compass heading from a DeviceOrientation reading (alpha, beta, gamma in degrees). Phone held flat: where the top edge points.
 * Held upright: where the back camera points. Uses R = Rz(alpha) Rx(beta) Ry(gamma) from the W3C spec.
 */
export function headingFromOrientation(alpha: number, beta: number, gamma: number): number {
  const [a, b, g] = [rad(alpha), rad(beta), rad(gamma)];
  const [ca, sa, cb, sb, cg, sg] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(g), Math.sin(g)];
  const m12 = -sa * cb;
  const m22 = ca * cb;
  const m13 = ca * sg + sa * sb * cg;
  const m23 = sa * sg - ca * sb * cg;
  const [e, n] = Math.hypot(m13, m23) > Math.hypot(m12, m22) ? [-m13, -m23] : [m12, m22];
  return norm(deg(Math.atan2(e, n)));
}

/** Moves `from` a fraction of the way to `to` along the shorter arc. Keeps a jittery compass readable. */
export function smoothAngle(from: number, to: number, k: number): number {
  const d = ((norm(to - from) + 180) % 360) - 180;
  return norm(from + d * k);
}
