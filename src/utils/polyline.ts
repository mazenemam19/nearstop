/** Google encoded polyline, [lat, lon] pairs. */
export function encodePolyline(points: [number, number][], precision = 5): string {
  const f = 10 ** precision;
  let prevLat = 0;
  let prevLon = 0;
  const out: string[] = [];
  const put = (n: number) => {
    let v = n < 0 ? ~(n << 1) : n << 1;
    while (v >= 0x20) {
      out.push(String.fromCharCode((0x20 | (v & 0x1f)) + 63));
      v >>= 5;
    }
    out.push(String.fromCharCode(v + 63));
  };
  for (const [lat, lon] of points) {
    const la = Math.round(lat * f);
    const lo = Math.round(lon * f);
    put(la - prevLat);
    put(lo - prevLon);
    prevLat = la;
    prevLon = lo;
  }
  return out.join('');
}

export function decodePolyline(str: string, precision = 5): [number, number][] {
  const f = 10 ** precision;
  const out: [number, number][] = [];
  let i = 0;
  let lat = 0;
  let lon = 0;
  const next = () => {
    let shift = 0;
    let result = 0;
    let b: number;
    do {
      b = str.charCodeAt(i++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && i <= str.length);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < str.length) {
    lat += next();
    lon += next();
    out.push([lat / f, lon / f]);
  }
  return out;
}
